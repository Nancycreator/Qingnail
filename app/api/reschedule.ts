import { type Shop, manualSlots, slotsFor, MIN } from "../model";
import {
  blocking,
  occupied,
  requireThat,
  sql,
  validDay,
  view,
  type Row,
} from "./store";
import { syncCalendar } from "./google/sync";

export async function moveOptions(shop: Shop, row: Row, date: string) {
  validDay(date);
  requireThat(row.status === "confirmed" && row.start > Date.now(), "state");
  const { items, source } = view(row).receipt;
  requireThat(
    items.every((item) =>
      shop.services.some((service) => service.id === item.id),
    ),
    "conflict",
  );
  const busy = await occupied(shop, date, row.id, row.mode);
  return (source ? manualSlots : slotsFor)(
    shop,
    items,
    date,
    row.staff,
    busy,
    Date.now(),
  ).filter((slot) => slot.ms !== row.start);
}
export async function reschedule(
  shop: Shop,
  row: Row,
  data: {
    date: string;
    start: number;
    previousStart: number;
    revision: number;
  },
) {
  requireThat(row.status === "confirmed" && row.start > Date.now(), "state");
  requireThat(
    data.previousStart === row.start && data.revision === shop.revision,
    "conflict",
  );
  const choices = await moveOptions(shop, row, data.date);
  const slot = choices.find((item) => item.ms === data.start);
  requireThat(slot, "conflict");
  const end = slot.ms + slot.mins * MIN,
    now = Date.now();
  const changed = await sql(
    `UPDATE bookings SET start=?,end=?,changed=?
 WHERE id=? AND shop=? AND status='confirmed' AND start=? AND start>?
 AND (SELECT revision FROM shops WHERE id=?)=?
 AND NOT EXISTS (SELECT 1 FROM bookings WHERE shop=? AND mode=? AND staff=? AND id<>? AND start<? AND end>? AND ${blocking})`,
    slot.ms,
    end,
    now,
    row.id,
    shop.id,
    row.start,
    now,
    shop.id,
    shop.revision,
    shop.id,
    row.mode,
    row.staff,
    row.id,
    end,
    slot.ms,
    now,
  ).run();
  requireThat(changed.meta.changes, "conflict");
  if (row.mode === "stripe" && !view(row).receipt.source)
    await syncCalendar({ shop: shop.id, booking: row.id, manual: true });
}
