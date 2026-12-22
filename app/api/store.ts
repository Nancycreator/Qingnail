import { env } from "cloudflare:workers";
import {
  DAY,
  awaiting,
  approvalDeadline,
  paymentDeadline,
  MIN,
  atRome,
  withStaffHours,
  bookingService,
  validRange,
  ymd,
  plusDay,
  type Shop,
  type Order,
  type Receipt,
} from "../model";
import { seed } from "../seed";
import { z } from "zod";
export const db = () => env.DB!;
export const sql = (q: string, ...args: unknown[]) =>
  db()
    .prepare(q)
    .bind(...args);
export function requireThat(value: unknown, code = "invalid"): asserts value {
  if (!value) throw new Error(code);
}
export const digest = async (str: string) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
export async function throttle(
  r: Request,
  kind: string,
  limit: number,
  interval: number,
) {
  const now = Date.now(),
    id = await digest(
      [
        kind,
        r.headers.get("cf-connecting-ip") || "local",
        Math.floor(now / interval),
      ].join("/"),
    );
  const count = await sql(
    "INSERT INTO limits(id,n,expiry) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET n=n+1 RETURNING n",
    id,
    now + interval,
  ).first<number>("n");
  requireThat(count && count <= limit, "rate");
  if (count === 1) {
    await sql("DELETE FROM limits WHERE expiry < ?", now).run();
    await sql(
      "DELETE FROM bookings WHERE (mode='demo' AND created<?) OR (status='pending' AND expires<?)",
      now - 7 * DAY,
      now - 30 * DAY,
    ).run();
  }
}
const key = z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/),
  s = z.string().trim().max(120),
  title = s.min(1),
  mins = z.number().int().min(0).max(480),
  days = z.array(z.number().int().min(0).max(6)).max(7);
export const schema = z
  .object({
    name: title,
    phone: s,
    email: s,
    legal: s,
    privacy: z.string().max(4000),
    address: z.string().trim().max(250),
    open: z.number().int().min(240),
    close: z.number().int().max(1439),
    days: days.min(1),
    live: z.boolean(),
    autoApprove: z.boolean().default(true),
    approvalHours: z.number().int().min(1).max(72).default(12),
    team: z
      .array(
        z.object({
          id: key,
          name: title,
          time: z.record(key, mins),
          days,
          hours: z
            .record(
              z.string().regex(/^[0-6]$/),
              z
                .object({
                  open: z.number().int().min(0).max(1438),
                  close: z.number().int().min(1).max(1439),
                })
                .refine((h) => h.open < h.close),
            )
            .optional(),
          away: z.array(z.string().date()).max(150),
        }),
      )
      .min(1)
      .max(20),
    services: z
      .array(
        z.object({
          id: key,
          it: title,
          en: s,
          zh: s,
          price: z.number().int().min(200).max(1000000),
          mins: mins.min(5),
          cat: z.number().int().min(0).max(5),
          img: z.number().int().min(0).max(8),
          quote: s,
          note: s,
        }),
      )
      .max(200),
  })
  .refine(
    (a) =>
      a.open < a.close &&
      a.services.every(validRange) &&
      [a.team, a.services].every(
        (b) => b.length === new Set(b.map((x) => x.id)).size,
      ) &&
      a.team.every((p) => Object.values(p.time).every((n) => !n || n >= 5)),
  );
export const guest = z.object({
  name: title,
  email: s.email(),
  phone: s.regex(/^[+\d ()-]{6,30}$/),
  notes: z.string().max(500),
  lang: z.enum(["it", "zh", "en"]),
  early: z.boolean(),
  accept: z.literal(true),
});
function readProfile(raw: string) {
  const shop = withStaffHours(JSON.parse(raw) as Shop);
  shop.autoApprove ??= true;
  shop.services = shop.services.map((item) => bookingService(shop.id, item));
  return shop;
}
export async function profile(id: string) {
  const raw = await sql(
    "SELECT profile FROM shops WHERE id=?",
    id,
  ).first<string>("profile");
  if (raw) return readProfile(raw);
  requireThat(id === seed.id, "missing");
  return seed;
}
export async function managed(uid: string) {
  const raw = await sql(
    "SELECT profile FROM shops WHERE owner=?",
    uid,
  ).first<string>("profile");
  return raw ? readProfile(raw) : null;
}
export function display(s: Shop) {
  return { ...s, services: s.services.map((item) => ({ ...item, note: "" })) };
}
export const blocking =
  "(status IN ('confirmed','completed') OR (status IN ('pending','awaiting_approval','awaiting_payment') AND expires>?))";
export async function occupied(
  shop: Shop,
  d: string,
  exclude = "",
  mode = shop.live ? "stripe" : "demo",
  span = 1,
) {
  const a = atRome(d, 0);
  const r = await sql(
    "SELECT staff,start,end FROM bookings WHERE shop=? AND mode=? AND id<>? AND start>=? AND start<? AND " +
      blocking,
    shop.id,
    mode,
    exclude,
    a,
    atRome(plusDay(d, span), 0),
    Date.now(),
  ).all<{ staff: string; start: number; end: number }>();
  return r.results;
}
export type Row = Omit<Order, "receipt"> & {
  receipt: string;
  digest: string;
  customer: string | null;
  payment: string | null;
  mail: string | null;
  checkout: string | null;
};
export function view(row: Row): Order {
  // Only expose the booking fields. Future internal columns must stay private.
  return {
    id: row.id,
    shop: row.shop,
    staff: row.staff,
    start: row.start,
    end: row.end,
    created: row.created,
    changed: row.changed,
    expires: row.expires,
    mode: row.mode,
    reason: row.reason,
    receipt: JSON.parse(row.receipt),
    status:
      awaiting(row.status) && row.expires <= Date.now()
        ? "expired"
        : row.status,
  };
}
export async function insert(
  shop: Shop,
  receipt: Receipt,
  staff: string,
  start: number,
  duration: number,
  code: string,
  customer: string | null = null,
  direct = false,
) {
  const id = crypto.randomUUID(),
    mode = shop.live ? "stripe" : "demo",
    now = Date.now(),
    end = start + duration * MIN;
  const manual = !!receipt.source;
  const simulated = direct && shop.autoApprove && !shop.live;
  const status =
    manual || simulated
      ? "confirmed"
      : shop.autoApprove
        ? "awaiting_payment"
        : "awaiting_approval";
  const expires =
    manual || simulated
      ? 0
      : shop.autoApprove
        ? paymentDeadline(start, now)
        : approvalDeadline(shop, start, now);
  requireThat(
    manual ? start > now - 15 * MIN : simulated ? start > now : expires > now,
    "conflict",
  );
  // SQLite serializes this entire check-and-insert, including overlapping services.
  const inserted = await sql(
    `INSERT INTO bookings(id,digest,shop,staff,start,end,created,expires,mode,status,receipt,changed,mail,customer)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM bookings WHERE shop=? AND mode=? AND staff=? AND start<? AND end>? AND ${blocking})
 AND COALESCE((SELECT revision FROM shops WHERE id=?),0)=?`,
    id,
    await digest(code),
    shop.id,
    staff,
    start,
    end,
    now,
    expires,
    mode,
    status,
    JSON.stringify(receipt),
    now,
    shop.live && !manual && !direct ? status : null,
    customer,
    shop.id,
    mode,
    staff,
    end,
    start,
    now,
    shop.id,
    shop.revision,
  ).run();
  requireThat(inserted.meta.changes, "conflict");
  return (await sql("SELECT * FROM bookings WHERE id=?", id).first<Row>())!;
}
export function validDay(date: string) {
  const today = ymd(Date.now());
  requireThat(
    z.string().date().safeParse(date).success &&
      date >= today &&
      date <= plusDay(today, 60),
  );
}
