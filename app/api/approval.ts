import { paymentDeadline } from "../model";
import { requireThat, sql, type Row } from "./store";
import { dispatch } from "./notifications";

// Both authenticated dashboard and signed email decisions consume this same hold.
export async function decide(row: Row, action: string) {
  const now = Date.now();
  requireThat(action === "approve" || action === "reject");
  const next = action === "approve" ? "awaiting_payment" : "rejected";
  const result = await sql(
    `UPDATE bookings SET status=?,changed=?,expires=?,mail=CASE WHEN mode='stripe' THEN ? END
    WHERE shop=? AND id=? AND status='awaiting_approval' AND expires>? RETURNING *`,
    next,
    now,
    action === "approve" ? paymentDeadline(row.start, now) : now,
    next,
    row.shop,
    row.id,
    now,
  ).first<Row>();
  requireThat(result, "state");
  await dispatch(result);
}

export async function expireHolds() {
  const now = Date.now();
  await sql(
    `UPDATE bookings SET reason=status,status='expired',changed=?,
    mail=CASE WHEN mode='stripe' THEN 'expired' END, checkout=NULL
    WHERE status IN ('awaiting_payment','awaiting_approval') AND expires<=?`,
    now,
    now,
  ).run();
}

export async function unpaidAction(row: Row, op: string) {
  const now = Date.now();
  requireThat(op === "cancel" || op === "pay", "state");
  if (op === "pay") {
    requireThat(
      row.status === "awaiting_payment" && row.expires > now,
      "state",
    );
    if (row.mode === "stripe") {
      const { paymentLink } = await import("./pay");
      const url = await paymentLink(row);
      requireThat(
        await sql(
          "SELECT id FROM bookings WHERE id=? AND status='awaiting_payment' AND expires>?",
          row.id,
          Date.now(),
        ).first(),
        "state",
      );
      return { url };
    }
  }
  const next = op === "pay" ? "confirmed" : "cancelled";
  const changed = await sql(
    `UPDATE bookings SET status=?,changed=?,checkout=NULL,mail=NULL
    WHERE id=? AND status=? AND expires>? AND (mode='demo' OR ?='cancelled') RETURNING *`,
    next,
    now,
    row.id,
    row.status,
    now,
    next,
  ).first<Row>();
  requireThat(changed, "state");
  if (row.mode === "stripe" && row.checkout) {
    const { closeCheckout } = await import("./pay");
    // A concurrent payment is handled by the late-refund path in the webhook.
    await closeCheckout(row).catch(() =>
      console.warn("Checkout expiration failed"),
    );
  }
  return { order: changed };
}
