import { env } from "cloudflare:workers";
import { sql, requireThat, type Row } from "./store";
import { type Receipt, shopPath, MIN } from "../model";
export const suffix = (shop: string) =>
  shop === "qing-nail" ? "" : "_" + shop.replaceAll("-", "_").toUpperCase();
function secret(shop: string, name: string) {
  return (env as unknown as Record<string, string>)[name + suffix(shop)];
}
export const ready = (shop: string) =>
  !!(
    secret(shop, "STRIPE_SECRET_KEY") && secret(shop, "STRIPE_WEBHOOK_SECRET")
  );
async function stripe(
  shop: string,
  path: string,
  params: Record<string, string>,
  key: string,
) {
  const token = secret(shop, "STRIPE_SECRET_KEY");
  requireThat(token, "stripe");
  const res = await fetch("https://api.stripe.com/v1/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": key,
    },
    body: new URLSearchParams(params),
  });
  requireThat(res.ok, "stripe");
  return (await res.json()) as { url: string; status: string };
}
export async function checkout(row: Row, origin: string) {
  const r = JSON.parse(row.receipt) as Receipt;
  const back =
    origin +
    shopPath(row.shop) +
    (row.shop === "qing-nail" ? "?" : "&") +
    "order=" +
    row.id;
  const session = await stripe(
    row.shop,
    "checkout/sessions",
    {
      mode: "payment",
      "payment_method_types[0]": "card",
      customer_email: r.email,
      client_reference_id: row.id,
      "metadata[reservation]": row.id,
      "line_items[0][price_data][currency]": "eur",
      "line_items[0][price_data][unit_amount]": String(r.deposit),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][product_data][name]":
        r.salon + " · Caparra 25% · " + row.id.slice(0, 8),
      expires_at: String(Math.floor((row.expires - MIN) / 1000)),
      success_url: back,
      cancel_url: back,
    },
    "pay-" + row.id,
  );
  requireThat(
    session.url?.startsWith("https://checkout.stripe.com/"),
    "stripe",
  );
  return session.url;
}
export async function refund(row: Row) {
  if (row.mode === "stripe") {
    requireThat(row.payment, "stripe");
    const result = await stripe(
      row.shop,
      "refunds",
      { payment_intent: row.payment },
      "ref-" + row.id,
    );
    if (result.status !== "succeeded") return;
  }
  await sql(
    "UPDATE bookings SET status='refunded',changed=? WHERE id=? AND status='refunding'",
    Date.now(),
    row.id,
  ).run();
}
async function webhook(req: Request) {
  const shop = new URL(req.url).searchParams.get("shop") || "qing-nail";
  const key = secret(shop, "STRIPE_WEBHOOK_SECRET");
  requireThat(key && /^[a-z0-9-]+$/.test(shop));
  const chunks = (req.headers.get("stripe-signature") || "").split(",");
  const ts = chunks.find((x) => x.startsWith("t="))?.slice(2);
  requireThat(ts && Math.abs(Number(ts) * 1000 - Date.now()) <= 5 * MIN);
  const raw = await req.text(),
    enc = new TextEncoder();
  const hmac = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await Promise.all(
    chunks
      .filter((x) => /^v1=[a-f0-9]{64}$/.test(x))
      .map((x) =>
        crypto.subtle.verify(
          "HMAC",
          hmac,
          Uint8Array.from(x.slice(3).match(/../g)!, (p) => parseInt(p, 16)),
          enc.encode(ts + "." + raw),
        ),
      ),
  );
  requireThat(valid.includes(true));
  const event = JSON.parse(raw),
    o = event.data.object;
  if (
    event.type === "refund.updated" &&
    o.status === "succeeded" &&
    o.payment_intent
  ) {
    await sql(
      "UPDATE bookings SET status='refunded',changed=? WHERE shop=? AND payment=? AND status='refunding'",
      Date.now(),
      shop,
      o.payment_intent,
    ).run();
    return;
  }
  if (
    !["checkout.session.completed", "checkout.session.expired"].includes(
      event.type,
    ) ||
    !o.metadata?.reservation
  )
    return;
  const row = await sql(
    "SELECT * FROM bookings WHERE id=? AND shop=? AND mode='stripe'",
    o.metadata.reservation,
    shop,
  ).first<Row>();
  requireThat(row);
  if (event.type.endsWith("expired")) {
    await sql(
      "UPDATE bookings SET status='expired' WHERE id=? AND status='pending'",
      row.id,
    ).run();
    return;
  }
  requireThat(
    o.payment_status === "paid" &&
      o.currency === "eur" &&
      o.amount_total === JSON.parse(row.receipt).deposit &&
      o.payment_intent &&
      o.client_reference_id === row.id,
  );
  const now = Date.now();
  await sql(
    "UPDATE bookings SET status=CASE WHEN status='pending' AND expires>? THEN 'confirmed' ELSE 'refunding' END,payment=?,changed=? WHERE id=? AND status IN ('pending','expired')",
    now,
    o.payment_intent,
    now,
    row.id,
  ).run();
  const updated = await sql(
    "SELECT * FROM bookings WHERE id=?",
    row.id,
  ).first<Row>();
  if (updated?.status === "refunding") await refund(updated);
}
export async function stripeEvent(req: Request) {
  try {
    await webhook(req);
    return new Response("ok");
  } catch {
    return new Response("Rejected", { status: 400 });
  }
}
