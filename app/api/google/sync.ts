import {
  MIN,
  money,
  priceLabel,
  serviceLabel,
  shopPath,
  zone,
} from "../../model";
import { publicOrigin } from "../notifications";
import { sql, view, requireThat, type Row } from "../store";
import { configured, accessToken, invalidate } from "./oauth";

type Filter = { shop?: string; booking?: string; manual?: boolean };
type Link = { status: string; calendar: string; token: string };
type Target = { shop: string; id: string };
type Existing = {
  id: string;
  etag: string;
  status?: string;
  start?: { dateTime: string };
  end?: { dateTime: string };
  extendedProperties?: { private?: { qingBooking?: string } };
};

// The booking itself is the durable source of work. Even a crash immediately
// after a payment, move or cancellation cannot lose a pending calendar change.
const diff = ` FROM bookings b JOIN calendar_links l ON b.shop=l.shop
 LEFT JOIN calendar_events c ON c.booking=b.id AND c.shop=b.shop
 WHERE b.mode='stripe' AND b.payment IS NOT NULL AND (
   (b.status='confirmed' AND c.booking IS NULL AND b.start>?) OR
   (c.booking IS NOT NULL AND (b.status NOT IN ('confirmed','completed')
      OR c.synced_start IS NOT b.start OR c.synced_end IS NOT b.end))
 )`;
export async function calendarInfo(shop: string) {
  const link = await sql(
    "SELECT status FROM calendar_links WHERE shop=?",
    shop,
  ).first<{ status: string }>();
  const pending = link
    ? await sql(
        "SELECT count(*) AS pending" + diff + " AND b.shop=?",
        Date.now(),
        shop,
      ).first<number>("pending")
    : 0;
  return {
    configured: configured(),
    status: link?.status ?? "disconnected",
    pending: pending ?? 0,
  };
}

function contents(row: Row) {
  const r = view(row).receipt;
  const detail = new URL(shopPath(row.shop), publicOrigin());
  detail.searchParams.set("merchant", "1");
  detail.searchParams.set("order", row.id);
  const notes = r.notes
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "…")
    .replace(/\+?\d[\d ()-]{5,}\d/g, "…");
  const description = [
    r.items.map((item) => serviceLabel(item, "it")).join(" + "),
    "Totale " +
      priceLabel(
        r.total,
        r.items.some((i) => i.quote),
        "it",
      ) +
      " · Caparra versata " +
      money(r.deposit, "it"),
    notes,
    detail.href,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    summary: r.salon + " · " + r.person,
    description,
    location: r.address,
    visibility: "private",
    start: { dateTime: new Date(row.start).toISOString(), timeZone: zone },
    end: { dateTime: new Date(row.end).toISOString(), timeZone: zone },
    extendedProperties: { private: { qingBooking: row.id } },
  };
}
async function reconcile(row: Row, link: Link, id: string, remove: boolean) {
  const access = await accessToken(row.shop, link.token);
  const base =
    "https://www.googleapis.com/calendar/v3/calendars/" +
    encodeURIComponent(link.calendar) +
    "/events";
  const url = base + "/" + encodeURIComponent(id);
  async function request(method: string, body?: object, etag?: string) {
    const res = await fetch(method === "POST" ? base : url, {
      method,
      headers: {
        Authorization: "Bearer " + access,
        "Content-Type": "application/json",
        ...(etag ? { "If-Match": etag } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
      redirect: "manual",
    });
    if (res.status === 401) await invalidate(row.shop, link.token);
    return res;
  }
  // Only touch an event bearing our own booking marker. A deterministic Google ID
  // also makes a lost insert response recoverable without a second appointment.
  const found = await request("GET");
  if (found.status === 404 || found.status === 410) {
    if (remove) return;
    const created = await request("POST", { ...contents(row), id });
    requireThat(created.ok && ((await created.json()) as Existing).id === id);
    return;
  }
  requireThat(found.ok);
  const event = (await found.json()) as Existing;
  if (remove && event.status === "cancelled") return;
  requireThat(
    event.id === id &&
      event.etag &&
      event.extendedProperties?.private?.qingBooking === row.id,
  );
  if (remove) {
    const deleted = await request("DELETE", undefined, event.etag);
    requireThat(deleted.ok || deleted.status === 404 || deleted.status === 410);
  } else if (
    !event.start ||
    !event.end ||
    Date.parse(event.start.dateTime) !== row.start ||
    Date.parse(event.end.dateTime) !== row.end
  ) {
    const patched = await request("PATCH", contents(row), event.etag);
    requireThat(patched.ok);
  }
}
async function syncOne(target: Target, manual = false) {
  const now = Date.now(),
    lease = now + MIN;
  const mapping = await sql(
    `INSERT INTO calendar_events(booking,shop,event,lease)
 VALUES (?,?,?,?) ON CONFLICT(booking) DO UPDATE SET lease=excluded.lease,synced_start=NULL,synced_end=NULL
 WHERE shop=excluded.shop AND lease<=? AND (retry<=? OR ?) RETURNING event,attempts`,
    target.id,
    target.shop,
    "qn" + target.id.replaceAll("-", ""),
    lease,
    now,
    now,
    Number(manual),
  ).first<{ event: string; attempts: number }>();
  if (!mapping) return;
  try {
    const row = await sql(
      "SELECT * FROM bookings WHERE id=? AND shop=? AND mode='stripe' AND payment IS NOT NULL",
      target.id,
      target.shop,
    ).first<Row>();
    const link = await sql(
      "SELECT * FROM calendar_links WHERE shop=? AND status='connected'",
      target.shop,
    ).first<Link>();
    requireThat(row && link?.token);
    const remove = !["confirmed", "completed"].includes(row.status);
    await reconcile(row, link, mapping.event, remove);
    if (remove)
      await sql(
        "DELETE FROM calendar_events WHERE booking=? AND lease=?",
        row.id,
        lease,
      ).run();
    else
      await sql(
        "UPDATE calendar_events SET synced_start=?,synced_end=?,lease=0,retry=0,attempts=0 WHERE booking=? AND lease=?",
        row.start,
        row.end,
        row.id,
        lease,
      ).run();
    return true;
  } catch {
    const delay = Math.min(60, 2 ** Math.min(6, mapping.attempts)) * MIN;
    await sql(
      "UPDATE calendar_events SET lease=0,attempts=attempts+1,retry=? WHERE booking=? AND lease=?",
      Date.now() + delay,
      target.id,
      lease,
    ).run();
    return false;
  }
}
export async function syncCalendar(filter: Filter = {}) {
  if (!configured()) return 0;
  try {
    const now = Date.now();
    const work = await sql(
      "SELECT b.id,b.shop" +
        diff +
        `
    AND l.status='connected' AND coalesce(c.lease,0)<=? AND (coalesce(c.retry,0)<=? OR ?)
    AND (? IS NULL OR b.shop=?) AND (? IS NULL OR b.id=?)
    ORDER BY coalesce(c.retry,0),b.changed LIMIT 6`,
      now,
      now,
      now,
      Number(!!filter.manual),
      filter.shop ?? null,
      filter.shop ?? null,
      filter.booking ?? null,
      filter.booking ?? null,
    ).all<Target>();
    for (const item of work.results) {
      const success = await syncOne(item, filter.manual);
      // A concurrent cancellation or move may have landed during the Google request.
      if (
        success &&
        (await sql(
          "SELECT b.id" + diff + " AND b.id=? AND l.status='connected'",
          Date.now(),
          item.id,
        ).first())
      )
        await syncOne(item);
    }
    return work.results.length;
  } catch {
    // Calendar outages must never make Stripe replay an otherwise successful payment.
    console.warn("Calendar reconciliation deferred");
    return 0;
  }
}
