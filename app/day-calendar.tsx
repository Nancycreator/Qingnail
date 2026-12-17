"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  UsersRound,
  Phone,
  Store,
} from "lucide-react";
import {
  type Shop,
  type Order,
  type T,
  type Lang,
  atRome,
  plusDay,
  ymd,
  dateText,
  dayPlan,
  calendarVisit,
  serviceLabel,
  MIN,
  depositFor,
  lengthFor,
  weekday,
  clock,
  calendarWeek,
  manualSlots,
  type Staff,
} from "./model";
import {
  ManualBooking,
  eligibleServices,
  sourceText,
  type Opening,
  type ManualInput,
} from "./manual-booking";
import { seed } from "./seed";
import { Modal } from "./ui";
import { status } from "./history";

const hour = 60 * MIN;
const px = 90;
function labels(t: T) {
  return {
    awaiting_approval: t("Da approvare", "待审批", "For approval"),
    awaiting_payment: t("Da pagare", "待付款", "Payment due"),
    confirmed: t("Confermata", "已确认", "Confirmed"),
    completed: t("Completata", "已完成", "Completed"),
  };
}
function tone(s: string) {
  return (s === "pending" ? "awaiting_payment" : s) as keyof ReturnType<
    typeof labels
  >;
}

type Props = {
  shop: Shop;
  orders: Order[];
  date: string;
  change: (day: string) => void;
  select: (order: Order) => void;
  l: Lang;
  t: T;
  example?: boolean;
  initialWeek?: boolean;
  save: (v: ManualInput) => Promise<void>;
};

export function DayCalendar({
  shop,
  orders,
  date,
  change,
  select,
  l,
  t,
  example,
  initialWeek = false,
  save,
}: Props) {
  const [weekly, week] = useState(initialWeek);
  const [opening, edit] = useState<Opening>();
  const [created, announce] = useState("");
  const [staff, pick] = useState("");
  const [now, tick] = useState(Date.now);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const interval = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(interval);
  }, []);
  const today = ymd(now);
  // The account response contains a rolling 90-day history. Avoid a partial oldest day.
  const min = plusDay(today, -89),
    max = plusDay(today, 60);
  const focusDate = date < min ? min : date > max ? max : date;
  const days = (weekly ? calendarWeek(focusDate) : [focusDate]).filter(
    (d) => d >= min && d <= max,
  );
  const plans = days.map((d) => ({ d, plan: dayPlan(shop, orders, d, now) }));
  const team = new Map(
    plans.flatMap(({ plan }) =>
      plan.columns.map((c) => [c.id, c.name] as const),
    ),
  );
  const current = team.has(staff) ? staff : weekly ? shop.team[0]?.id : "";
  const names = labels(t);
  const format = (ms: number) =>
    dateText(ms, l, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const labelDay = (d: string) =>
    dateText(atRome(d, 720), l, { day: "numeric", month: "short" });
  const weekdayText = weekly
    ? labelDay(days[0]) + " – " + labelDay(days[days.length - 1])
    : dateText(atRome(date, 720), l, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
  // Keep the two 02:00 rows on fall-back weeks, and leave the missing spring hour empty.
  const longest = Math.max(
    24,
    ...days.map((d) => (atRome(plusDay(d, 1), 0) - atRome(d, 0)) / hour),
  );
  const columns = plans.flatMap(({ d, plan }) => {
    const midnight = atRome(d, 0);
    const three = atRome(d, 180);
    const gap = (longest - 21) * hour - (three - midnight);
    const position = (ms: number) => ms - midnight + (ms >= three ? gap : 0);
    const roster = plan.columns;
    // A former team member may still have a booking on just one day of a week.
    if (current && !roster.some((c) => c.id === current)) {
      roster.push({
        id: current,
        name: team.get(current)!,
        shift: null,
        reason: "former",
        events: [],
        lanes: 1,
      });
    }
    return roster
      .filter((c) => !current || c.id === current)
      .map((c) => {
        const person = shop.team.find((p) => p.id === c.id);
        const visits = c.events.map((e) => e.order);
        const shortest = person ? shortestItem(shop, person) : undefined;
        const slots =
          d >= today && shortest && c.shift
            ? manualSlots(shop, [shortest], d, c.id, visits, now)
            : [];
        return {
          ...c,
          d,
          position,
          slots,
          key: d + "-" + c.id,
          first: position(plan.start),
          last: position(plan.end),
        };
      });
  });
  const count = columns.reduce((n, c) => n + c.events.length, 0);
  const size = (ms: number) => (ms / hour) * px;
  const first = Math.min(...columns.map((c) => c.first));
  const last = Math.max(...columns.map((c) => c.last));
  const offset = (pos: number) => size(pos - first);
  const height = offset(last);
  const hours = Array.from(
    { length: Math.round(height / px) },
    (_, i) => first + i * hour,
  );
  const width = weekly ? 119 : columns.length === 1 ? 150 : 165;
  const step = weekly ? 7 : 1;
  const previous = plusDay(date, -step),
    following = plusDay(date, step);
  const activeColumn = columns.find((c) => c.d === date);
  const create = (o: Opening) => {
    announce("");
    edit(o);
  };
  const firstFree =
    columns.find((c) => c.d === date && c.slots.length) ||
    columns.find((c) => c.slots.length);
  const layout = {
    "--hour": px + "px",
    minWidth: 54 + columns.reduce((sum, c) => sum + width * c.lanes, 0),
    gridTemplateColumns: [
      "54px",
      ...columns.map(
        (c) => "minmax(" + width * c.lanes + "px," + c.lanes + "fr)",
      ),
    ].join(" "),
  };
  const go = (d: string) => {
    announce("");
    if (d >= min && d <= max) change(d);
  };
  useEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop = 0;
      scroll.current.scrollLeft =
        weekly && activeColumn
          ? Math.max(
              0,
              (scroll.current.querySelector<HTMLElement>(".dayHead.activeDay")
                ?.offsetLeft || 54) - 54,
            )
          : 0;
    }
  }, [date, staff, weekly]);
  useEffect(() => {
    if (!created) return;
    const timeout = setTimeout(() => announce(""), 5000);
    return () => clearTimeout(timeout);
  }, [created]);
  let next: Order | undefined;
  if (!count && !example) {
    const after = atRome(plusDay(days[days.length - 1], 1), 0);
    const limit = atRome(plusDay(max, 1), 0);
    for (const o of orders) {
      if (
        o.start >= after &&
        o.start < limit &&
        (!next || o.start < next.start) &&
        (!current || o.staff === current) &&
        calendarVisit(shop, o, now)
      )
        next = o;
    }
  }
  const staffLabel = t("Tutto il team", "全部员工", "All staff");
  const calendarLabel = weekly
    ? t("Calendario settimanale", "周预约日历", "Weekly calendar")
    : t("Calendario giornaliero", "日预约日历", "Daily calendar");
  return (
    <section className="dayView" aria-label={calendarLabel}>
      <div className="viewsRow">
        <div className="viewSwitch">
          <button aria-pressed={!weekly} onClick={() => week(false)}>
            {t("Giorno", "日", "Day")}
          </button>
          <button aria-pressed={weekly} onClick={() => week(true)}>
            {t("Settimana", "周", "Week")}
          </button>
        </div>
        {firstFree && (
          <button
            className="primary quickNew"
            onClick={() =>
              create({
                staff: firstFree.id,
                date: firstFree.d,
                start: firstFree.slots[0].ms,
              })
            }
          >
            + {t("Appuntamento", "新增预约", "Booking")}
          </button>
        )}
      </div>
      <div className="dayToolbar">
        <div className="dayNav">
          <button
            className="round"
            disabled={days[0] <= min}
            aria-label={
              weekly
                ? t("Settimana precedente", "上一周", "Previous week")
                : t("Giorno prima", "前一天", "Previous day")
            }
            onClick={() => go(previous < min ? min : previous)}
          >
            <ChevronLeft size={17} />
          </button>
          <label className="dayPicker">
            <CalendarDays size={18} />
            <span>{weekdayText}</span>
            <input
              type="date"
              min={min}
              max={max}
              value={date}
              aria-label={t("Scegli data", "选择日期", "Choose date")}
              onChange={(e) => go(e.target.value)}
            />
          </label>
          <button
            className="round"
            disabled={days[days.length - 1] >= max}
            aria-label={
              weekly
                ? t("Settimana successiva", "下一周", "Next week")
                : t("Giorno dopo", "后一天", "Next day")
            }
            onClick={() => go(following > max ? max : following)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <button
          className="outline"
          aria-pressed={today === date}
          onClick={() => go(today)}
        >
          {t("Oggi", "今天", "Today")}
        </button>
        <label className="staffPick">
          <UsersRound size={17} />
          <select
            aria-label={t("Professionista", "美甲师", "Professional")}
            value={current}
            onChange={(e) => pick(e.target.value)}
          >
            {!weekly && <option value="">{staffLabel}</option>}
            {Array.from(team, ([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="dayKey">
        <strong aria-live="polite">
          {count}{" "}
          {t(
            count === 1 ? "appuntamento" : "appuntamenti",
            "笔预约",
            count === 1 ? "booking" : "bookings",
          )}
        </strong>
        {Object.entries(names).map(([key, title]) => (
          <span className={"calTone " + key} key={key}>
            {title}
          </span>
        ))}
        <span className="offKey">
          {t("Fuori turno", "非工作时间", "Off shift")}
        </span>
      </div>
      {created && (
        <div className="notice" role="status">
          {created}
        </div>
      )}
      {shop.services.length === 0 && (
        <div className="notice">
          {t(
            "Aggiungi i servizi nel Listino per aprire gli orari alle prenotazioni.",
            "请先到「价目表」添加服务项目，即可点选时段预约。",
            "Add services to your price list to start booking time slots.",
          )}
        </div>
      )}
      {firstFree && (
        <small className="calendarHint">
          {t(
            "Tocca un orario libero per aggiungere un appuntamento.",
            "点击空白时段，添加到店或电话预约。",
            "Select a free time to book a walk-in or phone visit.",
          )}
        </small>
      )}
      {!count && (
        <div className="emptyDay">
          {t(
            "Nessun appuntamento in calendario.",
            weekly ? "本周没有排入日历的预约。" : "当天没有排入日历的预约。",
            weekly
              ? "No bookings scheduled this week."
              : "No bookings scheduled for this date.",
          )}
          {next && (
            <button className="link" onClick={() => go(ymd(next.start))}>
              {t("Prossimo", "下一笔", "Next booking")} ·{" "}
              {dateText(next.start, l, { day: "numeric", month: "short" })} →
            </button>
          )}
        </div>
      )}
      <div
        className="dayScroll"
        ref={scroll}
        role="region"
        aria-label={calendarLabel}
        tabIndex={0}
      >
        <div
          className={weekly ? "dayGrid weeklyGrid" : "dayGrid"}
          style={layout}
        >
          <div className="dayCorner">{t("Roma", "罗马", "Rome")}</div>
          {columns.map((c) => (
            <div
              key={c.key}
              className={
                "dayHead" + (weekly && c.d === date ? " activeDay" : "")
              }
            >
              <b>
                {weekly ? (
                  <button
                    className="weekDate"
                    onClick={() => {
                      go(c.d);
                      week(false);
                    }}
                  >
                    {dateText(atRome(c.d, 720), l, {
                      weekday: "short",
                      day: "numeric",
                    })}
                  </button>
                ) : (
                  c.name
                )}{" "}
                <i>{c.events.length}</i>
              </b>
              <small>
                {c.shift
                  ? format(c.shift.start) + " – " + format(c.shift.end)
                  : c.reason === "away"
                    ? t("Ferie", "休假", "On leave")
                    : c.reason === "former"
                      ? t("Ex membro", "原员工", "Former staff")
                      : t("Riposo", "休息", "Day off")}
              </small>
            </div>
          ))}
          <div className="dayAxis" style={{ height }}>
            {hours.map((h) => (
              <span key={h} style={{ top: offset(h) }}>
                {clock(
                  ((h / hour - (longest > 24 && h >= 3 * hour ? 1 : 0)) * 60) %
                    1440,
                )}
              </span>
            ))}
          </div>
          {columns.map((c) => (
            <div className="dayColumn" key={c.key} style={{ height }}>
              {c.shift && (
                <div
                  className="shiftWindow"
                  style={{
                    top: offset(c.position(c.shift.start)),
                    height: size(
                      c.position(c.shift.end) - c.position(c.shift.start),
                    ),
                  }}
                />
              )}
              {c.slots.map((slot) => {
                const label =
                  t("Aggiungi", "添加预约", "Add booking") +
                  " · " +
                  c.name +
                  " · " +
                  labelDay(c.d) +
                  " · " +
                  slot.label;
                const end = Math.min(
                  slot.ms + 15 * MIN,
                  c.shift!.end,
                  ...c.events
                    .filter((e) => e.order.start > slot.ms)
                    .map((e) => e.order.start),
                );
                return (
                  <button
                    key={slot.ms}
                    className="freeSlot"
                    title={label}
                    aria-label={label}
                    style={{
                      top: offset(c.position(slot.ms)),
                      height: size(end - slot.ms),
                    }}
                    onClick={() =>
                      create({ date: c.d, staff: c.id, start: slot.ms })
                    }
                  >
                    <span>+ {slot.label}</span>
                  </button>
                );
              })}
              {c.events.map(({ order: o, lane, displayEnd }) => {
                const key = tone(o.status),
                  minutes = (o.end - o.start) / MIN;
                const time = format(o.start) + "–" + format(o.end);
                const services = o.receipt.items
                  .map((i) => serviceLabel(i, l))
                  .join(" + ");
                const text = [
                  c.name,
                  time,
                  names[key],
                  o.receipt.source && sourceText(o.receipt.source, t),
                  services,
                  o.receipt.name,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <button
                    key={o.id}
                    aria-label={text}
                    title={text}
                    className={
                      "calEvent calTone " +
                      key +
                      (weekly && minutes >= 25 && minutes < 34
                        ? " compact"
                        : minutes < 34
                          ? " brief"
                          : "")
                    }
                    style={{
                      top: offset(c.position(o.start)) + 1,
                      height:
                        size(c.position(displayEnd) - c.position(o.start)) - 2,
                      left: "calc(" + (100 * lane) / c.lanes + "% + 3px)",
                      width: "calc(" + 100 / c.lanes + "% - 6px)",
                    }}
                    onClick={() => {
                      announce("");
                      select(o);
                    }}
                  >
                    <b>{time}</b>
                    <span>
                      {o.receipt.source ? (
                        <>
                          {o.receipt.source === "phone" ? (
                            <Phone size={12} />
                          ) : (
                            <Store size={12} />
                          )}{" "}
                          {o.receipt.name}
                        </>
                      ) : (
                        services
                      )}
                    </span>
                    {minutes >= 47 && (
                      <small>
                        {o.receipt.source
                          ? services
                          : o.receipt.name || names[key]}
                      </small>
                    )}
                  </button>
                );
              })}
              {c.d === today &&
                c.position(now) >= first &&
                c.position(now) < last && (
                  <div
                    className="nowLine"
                    aria-hidden="true"
                    style={{ top: offset(c.position(now)) }}
                  />
                )}
            </div>
          ))}
        </div>
      </div>
      {opening && shop.team.some((p) => p.id === opening.staff) && (
        <ManualBooking
          shop={shop}
          orders={orders}
          opening={opening}
          now={now}
          l={l}
          t={t}
          example={example}
          close={() => edit(undefined)}
          save={async (v) => {
            await save(v);
            change(v.date);
            edit(undefined);
            announce(
              t("Appuntamento aggiunto", "已添加预约", "Booking added") +
                " · " +
                dateText(v.start, l) +
                " · " +
                v.name,
            );
          }}
        />
      )}
    </section>
  );
}

function shortestItem(shop: Shop, p: Staff) {
  return eligibleServices(shop, p).sort(
    (a, b) => lengthFor(p, [a]) - lengthFor(p, [b]),
  )[0];
}

// Keeps the public example separate from the authenticated merchant's data and actions.
export function CalendarExample({ l, t }: { l: Lang; t: T }) {
  const today = ymd(Date.now());
  const weekPreview =
    new URLSearchParams(location.search).get("view") === "week";
  const [date, change] = useState(() => {
    if (weekPreview) return plusDay(calendarWeek(today)[0], 7);
    const d = Date.now() >= atRome(today, 1170) ? plusDay(today, 1) : today;
    return weekday(d) === 0 ? plusDay(d, 1) : d;
  });
  const [detail, show] = useState<Order>();
  const examples: [number, number, number, string][] = [
    [0, 540, 2, "confirmed"],
    [0, 630, 11, "awaiting_approval"],
    [0, 810, 5, "awaiting_payment"],
    [0, 975, 1, "confirmed"],
    [1, 570, 5, "confirmed"],
    [1, 675, 0, "awaiting_payment"],
    [1, 780, 2, "confirmed"],
    [1, 900, 11, "awaiting_approval"],
    [2, 540, 11, "completed"],
    [2, 615, 2, "confirmed"],
    [2, 735, 5, "awaiting_approval"],
    [2, 945, 0, "confirmed"],
  ];
  const [demo, add] = useState<Order[]>([]);
  const orders: Order[] = calendarWeek(date).flatMap((date) =>
    weekday(date) === 0
      ? []
      : examples.map(([index, m, n, state], i) => {
          const p = seed.team[index],
            service = seed.services[n],
            start = atRome(date, m + ((weekday(date) - 1 + index) % 4) * 15);
          return {
            id: "example-" + date + "-" + i,
            shop: seed.id,
            staff: p.id,
            mode: "demo",
            status: state,
            start,
            end: start + lengthFor(p, [service]) * MIN,
            created: start,
            changed: start,
            reason: null,
            expires: Date.now() + 86400000,
            receipt: {
              items: [service],
              person: p.name,
              name: "",
              phone: "",
              email: "",
              notes: "",
              salon: seed.name,
              address: "",
              total: service.price,
              deposit: depositFor(service.price),
              early: false,
              lang: l,
            },
          };
        }),
  );
  return (
    <main className="merchant examplePage container stack">
      <div className="between wrap">
        <h2>{t("Agenda di esempio", "日历示例", "Sample calendar")}</h2>
        <a className="outline" href="/?merchant=1">
          {t("Accesso commercianti", "商家登录", "Merchant sign in")}
        </a>
      </div>
      <p className="muted">
        {t(
          "Esempio interattivo con dati fittizi. Accedi per vedere le tue prenotazioni.",
          "仅供演示，使用虚构预约。登录后可查看自己的店铺。",
          "Interactive sample with fictional bookings. Sign in to view your salon.",
        )}
      </p>
      <section className="dashboard stack">
        <DayCalendar
          shop={seed}
          orders={[...orders, ...demo]}
          save={async (v) => {
            const person = seed.team.find((p) => p.id === v.staff)!;
            const items = seed.services.filter((s) => v.items.includes(s.id));
            const start = v.start;
            const end = start + lengthFor(person, items) * MIN;
            add((old) => [
              ...old,
              {
                id: crypto.randomUUID(),
                shop: seed.id,
                staff: v.staff,
                mode: "demo",
                status: "confirmed",
                start,
                end,
                created: Date.now(),
                changed: Date.now(),
                reason: null,
                expires: 0,
                receipt: {
                  person: person.name,
                  items,
                  name: v.name,
                  phone: "",
                  email: "",
                  notes: "",
                  source: v.source,
                  lang: l,
                  early: false,
                  salon: seed.name,
                  address: "",
                  deposit: 0,
                  total: items.reduce((sum, s) => sum + s.price, 0),
                },
              },
            ]);
          }}
          date={date}
          change={change}
          select={show}
          t={t}
          l={l}
          initialWeek={weekPreview}
          example
        />
      </section>
      {detail && (
        <Modal title={detail.receipt.person} close={() => show(undefined)}>
          <b>
            {detail.receipt.items.map((i) => serviceLabel(i, l)).join(" + ")}
          </b>
          <span>
            {dateText(detail.start, l)} · {(detail.end - detail.start) / MIN}{" "}
            min
          </span>
          {detail.receipt.source && (
            <span>
              {sourceText(detail.receipt.source, t)} · {detail.receipt.name}
            </span>
          )}
          <span>{status(detail, t)}</span>
        </Modal>
      )}
    </main>
  );
}
