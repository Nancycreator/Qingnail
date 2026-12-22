import { z } from "zod";
import { manualSlots, type Shop } from "../model";
import { clientRef } from "./clients";
import {
  sql,
  type Row,
  view,
  display,
  insert,
  occupied,
  requireThat,
  validDay,
} from "./store";

const manual = z.object({
  shop: z.string(),
  repeatOf: z.string().uuid().optional(),
  revision: z.number().int(),
  staff: z.string().min(1),
  date: z.string(),
  start: z.number().int(),
  items: z.array(z.string()).min(1).max(200),
  source: z.enum(["walkin", "phone"]),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(30).default(""),
  notes: z.string().trim().max(500).default(""),
  lang: z.enum(["it", "zh", "en"]),
});

export async function manualBook(shop: Shop, body: unknown) {
  const b = manual.parse(body);
  requireThat(shop.id === b.shop && shop.revision === b.revision, "conflict");
  validDay(b.date);
  const items = display(shop).services.filter((v) => b.items.includes(v.id));
  requireThat(items.length === b.items.length);
  const busy = await occupied(shop, b.date);
  const slot = manualSlots(shop, items, b.date, b.staff, busy, Date.now()).find(
    (x) => x.ms === b.start && x.person.id === b.staff,
  );
  requireThat(slot, "conflict");
  const previous = b.repeatOf
    ? await sql(
        "SELECT * FROM bookings WHERE id=? AND shop=? AND mode=?",
        b.repeatOf,
        shop.id,
        shop.live ? "stripe" : "demo",
      ).first<Row>()
    : null;
  requireThat(!b.repeatOf || previous, "missing");
  const original = previous ? view(previous).receipt : undefined;
  const phone = shop.live ? (original?.phone ?? b.phone) : "";
  requireThat(
    !phone ||
      (/^[+0-9 ()-]+$/.test(phone) && phone.replace(/\D/g, "").length >= 6),
  );
  // No customer account or lookup code is issued for merchant-only records.
  await insert(
    shop,
    {
      items,
      person: slot.person.name,
      source: b.source,
      name: original?.name ?? b.name,
      clientRef: previous ? await clientRef(previous) : undefined,
      phone,
      notes: shop.live ? b.notes : "",
      email: "",
      lang: b.lang,
      total: items.reduce((sum, item) => sum + item.price, 0),
      deposit: 0,
      early: false,
      salon: shop.name,
      address: shop.address,
    },
    slot.person.id,
    slot.ms,
    slot.mins,
    crypto.randomUUID(),
  );
}
