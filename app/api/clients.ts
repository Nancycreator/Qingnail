import { digest, requireThat, sql, view, type Row } from "./store";
import type { Shop } from "../model";

export async function clientRef(row: Row) {
  return row.customer
    ? await digest(JSON.stringify([row.shop, row.mode, row.customer]))
    : view(row).receipt.clientRef || row.id;
}

// Read only orders owned by this merchant. Use immutable cursor fields so a
// reschedule between pages cannot move an order across the cursor.
export async function clientHistory(
  shop: Shop,
  cursor?: { created: number; id: string },
) {
  if (cursor !== undefined)
    requireThat(
      cursor &&
        Number.isSafeInteger(cursor.created) &&
        typeof cursor.id === "string",
    );
  const { results } = await sql(
    "SELECT * FROM bookings WHERE shop=? AND mode=? AND (created,id)<(?,?) ORDER BY created DESC,id DESC LIMIT 101",
    shop.id,
    shop.live ? "stripe" : "demo",
    cursor?.created ?? Number.MAX_SAFE_INTEGER,
    cursor?.id ?? "",
  ).all<Row>();
  const orders = await Promise.all(
    results.slice(0, 100).map(async (row) => {
      const order = view(row);
      order.receipt.email = "";
      order.receipt.notes = "";
      order.receipt.clientRef = await clientRef(row);
      return order;
    }),
  );
  return { orders, more: results.length > 100 };
}
