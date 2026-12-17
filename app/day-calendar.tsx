"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  UsersRound,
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
} from "./model";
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
}: Props) {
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
  const plan = dayPlan(shop, orders, date, now);
  const selected = plan.columns.find((c) => c.id === staff);
  const columns = selected ? [selected] : plan.columns;
  const count = selected ? selected.events.length : plan.count;
  const names = labels(t);
  const format = (ms: number) =>
    dateText(ms, l, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const weekdayText = dateText(atRome(date, 720), l, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const size = (ms: number) => (ms / hour) * px;
  const offset = (ms: number) => size(ms - plan.start);
  const height = offset(plan.end);
  const hours = Array.from(
    { length: Math.round(height / px) },
    (_, i) => plan.start + i * hour,
  );
  const width = columns.length === 1 ? 150 : 165;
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
    if (d >= min && d <= max) change(d);
  };
  useEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop = 0;
      scroll.current.scrollLeft = 0;
    }
  }, [date, staff]);
  let next: Order | undefined;
  if (!count && !example) {
    const after = atRome(plusDay(date, 1), 0);
    const limit = atRome(plusDay(max, 1), 0);
    for (const o of orders) {
      if (
        o.start >= after &&
        o.start < limit &&
        (!next || o.start < next.start) &&
        (!selected || o.staff === selected.id) &&
        calendarVisit(shop, o, now)
      )
        next = o;
    }
  }
  const staffLabel = t("Tutto il team", "全部员工", "All staff");
  const calendarLabel = t(
    "Calendario giornaliero",
    "日预约日历",
    "Daily calendar",
  );
  return (
    <section className="dayView" aria-label={calendarLabel}>
      <div className="dayToolbar">
        <div className="dayNav">
          <button
            className="round"
            disabled={date <= min}
            aria-label={t("Giorno prima", "前一天", "Previous day")}
            onClick={() => go(plusDay(date, -1))}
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
            disabled={date >= max}
            aria-label={t("Giorno dopo", "后一天", "Next day")}
            onClick={() => go(plusDay(date, 1))}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <button
          className="outline"
          aria-pressed={today === date}
          onClick={() => change(today)}
        >
          {t("Oggi", "今天", "Today")}
        </button>
        <label className="staffPick">
          <UsersRound size={17} />
          <select
            aria-label={t("Professionista", "美甲师", "Professional")}
            value={selected?.id || ""}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">{staffLabel}</option>
            {plan.columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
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
      {!count && (
        <div className="emptyDay">
          {t(
            "Nessun appuntamento in calendario.",
            "当天没有排入日历的预约。",
            "No bookings scheduled for this date.",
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
        <div className="dayGrid" style={layout}>
          <div className="dayCorner">{t("Roma", "罗马", "Rome")}</div>
          {columns.map((c) => (
            <div key={c.id} className="dayHead">
              <b>
                {c.name} <i>{c.events.length}</i>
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
                {format(h)}
              </span>
            ))}
          </div>
          {columns.map((c) => (
            <div className="dayColumn" key={c.id} style={{ height }}>
              {c.shift && (
                <div
                  className="shiftWindow"
                  style={{
                    top: offset(c.shift.start),
                    height: size(c.shift.end - c.shift.start),
                  }}
                />
              )}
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
                      "calEvent calTone " + key + (minutes < 34 ? " brief" : "")
                    }
                    style={{
                      top: offset(o.start) + 1,
                      height: size(displayEnd - o.start) - 2,
                      left: "calc(" + (100 * lane) / c.lanes + "% + 3px)",
                      width: "calc(" + 100 / c.lanes + "% - 6px)",
                    }}
                    onClick={() => select(o)}
                  >
                    <b>{time}</b>
                    <span>{services}</span>
                    {minutes >= 47 && (
                      <small>{o.receipt.name || names[key]}</small>
                    )}
                  </button>
                );
              })}
              {now >= plan.start && now < plan.end && (
                <div
                  className="nowLine"
                  aria-hidden="true"
                  style={{ top: offset(now) }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// Keeps the public example separate from the authenticated merchant's data and actions.
export function CalendarExample({ l, t }: { l: Lang; t: T }) {
  const today = ymd(Date.now());
  const [date, change] = useState(() =>
    weekday(today) === 0 ? plusDay(today, 1) : today,
  );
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
  const orders: Order[] =
    weekday(date) === 0
      ? []
      : examples.map(([index, m, n, state], i) => {
          const p = seed.team[index],
            service = seed.services[n],
            start = atRome(date, m);
          return {
            id: "example-" + i,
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
        });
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
          orders={orders}
          date={date}
          change={change}
          select={show}
          t={t}
          l={l}
          example
        />
      </section>
      {detail && (
        <Modal title={detail.receipt.person} close={() => show(undefined)}>
          <b>{serviceLabel(detail.receipt.items[0], l)}</b>
          <span>
            {dateText(detail.start, l)} · {(detail.end - detail.start) / MIN}{" "}
            min
          </span>
          <span>{status(detail, t)}</span>
        </Modal>
      )}
    </main>
  );
}
