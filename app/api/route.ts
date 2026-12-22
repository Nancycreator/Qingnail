import { recoverMerchant, finishMerchant } from "./merchant-recovery";
import { clientHistory } from "./clients";
import { manualBook } from "./manual";
import { begin, disconnect } from "./google/oauth";
import { calendarInfo, syncCalendar } from "./google/sync";
import { moveOptions, reschedule } from "./reschedule";
import { customerSession, customerAuth } from "./customer-auth";
import { merchantAuth } from "./merchant-auth";
import {
  profile,
  managed,
  sql,
  display,
  requireThat,
  schema,
  guest,
  throttle,
  validDay,
  view,
  insert,
  occupied,
  digest,
  type Row,
} from "./store";

import {
  cancellationWindow,
  depositFor,
  slotsFor,
  DAY,
  plusDay,
  policyVersion,
  MIN,
  withStaffHours,
} from "../model";
import { ready, refund, suffix } from "./pay";
import { decide, unpaidAction } from "./approval";
import { dispatch } from "./notifications";
export const dynamic = "force-dynamic";
async function handle(req: Request, headers: Headers) {
  requireThat(
    (!req.headers.get("origin") ||
      new URL(req.headers.get("origin")!).host === new URL(req.url).host) &&
      req.headers.get("content-type")?.startsWith("application/json"),
  );
  const raw = await req.text();
  requireThat(raw.length <= 150000);
  const b = JSON.parse(raw),
    op = b.op;
  const shop = typeof b.shop === "string" ? b.shop : "qing-nail";
  if (typeof op === "string" && op.startsWith("customer"))
    return customerAuth(req, headers, b);
  if (op === "merchantRecover") return recoverMerchant(req, b);
  if (op === "merchantFinish") return finishMerchant(req, b);
  if (op === "shop")
    return { shop: display(await profile(shop)), now: Date.now() };
  if (op === "slots" || op === "book") {
    const s = await profile(shop);
    validDay(b.date);
    const span = op === "slots" && b.span !== undefined ? b.span : 1;
    requireThat(Number.isInteger(span) && span >= 1 && span <= 7);
    if (span > 1) validDay(plusDay(b.date, span - 1));
    const busy = await occupied(s, b.date, "", undefined, span);
    if (op === "slots") return { busy, now: Date.now(), rev: s.revision };
    await throttle(req, "book", 10, 30 * MIN);
    requireThat(b.revision === s.revision, "conflict");
    requireThat(Array.isArray(b.items) && b.items.length > 0);
    const items = display(s).services.filter((v) => b.items.includes(v.id));
    requireThat(items.length === b.items.length);
    const now = Date.now();
    const slot = slotsFor(s, items, b.date, b.staff, busy, now).find(
      (x) => x.ms === b.start && x.person.id === b.staff,
    );
    requireThat(slot, "conflict");
    const early = b.start < now + 14 * DAY;
    requireThat(
      b.accept === true &&
        (!early || b.early === true) &&
        b.policy === policyVersion,
    );
    const customer = await customerSession(req);
    if (b.accountEmail !== undefined)
      requireThat((customer?.email ?? null) === b.accountEmail, "auth");
    const g = guest.parse(
      s.live
        ? b
        : {
            ...b,
            name: "Demo",
            phone: "00000000",
            email: "demo@example.invalid",
            notes: "",
          },
    );
    const total = items.reduce((a, x) => a + x.price, 0),
      deposit = depositFor(total);
    requireThat(deposit === b.deposit && (!s.live || ready(shop)), "stripe");
    const code = crypto.randomUUID().replaceAll("-", "");
    const checkout = !!s.autoApprove && b.checkout === true;
    const row = await insert(
      s,
      {
        ...g,
        items,
        person: slot.person.name,
        total,
        deposit,
        salon: s.name,
        address: s.address,
        early,
        policy: policyVersion,
      } as Parameters<typeof insert>[1],
      b.staff,
      b.start,
      slot.mins,
      code,
      customer?.id ?? null,
      checkout,
    );
    const result = { order: view(row), code: customer ? undefined : code };
    if (checkout && s.live) {
      try {
        const { url } = await unpaidAction(row, "pay");
        return { ...result, url };
      } catch {
        // Keep the hold and give the guest their lookup code so they can retry.
        return { ...result, checkoutFailed: true };
      }
    }
    if (!checkout) await dispatch(row);
    return result;
  }
  if (["lookup", "pay", "cancel", "withdraw"].includes(op)) {
    let row: Row | null;
    if (typeof b.code === "string" && b.code.length === 32) {
      row = await sql(
        "SELECT * FROM bookings WHERE digest=? AND customer IS NULL",
        await digest(b.code),
      ).first<Row>();
    } else {
      requireThat(typeof b.id === "string" && b.id.length === 36, "code");
      const customer = await customerSession(req);
      requireThat(customer, "auth");
      row = await sql(
        "SELECT * FROM bookings WHERE id=? AND customer=?",
        b.id,
        customer.id,
      ).first<Row>();
    }
    requireThat(row, "code");
    if (op === "lookup") return { order: view(row) };
    if (
      row.status === "awaiting_approval" ||
      row.status === "awaiting_payment"
    ) {
      const result = await unpaidAction(row, op);
      return result.order ? { order: view(result.order) } : { url: result.url };
    }
    requireThat(op !== "pay", "state");
    const now = Date.now();
    requireThat(
      row.status === "confirmed" &&
        (op === "withdraw" ? now <= row.created + 14 * DAY : row.start > now),
      "state",
    );
    const status =
      op === "withdraw" || cancellationWindow(row.start, now) === "open"
        ? "refunding"
        : "review";
    const result = await sql(
      "UPDATE bookings SET status=?,reason=?,changed=?,mail=NULL WHERE id=? AND status='confirmed'",
      status,
      op,
      now,
      row.id,
    ).run();
    requireThat(result.meta.changes, "state");
    await Promise.all([
      status === "refunding" ? refund(row).catch(() => {}) : undefined,
      row.mode === "stripe"
        ? syncCalendar({ shop: row.shop, booking: row.id, manual: true })
        : undefined,
    ]);
    return {
      order: view(
        (await sql("SELECT * FROM bookings WHERE id=?", row.id).first<Row>())!,
      ),
    };
  }
  requireThat(
    [
      "account",
      "login",
      "register",
      "firstPassword",
      "changePassword",
      "logout",
      "reload",
      "save",
      "manualBook",
      "clientHistory",
      "manage",
      "moveOptions",
      "calendarConnect",
      "calendarDisconnect",
      "calendarRetry",
    ].includes(op),
  );
  const auth = await merchantAuth(req, b, headers);
  if (!("owner" in auth) || !auth.owner) return auth;
  const uid = auth.owner;
  let s = await managed(uid);
  requireThat(s, "auth");
  if (op === "clientHistory") return clientHistory(s, b.cursor);
  if (op === "calendarConnect") return begin(req, s.id);
  const revoke =
    op === "calendarDisconnect" ? await disconnect(s.id) : undefined;
  if (op === "calendarRetry") await syncCalendar({ shop: s.id, manual: true });
  if (op === "save") {
    requireThat(s && s.revision === b.data?.revision, "conflict");
    const clean = schema.parse({
      autoApprove: s.autoApprove,
      approvalHours: s.approvalHours,
      ...b.data,
    });
    if (clean.live)
      requireThat(
        ready(s.id) &&
          clean.address &&
          clean.legal &&
          clean.phone &&
          /^.+@.+\..+$/.test(clean.email) &&
          clean.privacy.trim() &&
          clean.services.length,
        "stripe",
      );
    const updated = withStaffHours(
      { ...clean, id: s.id, revision: s.revision + 1 },
      s,
    );
    requireThat(JSON.stringify(updated).length < 120000);
    const saved = await sql(
      "UPDATE shops SET profile=?,revision=revision+1 WHERE id=? AND owner=? AND revision=?",
      JSON.stringify(updated),
      s.id,
      uid,
      s.revision,
    ).run();
    requireThat(saved.meta.changes, "conflict");
    s = updated;
  }
  if (op === "manualBook") {
    await throttle(req, "manual:" + s.id, 100, 30 * MIN);
    await manualBook(s, b);
  }
  if (op === "manage" || op === "moveOptions") {
    requireThat(s, "auth");
    const row = await sql(
      "SELECT * FROM bookings WHERE shop=? AND id=?",
      s.id,
      b.id,
    ).first<Row>();
    requireThat(row, "missing");
    const now = Date.now(),
      action = b.action;
    if (op === "moveOptions") {
      const times = await moveOptions(s, row, b.date);
      return {
        rev: s.revision,
        times: times.map(({ ms, label }) => ({ ms, label })),
      };
    }
    if (action === "reschedule") {
      await reschedule(s, row, b);
    } else if (action === "approve" || action === "reject") {
      await decide(row, action);
    } else {
      const manual = !!view(row).receipt.source;
      const allowed: Record<string, string[]> = manual
        ? {
            confirmed: ["completed", "cancelled", "no_show"],
          }
        : {
            confirmed: ["completed", "review", "refunding"],
            review: ["retained", "refunding"],
            retained: ["refunding"],
            refunding: ["refunding"],
          };
      requireThat(
        allowed[row.status]?.includes(action) &&
          (["completed", "review", "no_show"].includes(action)
            ? row.start <= now
            : true),
        "state",
      );
      const state =
        action === "review" || action === "no_show"
          ? "no-show"
          : action === "refunding" && row.status === "confirmed"
            ? "salon"
            : row.reason;
      if (action === "completed") {
        const receipt = view(row).receipt;
        const total = b.finalTotal ?? receipt.total;
        requireThat(
          Number.isSafeInteger(total) &&
            total >= receipt.total &&
            total <= 200000000 &&
            (total === receipt.total ||
              receipt.items.some((item) => item.quote)),
        );
        receipt.finalTotal = total;
        row.receipt = JSON.stringify(receipt);
      }
      const change = await sql(
        "UPDATE bookings SET status=?,changed=?,reason=?,receipt=?,mail=NULL WHERE id=? AND shop=? AND status=?",
        action,
        now,
        state,
        row.receipt,
        row.id,
        s.id,
        row.status,
      ).run();
      requireThat(change.meta.changes, "state");
      await Promise.all([
        action === "refunding" ? refund(row).catch(() => {}) : undefined,
        row.mode === "stripe" && ["refunding", "review"].includes(action)
          ? syncCalendar({ shop: s.id, booking: row.id, manual: true })
          : undefined,
      ]);
    }
  }
  const rows = s
    ? await sql(
        "SELECT * FROM bookings WHERE shop=? AND start>=? ORDER BY start",
        s.id,
        Date.now() - 90 * DAY,
      ).all<Row>()
    : null;
  return {
    shop: s,
    calendar: await calendarInfo(s.id),
    revoke,
    orders: rows?.results.map(view) ?? [],
    user: auth.email,
    ready: s ? ready(s.id) : false,
    suffix: s ? suffix(s.id) : "",
  };
}
export async function POST(req: Request) {
  try {
    const headers = new Headers({ "Cache-Control": "private, no-store" });
    const result = await handle(req, headers);
    return Response.json(result, { headers });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "invalid";
    return Response.json(
      {
        error: [
          "link",
          "mail",
          "code",
          "calendar",
          "password",
          "different",
          "used",
          "credentials",
          "auth",
          "state",
          "missing",
          "conflict",
          "stripe",
          "rate",
          "taken",
        ].includes(msg)
          ? msg
          : "invalid",
      },
      {
        status: msg === "auth" ? 401 : msg === "rate" ? 429 : 400,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
