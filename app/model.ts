export type Lang = "it" | "zh" | "en";
export type T = (it: string, zh: string, en: string) => string;
export const translate =
  (lang: Lang): T =>
  (it, zh, en) =>
    ({ it, zh, en })[lang] || it;
export const categories = [
  ["Manicure", "手部美甲", "Manicure"],
  ["Gel", "凝胶美甲", "Gel"],
  ["Pedicure", "足部护理", "Pedicure"],
  ["Depilazione", "脱毛", "Waxing"],
  ["Massaggi", "按摩", "Massage"],
  ["Viso e ciglia", "面部与美睫", "Face & lashes"],
];
export const cats = (t: T) => categories.map((a) => t(a[0], a[1], a[2]));
export type Service = {
  id: string;
  cat: number;
  it: string;
  zh: string;
  en: string;
  price: number;
  mins: number;
  img: number;
  quote: string;
  note: string;
};
// A nonempty quote marks a variable service. The numeric price in cents is
// the bookable minimum. Never compute the deposit from a free-text label.
export function bookingService(shop: string, item: Service): Service {
  // The original menu added an unconfirmed €3 to a €25 base. Limit the
  // correction to the exact legacy row and leave merchant edits intact.
  if (
    shop === "qing-nail" &&
    item.id === "s10" &&
    item.price === 2800 &&
    item.quote === "€25 + 3?"
  )
    return { ...item, price: 2500, quote: "da €25" };
  return item;
}

export function priceLabel(cents: number, variable: boolean, l: Lang) {
  const amount = money(cents, l);
  if (!variable) return amount;
  return translate(l)("da " + amount, amount + " 起", "from " + amount);
}

export function rangeLimit(item: Service) {
  const range = item.quote.match(/^€?([0-9.,]+)\s*[-–]\s*€?([0-9.,]+)$/);
  if (!range) return;
  const cents = (value: string) =>
    Math.round(Number(value.replace(",", ".")) * 100);
  const max = cents(range[2]);
  if (cents(range[1]) === item.price && Number.isFinite(max)) return max;
}

export function validRange(item: Service) {
  const max = rangeLimit(item);
  return max === undefined || max > item.price;
}

export type Shift = { open: number; close: number };
export type Staff = {
  // 0 is Sunday. Minutes are wall-clock times in Europe/Rome.
  hours?: Record<number, Shift>;
  id: string;
  name: string;
  days: number[];
  time: Record<string, number>;
  away: string[];
};
export type Shop = {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  legal: string;
  open: number;
  close: number;
  days: number[];
  services: Service[];
  team: Staff[];
  live: boolean;
  autoApprove?: boolean;
  approvalHours?: number;
  revision: number;
  privacy: string;
};
export type Busy = { staff: string; start: number; end: number };
export type Receipt = {
  clientRef?: string;
  source?: "walkin" | "phone";
  items: Service[];
  person: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  total: number;
  deposit: number;
  finalTotal?: number;
  policy?: string;
  salon: string;
  address: string;
  early: boolean;
  lang: Lang;
};
export type Order = Busy & {
  id: string;
  shop: string;
  mode: string;
  receipt: Receipt;
  created: number;
  changed: number;
  reason: string | null;
  status: string;
  expires: number;
};
export const DAY = 86400000,
  MIN = 60000,
  zone = "Europe/Rome";
export function cancellationWindow(start: number, now: number) {
  if (start <= now) return "past";
  return start - now >= DAY ? "open" : "late";
}
export const lc = (l: Lang) => ({ it: "it-IT", en: "en-GB", zh: "zh-CN" })[l];
const romeDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const ymd = (ms: number) => romeDay.format(ms);
export const dateText = (
  ms: number,
  l: Lang,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  },
) => new Intl.DateTimeFormat(lc(l), { timeZone: zone, ...options }).format(ms);
export const clock = (m: number) =>
  [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, "0")).join(":");
export const midnight = (d: string) => Date.parse(d + "T00:00:00Z");
export const plusDay = (d: string, n: number) =>
  new Date(midnight(d) + n * DAY).toISOString().slice(0, 10);
export function firstScheduledDay(
  start: string,
  lastOffset: number,
  available: (day: string) => boolean,
) {
  for (let offset = 0; offset <= lastOffset; offset++) {
    const day = plusDay(start, offset);
    if (available(day)) return day;
  }
  return start;
}
export const weekday = (d: string) => new Date(midnight(d)).getUTCDay();
const romeHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone,
  hour: "2-digit",
  hourCycle: "h23",
});
// Rome changes at 01:00 UTC. Keep the first occurrence of a repeated hour;
// spring-forward times with no matching instant are excluded by slotsFor.
function romeDayClock(d: string) {
  const utc = midnight(d);
  const before = Number(romeHour.format(utc)) * 60;
  const after = (Number(romeHour.format(utc + 12 * 60 * MIN)) - 12) * 60;
  const instant = (minutes: number) =>
    utc + (minutes - (minutes < 60 + before ? before : after)) * MIN;
  const missing = (minutes: number) =>
    minutes >= 60 + before && minutes < 60 + after;
  return { instant, missing };
}
export function atRome(d: string, minutes: number) {
  const local = romeDayClock(d);
  return local.missing(minutes) ? NaN : local.instant(minutes);
}

export function templateHours({ open, close }: Shift): Record<number, Shift> {
  return Object.fromEntries(
    Array.from({ length: 7 }, (_, i) => [i, { open, close }]),
  );
}
// Old profiles saved only weekday flags. Freeze their original template
// when loaded, so future edits to display hours do not move existing shifts.
export function withStaffHours(s: Shop, previous?: Shop): Shop {
  return {
    ...s,
    team: s.team.map((p) => ({
      ...p,
      hours: {
        ...templateHours(s),
        // A pre-upgrade editor sends weekday flags without shift times.
        ...previous?.team.find((staff) => staff.id === p.id)?.hours,
        ...p.hours,
      },
    })),
  };
}
export function outsideTemplate(s: Shop, p: Staff) {
  return p.days.some((day) => {
    const shift = p.hours?.[day] ?? s;
    return (
      !s.days.includes(day) || shift.open < s.open || shift.close > s.close
    );
  });
}
export const money = (cents: number, l: Lang) =>
  new Intl.NumberFormat(lc(l), {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
export const duration = (n: number, t: T) =>
  n >= 60
    ? Math.floor(n / 60) +
      t(" h", " 小时", " h") +
      (n % 60 ? " " + (n % 60) + t(" min", " 分钟", " min") : "")
    : n + t(" min", " 分钟", " min");
export const lengthFor = (person: Staff, items: Service[]) =>
  items.reduce((sum, s) => sum + (person.time[s.id] ?? s.mins), 0);
export const capable = (person: Staff, items: Service[]) =>
  items.every((s) => person.time[s.id] !== 0);
function availableSlots(
  s: Shop,
  items: Service[],
  date: string,
  who: string,
  busy: Busy[],
  earliest: number,
) {
  type Slot = { ms: number; person: Staff; mins: number; label: string };
  const slots = new Map<number, Slot>();
  if (!items.length) return [];
  const day = weekday(date);
  const local = romeDayClock(date);
  for (const person of s.team) {
    if (
      (who && who !== person.id) ||
      !person.days.includes(day) ||
      person.away.includes(date) ||
      !capable(person, items)
    )
      continue;
    const { open, close } = person.hours?.[day] ?? s;
    const mins = lengthFor(person, items);
    const end = local.instant(local.missing(close) ? 180 : close);
    for (let i = open; i < close; i += 15) {
      if (local.missing(i)) continue;
      const ms = local.instant(i);
      if (ms < earliest || ms + mins * MIN > end || slots.has(ms)) continue;
      if (
        busy.some(
          (b) =>
            b.staff === person.id && b.start < ms + mins * MIN && b.end > ms,
        )
      )
        continue;
      slots.set(ms, { ms, person, mins, label: clock(i) });
    }
  }
  return Array.from(slots.values()).sort((a, b) => a.ms - b.ms);
}
export const slotsFor = (
  shop: Shop,
  items: Service[],
  date: string,
  staff: string,
  busy: Busy[],
  now: number,
) => availableSlots(shop, items, date, staff, busy, now + 60 * MIN);

// A walk-in may start in the active quarter of the staff shift, never an earlier one.
export const manualSlots = (
  shop: Shop,
  items: Service[],
  date: string,
  staff: string,
  busy: Busy[],
  now: number,
) => availableSlots(shop, items, date, staff, busy, now - 15 * MIN + 1);

export function calendarWeek(date: string) {
  const monday = plusDay(date, -((weekday(date) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => plusDay(monday, i));
}
export const shopPath = (id: string) =>
  id === "qing-nail" ? "/" : "/?s=" + encodeURIComponent(id);
export function law(n: number) {
  if (n === 54)
    return "https://www.normattiva.it/atto/caricaDettaglioAtto?atto.codiceRedazionale=26G00002&atto.dataPubblicazioneGazzetta=2026-01-08&qId=&tipoDettaglio=originario";
  const civil = n === 1385;
  return (
    "https://www.gazzettaufficiale.it/atto/serie_generale/caricaArticolo?art.codiceRedazionale=" +
    (civil
      ? "042U0262&art.dataPubblicazioneGazzetta=1942-04-04&art.flagTipoArticolo=2"
      : "005G0232&art.dataPubblicazioneGazzetta=2005-10-08&art.flagTipoArticolo=0") +
    "&art.idArticolo=" +
    n +
    "&art.idGruppo=" +
    (civil ? 172 : n === 33 ? 12 : 18) +
    "&art.idSottoArticolo=1&art.idSottoArticolo1=10&art.progressivo=0&art.versione=" +
    (civil ? 1 : 3)
  );
}
export const serviceLabel = (s: Service, l: Lang) => s[l] || s.it;
export const policyVersion = "2026-12-c";

// All money is in cents. Compute once on the combined minimum, not per item.
export function depositFor(total: number) {
  return Math.min(total, Math.ceil(total / 2000) * 500);
}
export const paymentDeadline = (start: number, now: number) =>
  Math.min(start, now + 120 * MIN);
export function approvalDeadline(shop: Shop, start: number, now: number) {
  // Leave enough time for a Stripe Checkout session before a near-term visit.
  return Math.min(
    start - (shop.live ? 31 * MIN : 0),
    now + (shop.approvalHours ?? 12) * 60 * MIN,
  );
}
export function awaiting(status: string) {
  return ["awaiting_approval", "awaiting_payment", "pending"].includes(status);
}

// A Rome calendar week can contain shorter or longer days. Never step by 24h.
export function bookableWeek(
  shop: Shop,
  items: Service[],
  first: string,
  who: string,
  busy: Busy[],
  now: number,
) {
  const end = plusDay(ymd(now), 60);
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const date = plusDay(first, i);
    if (date > end) break;
    rows.push({ date, slots: slotsFor(shop, items, date, who, busy, now) });
  }
  return rows;
}

function searchable(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "");
}
export function agendaRows(
  all: Order[],
  date: string,
  staff: string,
  term: string,
) {
  const q = searchable(term.trim().replace(/^#/, ""));
  return all
    .filter((o) => {
      if ((staff && staff !== o.staff) || (date && ymd(o.start) !== date))
        return false;
      if (!q) return true;
      const r = o.receipt;
      return [
        o.id,
        r.person,
        r.name,
        r.email,
        r.phone?.replace(/[().-]/g, ""),
        ...r.items.flatMap((x) => [x.it, x.en, x.zh]),
      ].some((v) => v && searchable(v).includes(q));
    })
    .sort(
      (a, b) =>
        Number(b.status === "awaiting_approval") -
          Number(a.status === "awaiting_approval") ||
        (a.status === "awaiting_approval"
          ? a.expires - b.expires
          : a.start - b.start),
    );
}

export function calendarVisit(shop: Shop, o: Order, now: number) {
  return (
    o.shop === shop.id &&
    o.mode === (shop.live ? "stripe" : "demo") &&
    (o.status === "confirmed" ||
      o.status === "completed" ||
      (awaiting(o.status) && o.expires > now))
  );
}

// A short visit needs a usable touch target. Reserve a display lane, never extra booking time.
export const calendarMinMinutes = 20;
export function dayPlan(
  shop: Shop,
  orders: Order[],
  date: string,
  now: number,
) {
  const hour = 60 * MIN;
  const startOfDay = atRome(date, 0),
    nextDay = atRome(plusDay(date, 1), 0);
  const day = weekday(date);
  const owners = new Map(shop.team.map((p) => [p.id, p.name]));
  const visits = orders
    .filter(
      (o) =>
        o.start >= startOfDay &&
        o.start < nextDay &&
        calendarVisit(shop, o, now),
    )
    .sort((a, b) => a.start - b.start || a.end - b.end);
  // Preserve appointments even when an employee was removed or their shift changed.
  for (const o of visits)
    if (!owners.has(o.staff)) owners.set(o.staff, o.receipt.person);
  const wall = (minute: number) => {
    const instant = atRome(date, minute);
    return Number.isFinite(instant) ? instant : atRome(date, 180);
  };
  let first = nextDay,
    last = startOfDay;
  const columns = Array.from(owners, ([id, name]) => {
    const p = shop.team.find((person) => person.id === id);
    const reason = !p
      ? "former"
      : p.away.includes(date)
        ? "away"
        : !p.days.includes(day)
          ? "off"
          : "";
    const hours = p?.hours?.[day] ?? shop;
    const shift = reason
      ? null
      : { start: wall(hours.open), end: wall(hours.close) };
    if (shift) {
      first = Math.min(first, shift.start);
      last = Math.max(last, shift.end);
    }
    const ends: number[] = [];
    const events = visits
      .filter((o) => o.staff === id)
      .map((order) => {
        const displayEnd = Math.max(
          order.end,
          order.start + calendarMinMinutes * MIN,
        );
        let lane = ends.findIndex((end) => end <= order.start);
        if (lane === -1) lane = ends.length;
        ends[lane] = displayEnd;
        first = Math.min(first, order.start);
        last = Math.max(last, displayEnd);
        return { order, lane, displayEnd };
      });
    return { id, name, shift, reason, events, lanes: Math.max(1, ends.length) };
  });
  if (first >= last) {
    first = wall(shop.open);
    last = wall(shop.close);
  }
  return {
    columns,
    start: Math.floor(first / hour) * hour,
    end: Math.ceil(last / hour) * hour,
    count: visits.length,
  };
}

// A name alone is not an identity. Without a usable phone we only join
// bookings via an explicit repeat or a shop-scoped account reference.
function phoneKey(text: string) {
  return text
    .replace(/[^\d+]/g, "")
    .replace(/^(?:\+39|0039)/, "")
    .replace(/\D/g, "");
}
export function clientProfiles(orders: Order[], shop: Shop) {
  const groups = new Map<string, Order[]>();
  for (const o of orders) {
    if (o.shop !== shop.id || o.mode !== (shop.live ? "stripe" : "demo"))
      continue;
    const r = o.receipt,
      phone = phoneKey(r.phone);
    const key =
      shop.live &&
      phone.length >= 6 &&
      !/^0+$/.test(phone) &&
      searchable(r.name)
        ? "phone:" + phone + ":" + searchable(r.name)
        : "ref:" + (r.clientRef || o.id);
    const group = groups.get(key) ?? [];
    group.push(o);
    groups.set(key, group);
  }
  return Array.from(groups, ([key, history]) => {
    history.sort((a, b) => b.start - a.start);
    const recent = history[0],
      done = history.filter((o) => o.status === "completed");
    const counts = new Map<string, { item: Service; count: number }>();
    const staff = new Map<string, { name: string; count: number }>();
    let spend = 0;
    for (const o of done) {
      const r = o.receipt;
      spend += r.finalTotal ?? r.total;
      for (const item of r.items) {
        const freq = counts.get(item.id) ?? { item, count: 0 };
        freq.count++;
        counts.set(item.id, freq);
      }
      const person = staff.get(o.staff) ?? { name: r.person, count: 0 };
      person.count++;
      staff.set(o.staff, person);
    }
    const frequent = (a: { count: number }, b: { count: number }) =>
      b.count - a.count;
    // Trial numbers are fictional and derived for display only.
    const demoNumber = Array.from(key).reduce(
      (a, c) => (a * 31 + c.charCodeAt(0)) % 1000000,
      0,
    );
    const phone = shop.live
      ? recent.receipt.phone
      : "000 " + String(demoNumber).padStart(6, "0");
    return {
      key,
      history,
      phone,
      name: recent.receipt.name,
      visits: done.length,
      spend,
      repeat: done[0] ?? recent,
      services: Array.from(counts.values()).sort(frequent),
      person: Array.from(staff.values()).sort(frequent)[0]?.name,
    };
  }).sort((a, b) => b.history[0].start - a.history[0].start);
}
export function clientMatches(
  p: { name: string; phone: string },
  term: string,
) {
  const q = searchable(term);
  if (!q || searchable(p.name).includes(q)) return true;
  if (!/^[+\d\s()-]+$/.test(term)) return false;
  const digits = phoneKey(term);
  return !!digits && phoneKey(p.phone).includes(digits);
}
