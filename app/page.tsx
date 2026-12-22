"use client";
import React, { useEffect, useState, useRef } from "react";
import {
  Clock3,
  RefreshCw,
  MapPin,
  CalendarDays,
  Search,
  Check,
  Plus,
  ChevronLeft,
  ChevronRight,
  UserRound,
  Share2,
  Heart,
  X,
} from "lucide-react";
import {
  type Shop,
  type Service,
  type Busy,
  DAY,
  ymd,
  dateText,
  plusDay,
  firstScheduledDay,
  bookableWeek,
  MIN,
  priceLabel,
  atRome,
  cats,
  depositFor,
  money,
  slotsFor,
  capable,
  lengthFor,
  duration,
  serviceLabel,
  policyVersion,
  shopPath,
} from "./model";
import {
  api,
  Bill,
  Deadline,
  Flower,
  Modal,
  Loading,
  Policy,
  Info,
  Price,
  demo,
  errorText,
  useLanguage,
  onMounted,
} from "./ui";
import { ClientExample } from "./clients";
import { seed } from "./seed";
import { History, remember } from "./history";
import { Customer } from "./customer";
import { CalendarExample } from "./day-calendar";
import { MerchantLogin } from "./merchant-login";
import { Merchant } from "./merchant";
type Step = 0 | 1 | 2;
export default function Page() {
  const { lang: l, t, picker } = useLanguage();
  const [mail, setMail] = useState(false),
    [proof, setProof] = useState("");
  const [account, setAccount] = useState(""),
    [returnPanel, returnTo] = useState("");
  const [foreign, otherShop] = useState(false);
  const [s, setShop] = useState<Shop>(seed),
    [loaded, setLoaded] = useState(false),
    [error, err] = useState(""),
    [now, setNow] = useState(0);
  const [panel, show] = useState(""),
    [business, admin] = useState(false),
    [merchantToken, setMerchantToken] = useState(""),
    [example, preview] = useState(""),
    [order, openOrder] = useState(""),
    [message, notify] = useState("");
  const [step, go] = useState<Step>(0),
    [cat, category] = useState(0),
    [q, query] = useState(""),
    [finding, search] = useState(false),
    [selected, select] = useState<string[]>([]);
  const [who, prefer] = useState(""),
    [requestedDay, day] = useState(""),
    [period, periodSelect] = useState(0),
    [refresh, refetch] = useState(0),
    [week, from] = useState(0),
    [busy, taken] = useState<Busy[] | null>(null),
    [start, pick] = useState(0),
    [saving, save] = useState(false);
  const [contact, edit] = useState({
    name: "",
    phone: "",
    email: "",
    notes: "",
  });
  const [fav, heart] = useState(false),
    [check, agree] = useState(false),
    [early, consent] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const id = s.id,
    items = s.services.filter((x) => selected.includes(x.id)),
    total = items.reduce((a, b) => a + b.price, 0),
    deposit = depositFor(total);
  const today = now ? ymd(now) : "",
    labels = cats(t),
    choices = s.team.filter((p) => capable(p, items)),
    first = today ? plusDay(today, week) : "",
    days =
      busy && first && step
        ? bookableWeek(s, items, first, who, busy, now)
        : [],
    active =
      days.find((d) => d.date === requestedDay && d.slots.length) ||
      days.find((d) => d.slots.length),
    date = active?.date || first,
    slots = active?.slots || [],
    slot = slots.find((x) => x.ms === start);
  const periods = [
    t("Mattina", "上午", "Morning"),
    t("Pomeriggio", "下午", "Afternoon"),
    t("Sera", "傍晚", "Evening"),
  ]
    .map((label, i) => ({
      label,
      index: i,
      slots: slots.filter(
        (x) => (x.label < "12:00" ? 0 : x.label < "17:00" ? 1 : 2) === i,
      ),
    }))
    .filter((p) => p.slots.length);
  const showing = periods.find((p) => p.index === period) || periods[0];
  const durationText = (
    items: Service[],
    person = slot?.person || s.team.find((p) => p.id === who),
  ) => {
    const lengths = s.team
      .filter((p) => capable(p, items))
      .map((p) => lengthFor(p, items));
    if (person || !lengths.length)
      return duration(
        person ? lengthFor(person, items) : items[0]?.mins || 0,
        t,
      );
    const a = Math.min(...lengths),
      b = Math.max(...lengths);
    return a === b ? duration(a, t) : a + "–" + b + t(" min", " 分钟", " min");
  };
  const close = () => {
    show("");
    err("");
    agree(false);
    consent(false);
  };
  function jump(next: Step) {
    err("");
    agree(false);
    consent(false);
    if (next === 1) taken(null);
    go(next);

    requestAnimationFrame(() =>
      section.current?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  }
  const book = t("Prenota", "在线预约", "Book now"),
    my = t("Le mie prenotazioni", "我的预约", "My bookings"),
    about = t("Il salone", "店铺信息", "The salon"),
    area = t("Area business", "商家中心", "Business"),
    summary = t("La tua prenotazione", "预约详情", "Your booking");
  const toggleItem = (x: Service) => {
    if (selected.length === 1 && selected[0] === x.id && panel === "bag")
      close();
    select(
      selected.includes(x.id)
        ? selected.filter((v) => v !== x.id)
        : [...selected, x.id],
    );
    pick(0);
    prefer("");
  };
  function chooseDay(d: string) {
    day(d);
    pick(0);
    periodSelect(0);
  }
  const openLocation = React.useEffectEvent(() => {
    const params = new URLSearchParams(location.search),
      slug = params.get("s") || "qing-nail";
    if (params.has("merchant")) {
      if (location.hash.startsWith("#merchant-reset=")) {
        const proof = location.hash.slice("#merchant-reset=".length);
        history.replaceState(history.state, "", "/?merchant=1");
        setMerchantToken(/^[a-f0-9]{64}$/.test(proof) ? proof : "invalid");
      } else preview(params.get("preview") || "");
      admin(true);
      return;
    }
    const token = location.hash.match(/^#account=([a-f0-9]{64})$/)?.[1];
    if (token) {
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
      setProof(token);
      show("customer");
    }
    api("customerSession")
      .then(({ customer, mail }) => {
        setMail(!!mail);
        if (customer && !token) {
          setAccount(customer.email);
          edit((prev) => ({ ...prev, email: customer.email }));
        }
      })
      .catch(() => {});
    if (params.has("order")) {
      show("history");
      openOrder(params.get("order") || "");
    }
    if (params.has("history")) show("history");
    otherShop(slug !== "qing-nail");
    heart(localStorage.getItem("heart-" + slug) === "yes");
    api("shop", { shop: slug })
      .then(({ shop, now }) => {
        setShop(shop);
        category(shop.services[0]?.cat ?? 0);
        document.title = shop.name + " · Prenotazioni";
        setNow(now);
        setLoaded(true);
      })
      .catch((e) => {
        err(e.message);
        if (slug !== "qing-nail") show("missing");
      });
  });
  useEffect(() => {
    return onMounted(() => openLocation());
  }, []);
  useEffect(() => {
    if (step !== 1 || !first) return;
    let valid = true;
    api("slots", { shop: id, date: first, span: Math.min(7, 61 - week) })
      .then((r) => {
        if (valid) {
          if (r.rev !== s.revision) {
            err("conflict");
            return;
          }
          taken(r.busy);
          setNow(r.now);
        }
      })
      .catch((e) => {
        if (valid) err(e.message);
      });
    return () => {
      valid = false;
    };
  }, [first, week, step, id, s.revision, refresh]);
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => notify(""), 2700);
      return () => clearTimeout(timer);
    }
  }, [message]);
  const scheduled = (d: string, person = who) =>
    slotsFor(s, items, d, person, [], now).length > 0;
  function startTimes() {
    taken(null);
    if (!requestedDay || requestedDay < today || !scheduled(requestedDay)) {
      const d = firstScheduledDay(today, 60, scheduled);
      chooseDay(d);
      from(
        Math.floor(Math.round((Date.parse(d) - Date.parse(today)) / DAY) / 7) *
          7,
      );
    }
    jump(1);
  }
  async function confirm() {
    if (!slot || saving || !check || (start - now < 14 * DAY && !early)) return;
    save(true);
    err("");
    try {
      const result = await api("book", {
        shop: id,
        revision: s.revision,
        items: selected,
        date,
        start,
        staff: slot.person.id,
        deposit,
        checkout: !!s.autoApprove,
        accountEmail: account || null,
        accept: check,
        early,
        policy: policyVersion,
        lang: l,
        ...(s.live ? contact : {}),
      });
      if (result.code) remember(result.order.id, result.code);
      if (result.url) {
        location.assign(result.url);
        return;
      }
      if (result.checkoutFailed)
        notify(
          t(
            "Riprova il pagamento dalla prenotazione.",
            "支付页面暂时无法打开，请在预约详情重试。",
            "Retry payment from your booking.",
          ),
        );
      openOrder(result.order.id);
      show("history");
      go(0);
      select([]);
      prefer("");
      from(0);
      taken(null);
      query("");
      search(false);
      day("");
      pick(0);
      agree(false);
      consent(false);
      edit({ name: "", phone: "", email: account, notes: "" });
    } catch (e) {
      if ((e as Error).message === "conflict") {
        pick(0);
        taken(null);
        jump(1);
        notify(
          t(
            "Orario non più disponibile. Scegline un altro.",
            "该时间已不可约，请重新选择。",
            "That time is unavailable. Choose another slot.",
          ),
        );
      } else err((e as Error).message);
    } finally {
      save(false);
    }
  }
  async function share() {
    const url = location.origin + shopPath(s.id);
    try {
      if (navigator.share) {
        await navigator.share({ title: s.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      notify(t("Link copiato", "链接已复制", "Link copied"));
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        window.prompt(t("Copia il link", "复制链接", "Copy link"), url);
    }
  }
  function showCustomer(back = "") {
    returnTo(back);
    show("customer");
  }
  const accountLabel = account
    ? t("Profilo", "我的账号", "Account")
    : t("Accedi", "登录", "Sign in");
  const header = (
    <header className={business ? "" : "simpleHeader"}>
      <div className="container nav">
        <a href={shopPath(id)} className="logo">
          <Flower />
          <span>{s.name}</span>
        </a>
        <div className="flex actions">
          {business ? (
            <a className="outline" href={shopPath(id)}>
              {book}
            </a>
          ) : (
            <>
              <button
                className="flex"
                title={my}
                aria-label={my}
                onClick={() => {
                  openOrder("");
                  show("history");
                }}
              >
                <CalendarDays size={19} />
                <span>{my}</span>
              </button>
              <button
                className="flex"
                aria-label={accountLabel}
                onClick={() => showCustomer()}
              >
                <UserRound size={19} />
                <span>{accountLabel}</span>
              </button>
            </>
          )}
          {picker}
        </div>
      </div>
    </header>
  );
  if (foreign && !loaded && !error) return <Loading />;
  if (business)
    return (
      <>
        {header}
        {merchantToken ? (
          <main className="container">
            <MerchantLogin
              l={l}
              t={t}
              token={merchantToken}
              complete={async () => {
                location.replace("/?merchant=1");
              }}
            />
          </main>
        ) : example === "clients" ? (
          <ClientExample l={l} t={t} />
        ) : example === "calendar" ? (
          <CalendarExample l={l} t={t} />
        ) : (
          <Merchant l={l} t={t} />
        )}
      </>
    );
  const filtered = s.services.filter((x) =>
    q.trim()
      ? [x.it, x.en, x.zh, labels[x.cat]]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase())
      : x.cat === cat,
  );
  const title = [
    t("Scegli i servizi", "选择服务", "Choose services"),
    t("Scegli data e ora", "选择日期和时间", "Choose date & time"),
    s.autoApprove
      ? t("Prenota e paga", "预约并付定金", "Book and pay")
      : t("Conferma la richiesta", "确认预约申请", "Review your request"),
  ];
  const all = t(
    "Prima disponibilità",
    "优先安排有空的美甲师",
    "First available",
  );
  const nextButton = (
    <button
      className="primary"
      type="button"
      disabled={
        !loaded || !items.length || (step === 1 && !slot) || !choices.length
      }
      onClick={step === 0 ? startTimes : () => jump(2)}
    >
      {step === 0
        ? t("Scegli orario", "选择时间", "Choose time")
        : t("Continua", "继续", "Continue")}{" "}
      <ChevronRight size={17} />
    </button>
  );
  const mini = (
    <>
      {items.map((x) => (
        <div key={x.id} className="between mini">
          <span>{serviceLabel(x, l)}</span>
          <b>{priceLabel(x.price, !!x.quote, l)}</b>
          {!step && (
            <button
              className="bare muted"
              onClick={() => toggleItem(x)}
              aria-label={t("Rimuovi", "移除", "Remove")}
            >
              <X size={17} />
            </button>
          )}
        </div>
      ))}
      {!!items.length && (
        <div className="small flex">
          <Clock3 size={16} />
          {durationText(items)}
        </div>
      )}
      {slot && step > 0 && (
        <div className="stack gap">
          <b className="flex">
            <UserRound size={17} />
            {slot.person.name}
          </b>
          <span className="flex">
            <CalendarDays size={17} />
            {dateText(start, l)}
          </span>
        </div>
      )}
      <Bill items={items} total={total} l={l} t={t} />
    </>
  );
  const fail = error && (
    <div className="error" role="alert">
      {errorText(new Error(error), t)}{" "}
      <button className="link" onClick={() => location.reload()}>
        {t("Ricarica", "刷新", "Refresh")}
      </button>
    </div>
  );
  const btnFav = t("Preferiti", "收藏", "Favourite");
  function setWeek(n: number) {
    err("");
    from(n);
    taken(null);
    chooseDay("");
  }
  function refreshSlots() {
    err("");
    taken(null);
    pick(0);
    day(date);
    refetch((x) => x + 1);
  }
  const shortDate = (d: string) =>
    dateText(atRome(d, 720), l, { day: "numeric", month: "short" });
  return (
    <>
      {header}
      <main className="container simple">
        <div className={"flow step" + step} ref={section}>
          <div className="intro">
            {step > 0 && (
              <button
                className="flex bare"
                disabled={saving}
                onClick={() => jump(step === 2 ? 1 : 0)}
              >
                <ChevronLeft size={16} />
                {t("Indietro", "返回", "Back")}
              </button>
            )}
            <div className="progress">
              {[
                t("Servizi", "服务", "Services"),
                t("Orario", "时间", "Time"),
                t("Conferma", "确认", "Confirm"),
              ].map((v, i) => (
                <span
                  key={i}
                  aria-current={i === step ? "step" : undefined}
                  className={i <= step ? "reached" : ""}
                >
                  {v}
                </span>
              ))}
            </div>
            <h1>{title[step]}</h1>
            {step === 0 && (
              <button
                className="flex bare address"
                onClick={() => show("about")}
              >
                <MapPin size={16} />
                {s.address || about}
                <ChevronRight size={14} />
              </button>
            )}
          </div>
          <section className="services">
            {step === 0 && (
              <>
                <div className="categoryRow">
                  <div className="tabs">
                    {labels.map(
                      (v, i) =>
                        s.services.some((x) => x.cat === i) && (
                          <button
                            key={i}
                            aria-pressed={i === cat && !q}
                            className={"chip " + (i === cat && !q ? "on" : "")}
                            onClick={() => {
                              category(i);
                              query("");
                            }}
                          >
                            {v}
                          </button>
                        ),
                    )}
                  </div>

                  <button
                    className="round find"
                    type="button"
                    aria-label={t("Cerca", "搜索", "Search")}
                    onClick={() => {
                      search(!finding);
                      query("");
                    }}
                  >
                    {finding ? <X /> : <Search />}
                  </button>
                </div>
                {finding && (
                  <input
                    autoFocus
                    type="search"
                    value={q}
                    placeholder={t(
                      "Cerca un servizio",
                      "搜索服务",
                      "Find a service",
                    )}
                    onChange={(e) => query(e.target.value)}
                  />
                )}
                {filtered.map((x) => {
                  const on = selected.includes(x.id);
                  return (
                    <button
                      key={x.id}
                      className={"service " + (on ? "chosen" : "")}
                      aria-pressed={on}
                      onClick={() => toggleItem(x)}
                    >
                      <img
                        src={"/service" + x.img + ".webp"}
                        loading="lazy"
                        alt=""
                      />
                      <span className="detail">
                        <strong>{serviceLabel(x, l)}</strong>
                        <span className="flex muted">{durationText([x])}</span>
                      </span>
                      <span className="price">
                        <Price s={x} l={l} />
                        {x.quote && (
                          <small>
                            {t("In salone", "到店面议", "In person")}
                          </small>
                        )}
                      </span>
                      <span className="round plus">
                        {on ? <Check /> : <Plus />}
                      </span>
                    </button>
                  );
                })}
                {filtered.some((x) => x.quote) && (
                  <p className="priceNote">
                    {t(
                      "Per i prezzi variabili prenoti al minimo indicato. Concordi il prezzo finale di persona in salone prima del servizio.",
                      "起价和区间价项目可按最低价直接预约。请到店与商家当面确认价格后再接受服务。",
                      "For variable prices, book at the minimum shown. Agree on the final price in person at the salon before the service starts.",
                    )}
                  </p>
                )}
                {!filtered.length && (
                  <p className="muted">
                    {t(
                      "Nessun servizio disponibile.",
                      "暂无可选服务。",
                      "No services found.",
                    )}
                  </p>
                )}
                {filtered.some((x) => ["s0", "s4"].includes(x.id)) &&
                  id === "qing-nail" && (
                    <p className="small">
                      {t(
                        "Decorazioni da €1. Smalto dopo rimozione e manicure +€2. Gli extra si concordano in salone.",
                        "装饰 €1 起，卸甲油胶加手部护理后涂普通甲油另加 €2。额外服务到店当面确认。",
                        "Nail art from €1. Polish after gel polish removal with manicure +€2. Agree on extras in person.",
                      )}
                    </p>
                  )}
              </>
            )}
            {step === 1 && (
              <div className="stack space">
                <label className="preferred">
                  {t("Professionista", "美甲师", "Professional")}
                  <select
                    value={who}
                    onChange={(e) => {
                      const id = e.target.value;
                      prefer(id);
                      pick(0);
                      periodSelect(0);
                      day(date);
                    }}
                  >
                    <option value="">{all}</option>
                    {choices.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {duration(lengthFor(p, items), t)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="between">
                  <h3>
                    {shortDate(first)} –{" "}
                    {shortDate(plusDay(first, Math.min(6, 60 - week)))}
                  </h3>
                  <div className="flex">
                    {week !== 0 && (
                      <button className="link" onClick={() => setWeek(0)}>
                        {t("Oggi", "今天", "Today")}
                      </button>
                    )}
                    {[week - 7, week + 7].map((n) => (
                      <button
                        key={n}
                        className="round"
                        disabled={n < 0 || n > 60}
                        aria-label={
                          n < week
                            ? t(
                                "Settimana precedente",
                                "上一周",
                                "Previous week",
                              )
                            : t("Settimana successiva", "下一周", "Next week")
                        }
                        onClick={() => setWeek(n)}
                      >
                        {n < week ? <ChevronLeft /> : <ChevronRight />}
                      </button>
                    ))}
                  </div>
                </div>
                {busy === null ? (
                  !error && <Loading />
                ) : (
                  <>
                    <div className="week weekSlots">
                      {days.map((d) => {
                        const count = d.slots.length;
                        return (
                          <button
                            key={d.date}
                            disabled={!count}
                            aria-pressed={active?.date === d.date}
                            aria-label={
                              shortDate(d.date) +
                              " · " +
                              count +
                              " " +
                              t("orari", "个空档", "times")
                            }
                            className={active?.date === d.date ? "on" : ""}
                            onClick={() => {
                              if (date !== d.date) chooseDay(d.date);
                            }}
                          >
                            <small>
                              {dateText(atRome(d.date, 720), l, {
                                weekday: "short",
                              })}
                            </small>
                            <b>{Number(d.date.slice(8))}</b>
                            <span>{count || "—"}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="between slotHeading">
                      <h3>
                        {slots.length}{" "}
                        {t(
                          slots.length === 1 ? "orario libero" : "orari liberi",
                          "个可约时间",
                          slots.length === 1
                            ? "time available"
                            : "times available",
                        )}{" "}
                        <small> · {t("Roma", "罗马时间", "Rome")}</small>
                      </h3>
                      <button
                        className="round"
                        aria-label={t(
                          "Aggiorna orari",
                          "刷新空档",
                          "Refresh times",
                        )}
                        onClick={refreshSlots}
                      >
                        <RefreshCw size={17} />
                      </button>
                    </div>
                    {showing ? (
                      <>
                        {periods.length > 1 && (
                          <div className="periods">
                            {periods.map((p) => (
                              <button
                                key={p.index}
                                aria-pressed={p === showing}
                                onClick={() => {
                                  if (p !== showing) {
                                    periodSelect(p.index);
                                    pick(0);
                                  }
                                }}
                              >
                                {p.label} <small>{p.slots.length}</small>
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="times">
                          {showing.slots.map((x) => (
                            <button
                              key={x.ms}
                              aria-pressed={start === x.ms}
                              className={start === x.ms ? "on" : ""}
                              onClick={() => {
                                pick(x.ms);
                                if (s.autoApprove) jump(2);
                              }}
                            >
                              {x.label}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="notice stack" role="status">
                        {t(
                          "Nessuna disponibilità in questi giorni.",
                          "这几天暂无空档。",
                          "No openings on these dates.",
                        )}
                        {who && (
                          <button
                            className="link"
                            onClick={() => {
                              prefer("");
                              chooseDay("");
                            }}
                          >
                            {all}
                          </button>
                        )}
                        {week + 7 <= 60 && (
                          <button
                            className="outline"
                            onClick={() => setWeek(week + 7)}
                          >
                            {t(
                              "Vedi la prossima settimana",
                              "查看下一周",
                              "See next week",
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            {step === 2 && (
              <form
                id="contacts"
                className="stack space"
                onSubmit={(e) => {
                  e.preventDefault();
                  confirm();
                }}
              >
                <div className="recap stack">
                  <div className="between">
                    <strong>{summary}</strong>
                    <button
                      className="link"
                      type="button"
                      onClick={() => jump(0)}
                      disabled={saving}
                    >
                      {t("Modifica servizi", "修改服务", "Edit services")}
                    </button>
                  </div>
                  {mini}
                  <Deadline start={start} l={l} t={t} />
                </div>
                {s.live && (
                  <small>
                    {s.name} · {s.address} · {s.legal} · {s.email} · {s.phone}
                  </small>
                )}
                {account ? (
                  <small>
                    {t("Account", "当前账号", "Account")} · {account}
                  </small>
                ) : (
                  <button
                    type="button"
                    className="link"
                    disabled={saving}
                    onClick={() => showCustomer()}
                  >
                    {t(
                      "Accedi o registrati per salvare la prenotazione",
                      "登录或注册，将预约保存到账号",
                      "Sign in or register to save your booking",
                    )}
                  </button>
                )}
                {s.live && (
                  <>
                    {(["name", "phone", "email"] as const).map((field, i) => (
                      <label key={field}>
                        {
                          [
                            t("Nome e cognome", "姓名", "Full name"),
                            t("Telefono", "电话", "Phone"),
                            "Email",
                          ][i]
                        }
                        <input
                          required
                          maxLength={100}
                          type={["text", "tel", "email"][i]}
                          value={contact[field]}
                          minLength={i === 1 ? 6 : 1}
                          onChange={(e) =>
                            edit({ ...contact, [field]: e.target.value })
                          }
                        />
                      </label>
                    ))}
                  </>
                )}
                {s.live && (
                  <label>
                    {t(
                      "Note (facoltative)",
                      "备注（可选）",
                      "Notes (optional)",
                    )}
                    <textarea
                      maxLength={500}
                      value={contact.notes}
                      onChange={(e) =>
                        edit({ ...contact, notes: e.target.value })
                      }
                    />
                    <small>
                      {t(
                        "Concorda gli extra in salone. Non inserire dati sanitari.",
                        "额外服务到店面议，请勿填写健康信息。",
                        "Agree on extras in person. Avoid health information.",
                      )}
                    </small>
                  </label>
                )}
                {s.live && (
                  <details>
                    <summary>Privacy · {s.legal}</summary>
                    <p>{s.privacy}</p>
                  </details>
                )}
                <div className="notice">
                  {!s.live && <small>{demo(t)}</small>}
                  {(s.live || !s.autoApprove) && (
                    <>
                      <b>
                        {s.autoApprove
                          ? t(
                              "Prenotazione immediata",
                              "支付后自动确认",
                              "Instant booking",
                            )
                          : t(
                              `Tempo massimo di risposta · ${s.approvalHours ?? 12} ore`,
                              `商家审批时限最长为 ${s.approvalHours ?? 12} 小时`,
                              `Maximum review time · ${s.approvalHours ?? 12} hours`,
                            )}
                      </b>
                      <p>
                        {s.autoApprove
                          ? t(
                              "Paga la caparra per confermare. Se interrompi il pagamento, riprendi da Le mie prenotazioni entro 2 ore e prima dell’appuntamento.",
                              "支付定金后即确认。若中途退出，可在 2 小时内且预约开始前从「我的预约」继续付款。",
                              "Pay the deposit to confirm. Resume an interrupted payment in My bookings within 2 hours and before your visit.",
                            )
                          : t(
                              "L’invio blocca l’orario senza addebiti. Dopo l’approvazione paga da «Le mie prenotazioni» entro 2 ore e prima dell’appuntamento. Alla scadenza l’orario si libera.",
                              "提交申请只保留时段，不扣款。通过后请在 2 小时内、预约开始前到「我的预约」支付定金，超时自动释放时段。",
                              "Submitting holds your slot at no charge. After approval, pay in My bookings within 2 hours and before your visit. Expired holds are released.",
                            )}
                      </p>
                    </>
                  )}
                </div>
                <details>
                  <summary>
                    {t(
                      "Condizioni di prenotazione",
                      "查看预约和取消条款",
                      "Booking terms",
                    )}
                  </summary>
                  <Policy t={t} />
                </details>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={check}
                    onChange={(e) => agree(e.target.checked)}
                  />
                  {t(
                    "Accetto le condizioni di prenotazione e cancellazione.",
                    "我同意预约和取消条款。",
                    "I agree to the booking and cancellation terms.",
                  )}
                </label>
                {start - now < 14 * DAY && (
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={early}
                      onChange={(e) => consent(e.target.checked)}
                    />
                    {t(
                      "Chiedo di iniziare entro 14 giorni e riconosco che perderò il diritto di recesso dopo la completa esecuzione.",
                      "我要求在 14 天内开始服务，并知悉服务全部履行后将失去撤回权。",
                      "I request an early start within 14 days and understand the right to withdraw ends after full performance.",
                    )}
                  </label>
                )}
                <button
                  className="primary"
                  disabled={
                    saving || !check || (start - now < 14 * DAY && !early)
                  }
                  type="submit"
                >
                  {saving
                    ? "…"
                    : s.autoApprove
                      ? (s.live
                          ? t("Prenota e paga", "预约并付定金", "Book and pay")
                          : t(
                              "Simula pagamento",
                              "模拟支付并预约",
                              "Simulate payment",
                            )) +
                        " · " +
                        money(deposit, l)
                      : t(
                          "Invia richiesta",
                          "提交预约申请",
                          "Submit booking request",
                        )}
                </button>
              </form>
            )}
            {!panel && fail}
            {!choices.length && items.length > 0 && (
              <p role="alert">
                {t(
                  "Nessuna persona può effettuare tutti questi servizi. Separa le prenotazioni.",
                  "没有员工可同时完成这些服务，请分开预约。",
                  "No single professional offers all these services. Book them separately.",
                )}
              </p>
            )}
          </section>
        </div>
        <footer>
          <span>
            © {new Date().getFullYear()} {s.name}
          </span>
          <button className="bare" onClick={() => show("about")}>
            {about}
          </button>
          <button className="bare" onClick={() => show("policy")}>
            {t("Condizioni di prenotazione", "预约条款", "Booking terms")}
          </button>
          <a href="?merchant=1">{area}</a>
        </footer>
      </main>
      {!!items.length && step !== 2 && !(step === 1 && s.autoApprove) && (
        <div className="orderBar">
          <button className="bare" onClick={() => show("bag")}>
            {items.length}{" "}
            {t(
              items.length === 1 ? "servizio" : "servizi",
              "项服务",
              items.length === 1 ? "service" : "services",
            )}{" "}
            ·{" "}
            {priceLabel(
              total,
              items.some((x) => !!x.quote),
              l,
            )}
            <small aria-live="polite">
              {step === 1 && slot
                ? shortDate(date) +
                  " · " +
                  slot.label +
                  "–" +
                  dateText(slot.ms + slot.mins * MIN, l, {
                    hour: "2-digit",
                    minute: "2-digit",
                    hourCycle: "h23",
                  })
                : durationText(items)}
            </small>
          </button>
          {nextButton}
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
      {panel === "missing" && (
        <Modal
          title={t("Salone non trovato", "未找到店铺", "Salon not found")}
          close={() => location.assign(shopPath("qing-nail"))}
        >
          <a href={shopPath("qing-nail")}>Qing Nail</a>
        </Modal>
      )}
      {panel === "about" && (
        <Modal title={about} close={close}>
          <div className=" flex">
            <button
              className="round"
              onClick={share}
              aria-label={t("Condividi", "分享", "Share")}
            >
              <Share2 size={19} />
            </button>
            <button
              className="round"
              aria-pressed={fav}
              aria-label={btnFav}
              onClick={() => {
                heart(!fav);
                localStorage.setItem("heart-" + id, fav ? "no" : "yes");
                notify(
                  fav
                    ? t("Rimosso dai preferiti", "已取消收藏", "Removed")
                    : t(
                        "Salvato su questo dispositivo",
                        "已保存至本设备",
                        "Saved on this device",
                      ),
                );
              }}
            >
              <Heart fill={fav ? "currentColor" : "none"} size={20} />
            </button>
          </div>
          <Info s={s} t={t} l={l} />
        </Modal>
      )}
      {panel === "policy" && (
        <Modal title={summary} close={close}>
          <Policy t={t} />
        </Modal>
      )}
      {panel === "bag" && (
        <Modal title={summary} close={close}>
          {mini}
          <button className="primary" onClick={close}>
            OK
          </button>
        </Modal>
      )}
      {panel === "customer" && (
        <Customer
          mail={mail}
          proof={proof}
          clear={() => setProof("")}
          email={account}
          t={t}
          close={() => {
            setProof("");
            show(returnPanel);
          }}
          orders={() => {
            openOrder("");
            show("history");
          }}
          changed={(email) => {
            setAccount(email);
            edit((p) =>
              email
                ? { ...p, email }
                : { name: "", phone: "", email: "", notes: "" },
            );
            if (!email) openOrder("");
            show(returnPanel);
            notify(
              email
                ? t("Accesso effettuato", "登录成功", "Signed in")
                : t("Disconnessione effettuata", "已退出登录", "Signed out"),
            );
          }}
        />
      )}
      {panel === "history" && (
        <History
          email={account}
          login={() => showCustomer("history")}
          t={t}
          l={l}
          initial={order}
          close={close}
          title={my}
        />
      )}
    </>
  );
}
