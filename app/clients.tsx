"use client";
import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  ContactRound,
} from "lucide-react";
import {
  type Order,
  type Shop,
  type Lang,
  type T,
  clientProfiles,
  clientMatches,
  firstScheduledDay,
  dateText,
  money,
  priceLabel,
  serviceLabel,
  manualSlots,
  calendarVisit,
  capable,
  plusDay,
  ymd,
  atRome,
  MIN,
  depositFor,
  lengthFor,
} from "./model";
import { api, errorText, Loading } from "./ui";
import { seed } from "./seed";
import { status } from "./history";
import {
  ManualBooking,
  sourceText,
  type ManualInput,
  type Opening,
} from "./manual-booking";

type Props = { t: T; l: Lang };
type Save = (data: ManualInput) => Promise<void>;
export function Clients({
  shop,
  t,
  l,
  save,
}: Props & { shop: Shop; save: Save }) {
  const [orders, setOrders] = useState<Order[]>(),
    [error, fail] = useState<Error>(),
    [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const rows: Order[] = [];
      let cursor: { id: string; created: number } | undefined;
      while (active) {
        const page = await api("clientHistory", { cursor });
        if (!active) return;
        rows.push(...page.orders);
        if (!page.more) break;
        const last = page.orders[page.orders.length - 1];
        cursor = { id: last.id, created: last.created };
      }
      if (active) setOrders(rows);
    }
    load().catch((e) => {
      if (active) fail(e);
    });
    return () => {
      active = false;
    };
  }, [version, shop.id, shop.live]);
  const refresh = () => {
    setOrders(undefined);
    fail(undefined);
    reload((n) => n + 1);
  };
  return (
    <>
      <div className="between">
        <small>
          {shop.live
            ? t(
                "Solo le prenotazioni del tuo salone.",
                "仅包含本店预约。",
                "Bookings at your salon only.",
              )
            : t(
                "Prova · numeri fittizi. Non inserire dati personali.",
                "试约使用虚拟号码，请勿填写真实个人资料。",
                "Trial · fictional numbers. Do not enter personal data.",
              )}
        </small>
        <button
          className="round"
          disabled={!orders && !error}
          onClick={refresh}
          aria-label={t("Aggiorna", "刷新", "Refresh")}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {error ? (
        <p role="alert">{errorText(error, t)}</p>
      ) : !orders ? (
        <Loading />
      ) : (
        <Directory shop={shop} orders={orders} t={t} l={l} save={save} />
      )}
    </>
  );
}

function Directory({
  shop,
  t,
  l,
  orders,
  save,
  example = false,
}: Props & { shop: Shop; orders: Order[]; save: Save; example?: boolean }) {
  const [term, search] = useState(""),
    [key, select] = useState(""),
    [paidOnly, filter] = useState(false);
  const [form, setForm] = useState<{
    repeat: Order;
    opening: Opening;
    now: number;
  }>();
  const clients = useMemo(() => clientProfiles(orders, shop), [orders, shop]);
  const results = clients.filter((p) => clientMatches(p, term));
  const current = results.find((p) => p.key === key) ?? results[0];
  const canBook = shop.services.length > 0 && shop.team.length > 0;
  function book(repeat: Order) {
    const now = Date.now();
    const items = shop.services.filter((i) =>
      repeat.receipt.items.some((old) => old.id === i.id),
    );
    const qualified = shop.team.filter((p) => capable(p, items));
    const staff = (
      qualified.find((p) => p.id === repeat.staff) ??
      qualified[0] ??
      shop.team[0]
    ).id;
    const busy = orders.filter(
      (o) => calendarVisit(shop, o, now) && o.staff === staff,
    );
    const date =
      items.length && qualified.length
        ? firstScheduledDay(
            ymd(now),
            60,
            (d) => manualSlots(shop, items, d, staff, busy, now).length > 0,
          )
        : ymd(now);
    setForm({ repeat, now, opening: { staff, date, start: 0 } });
  }
  const again = t("Prenota di nuovo", "再次预约", "Book again");
  const label = t("Nome o telefono", "姓名或手机号", "Name or phone");
  const count = t("Clienti", "顾客", "Clients");
  if (!clients.length)
    return (
      <div className="clientEmpty stack">
        <ContactRound size={32} />
        <b>{t("Nessuna prenotazione", "还没有顾客预约", "No bookings yet")}</b>
        <small>
          {t(
            "Le schede si creano con le prenotazioni.",
            "有了预约后，这里会自动生成顾客档案。",
            "Profiles appear when customers book.",
          )}
        </small>
        <a className="link" href="?merchant=1&preview=clients">
          {t("Vedi un esempio", "查看顾客档案示例", "See sample clients")}
        </a>
      </div>
    );
  return (
    <div className={"clientGrid" + (key ? " clientOpen" : "")}>
      <div className="clientIndex">
        <div className="clientSearch">
          <Search size={17} />
          <input
            aria-label={label}
            type="search"
            autoComplete="off"
            placeholder={label}
            value={term}
            onChange={(e) => {
              search(e.target.value);
              select("");
              filter(false);
            }}
          />
        </div>
        <div className="between">
          <b>{count}</b>
          <small aria-live="polite">
            {results.length} / {clients.length}
          </small>
        </div>
        <div className="clientList">
          {results.map((p) => (
            <button
              key={p.key}
              aria-pressed={p.key === current?.key}
              className="clientRow"
              onClick={() => {
                select(p.key);
                filter(false);
              }}
            >
              <span className="clientInitial" aria-hidden="true">
                {Array.from(p.name)[0]?.toUpperCase()}
              </span>
              <span>
                <strong>{p.name}</strong>
                <small>{p.phone || "—"}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {!results.length && (
            <p role="status">
              {t(
                "Nessun cliente trovato.",
                "没找到匹配的顾客。",
                "No matching clients.",
              )}
            </p>
          )}
        </div>
      </div>
      {current && (
        <div className="clientDetail stack">
          <button className="link clientBack" onClick={() => select("")}>
            <ChevronLeft size={17} />
            {count}
          </button>
          <div className="between wrap">
            <div>
              <h2>{current.name}</h2>
              <small>
                {current.phone ||
                  t(
                    "Telefono non registrato",
                    "未留电话",
                    "Phone not recorded",
                  )}
              </small>
            </div>
            <button
              className="primary"
              disabled={!canBook}
              onClick={() => book(current.repeat)}
            >
              <CalendarPlus size={17} />
              {again}
            </button>
          </div>
          {!canBook && (
            <small>
              {t(
                "Aggiungi personale e servizi per prenotare.",
                "请先设置员工和服务项目。",
                "Add staff and services to book.",
              )}
            </small>
          )}
          <div className="clientMetrics">
            <div>
              <small>{t("Visite", "已到店", "Visits")}</small>
              <b>{current.visits}</b>
            </div>
            <div>
              <small>{t("Spesa totale", "累计消费", "Total spend")}</small>
              <b>{money(current.spend, l)}</b>
            </div>
            <div>
              <small>{t("Più scelta", "常选美甲师", "Top professional")}</small>
              <b>{current.person || "—"}</b>
            </div>
          </div>
          <div className="stack gap">
            <b>{t("Servizi preferiti", "服务偏好", "Favourite services")}</b>
            <div className="flex wrap">
              {current.services.slice(0, 3).map(({ item, count }) => (
                <span className="clientTag" key={item.id}>
                  {serviceLabel(item, l)} · {count}×
                </span>
              ))}
            </div>
            <small>
              {t(
                "Solo visite completate. La caparra è già inclusa nel totale.",
                "消费与偏好只统计已完成的服务，金额已包含抵扣的定金。",
                "Only completed visits count. Totals already include deposits.",
              )}
            </small>
          </div>
          <div className="viewSwitch clientSwitch">
            <button aria-pressed={!paidOnly} onClick={() => filter(false)}>
              {t("Prenotazioni", "历史预约", "Bookings")} ·{" "}
              {current.history.length}
            </button>
            <button aria-pressed={paidOnly} onClick={() => filter(true)}>
              {t("Spese", "消费记录", "Spending")} · {current.visits}
            </button>
          </div>
          {paidOnly && !current.visits && (
            <small>
              {t(
                "Nessuna visita completata.",
                "暂无已完成的服务。",
                "No completed visits yet.",
              )}
            </small>
          )}
          <div>
            {current.history
              .filter((o) => !paidOnly || o.status === "completed")
              .map((o) => {
                const r = o.receipt,
                  done = o.status === "completed";
                return (
                  <div key={o.id} className="clientOrder stack gap">
                    <div className="between wrap">
                      <b>{dateText(o.start, l)}</b>
                      <small>{status(o, t)}</small>
                    </div>
                    <div>
                      {r.items.map((i) => serviceLabel(i, l)).join(" + ")}
                    </div>
                    <small>
                      {r.person} ·{" "}
                      {r.source
                        ? sourceText(r.source, t)
                        : t("Online", "在线预约", "Online")}
                    </small>
                    <div className="between wrap">
                      <div>
                        <b>
                          {done
                            ? money(r.finalTotal ?? r.total, l)
                            : priceLabel(
                                r.total,
                                r.items.some((i) => !!i.quote),
                                l,
                              )}
                        </b>
                        {done && r.deposit > 0 && (
                          <small>
                            {" "}
                            · {t("Caparra", "含定金", "Incl. deposit")}{" "}
                            {money(r.deposit, l)}
                          </small>
                        )}
                        {!done && (
                          <small>
                            {" "}
                            · {t("Preventivo", "预约报价", "Estimate")}
                          </small>
                        )}
                      </div>
                      <button
                        className="link"
                        disabled={!canBook}
                        onClick={() => book(o)}
                      >
                        {again}
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
      {form && (
        <ManualBooking
          {...form}
          shop={shop}
          orders={orders}
          t={t}
          l={l}
          example={example}
          close={() => setForm(undefined)}
          save={async (data) => {
            await save(data);
            filter(false);
            setForm(undefined);
          }}
        />
      )}
    </div>
  );
}

// The public walkthrough is deliberately disconnected from merchant data and APIs.
function samples() {
  const today = ymd(Date.now());
  const orders: Order[] = [];
  const add = (
    name: string,
    day: number,
    index: number,
    employee: number,
    state: string,
  ) => {
    const p = seed.team[employee],
      item = seed.services[index],
      start = atRome(plusDay(today, day), 660);
    orders.push({
      id: "sample-" + orders.length,
      mode: "demo",
      shop: seed.id,
      staff: p.id,
      start,
      end: start + lengthFor(p, [item]) * MIN,
      status: state,
      expires: 0,
      created: start,
      changed: start,
      reason: null,
      receipt: {
        clientRef: name,
        person: p.name,
        name,
        phone: "",
        email: "",
        lang: "it",
        salon: seed.name,
        address: seed.address,
        notes: "",
        early: false,
        items: [item],
        deposit: depositFor(item.price),
        total: item.price,
      },
    });
  };
  add("Sofia R.", -3, 2, 1, "completed");
  add("Sofia R.", -28, 2, 1, "completed");
  add("Sofia R.", -39, 0, 0, "cancelled");
  add("Sofia R.", -55, 1, 1, "completed");
  add("Elena B.", -5, 0, 2, "completed");
  add("Elena B.", -33, 1, 2, "completed");
  add("Mei L.", -6, 1, 0, "completed");
  add("Giada F.", -8, 2, 1, "completed");
  return orders;
}
export function ClientExample({ l, t }: Props) {
  const [orders, setOrders] = useState(samples),
    [message, notify] = useState("");
  const save: Save = async (data) => {
    const previous = orders.find((o) => o.id === data.repeatOf)!;
    const p = seed.team.find((p) => p.id === data.staff)!;
    const items = seed.services.filter((i) => data.items.includes(i.id));
    const now = Date.now();
    const order: Order = {
      ...previous,
      id: "sample-" + orders.length,
      created: now,
      changed: now,
      start: data.start,
      end: data.start + lengthFor(p, items) * MIN,
      staff: p.id,
      status: "confirmed",
      receipt: {
        ...previous.receipt,
        items,
        source: data.source,
        person: p.name,
        deposit: 0,
        total: items.reduce((sum, i) => sum + i.price, 0),
      },
    };
    setOrders([order, ...orders]);
    notify(data.name + " · " + dateText(data.start, l) + " · " + p.name);
  };
  return (
    <main className="merchant container stack">
      <div className="between wrap">
        <h2>{t("Clienti", "顾客档案", "Clients")}</h2>
        <a className="outline" href="?merchant=1">
          {t("Area business", "进入商家后台", "Business login")}
          <ChevronRight size={16} />
        </a>
      </div>
      <div className="notice">
        {t(
          "Esempio con nomi e numeri fittizi. Le modifiche si cancellano ricaricando la pagina.",
          "以下姓名和号码均为虚构示例。可体验搜索和再次预约，刷新后清空改动。",
          "Sample names and numbers. Try a search or book again. Reload to clear changes.",
        )}
      </div>
      {message && (
        <div role="status" className="notice">
          {t("Aggiunto all’esempio", "已添加示例预约", "Sample booking added")}{" "}
          · {message}
        </div>
      )}
      <div className="dashboard">
        <Directory
          shop={seed}
          t={t}
          l={l}
          orders={orders}
          save={save}
          example
        />
      </div>
    </main>
  );
}
