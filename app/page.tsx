"use client";
import React, { useEffect, useState, useRef } from "react";
import {
  Clock3,
  MapPin,
  CalendarDays,
  Search,
  Check,
  Plus,
  ChevronLeft,
  ChevronRight,
  UserRound,
  Store,
  Share2,
  Heart,
  ShieldCheck,
  X,
  Menu,
  CalendarCheck2,
} from "lucide-react";
import {
  type Shop,
  type Service,
  type Busy,
  DAY,
  ymd,
  dateText,
  lc,
  plusDay,
  firstScheduledDay,
  priceLabel,
  atRome,
  cats,
  depositFor,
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
  EmptyArt,
  Flower,
  Modal,
  Loading,
  Policy,
  Info,
  Price,
  hours,
  mapUrl,
  free,
  demo,
  errorText,
  useLanguage,
} from "./ui";
import { seed } from "./seed";
import { History, remember } from "./history";
import { Customer } from "./customer";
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
    [order, openOrder] = useState(""),
    [message, notify] = useState(""),
    [menu, toggle] = useState(false);
  const [step, go] = useState<Step>(0),
    [cat, category] = useState(0),
    [q, query] = useState(""),
    [finding, search] = useState(false),
    [selected, select] = useState<string[]>([]);
  const [who, prefer] = useState(""),
    [date, day] = useState(""),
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
    slots = busy && date ? slotsFor(s, items, date, who, busy, now) : [],
    slot = slots.find((x) => x.ms === start);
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
    go(next);
    toggle(false);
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
    taken(null);
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search),
      slug = params.get("s") || "qing-nail";
    if (params.has("merchant")) {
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
  }, []);
  useEffect(() => {
    if (step !== 1 || !date) return;
    let valid = true;
    err("");
    taken(null);
    api("slots", { shop: id, date })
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
  }, [date, step, id, s.revision]);
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => notify(""), 2700);
      return () => clearTimeout(timer);
    }
  }, [message]);
  const scheduled = (d: string, person = who) =>
    slotsFor(s, items, d, person, [], now).length > 0;
  function startTimes() {
    if (!date || !scheduled(date)) {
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
    if (!slot || saving) return;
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
        accountEmail: account || null,
        accept: check,
        early,
        policy: policyVersion,
        lang: l,
        ...(s.live ? contact : {}),
      });
      if (result.code) remember(result.order.id, result.code);
      openOrder(result.order.id);
      show("history");
      go(0);
      select([]);
      prefer("");
      day("");
      pick(0);
      agree(false);
      consent(false);
      edit({ name: "", phone: "", email: account, notes: "" });
    } catch (e) {
      err((e as Error).message);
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
    toggle(false);
    returnTo(back);
    show("customer");
  }
  const accountLabel = account
    ? t("Profilo", "我的账号", "Account")
    : t("Accedi", "登录", "Sign in");
  const header = (
    <header>
      <div className="container nav">
        <a href={shopPath(id)} className="logo">
          <Flower />
          {s.name}
        </a>
        {!business && (
          <nav className={menu ? "visible" : ""}>
            <button className="active" onClick={() => jump(0)}>
              {book}
            </button>
            <button
              onClick={() => {
                openOrder("");
                show("history");
                toggle(false);
              }}
            >
              {my}
            </button>
            <button
              onClick={() => {
                show("about");
                toggle(false);
              }}
            >
              {about}
            </button>
            <button className="mobileOnly" onClick={() => showCustomer()}>
              {account
                ? accountLabel
                : t(
                    "Accedi o registrati",
                    "登录 / 注册",
                    "Sign in or register",
                  )}
            </button>
            <a className="mobileOnly" href="/?merchant=1">
              {area}
            </a>
          </nav>
        )}
        <div className="flex actions">
          {picker}
          {!business && (
            <button
              className="link flex customerNav"
              aria-label={accountLabel}
              onClick={() => showCustomer()}
            >
              <UserRound size={20} />
              <span>{accountLabel}</span>
            </button>
          )}
          <a
            className="outline business"
            href={business ? shopPath(id) : "/?merchant=1"}
          >
            {business ? <CalendarDays size={18} /> : <Store size={18} />}
            {business ? book : area}
          </a>
          {!business && (
            <button
              className="bare mobileOnly"
              onClick={() => toggle(!menu)}
              aria-label="Menu"
            >
              {menu ? <X /> : <Menu />}
            </button>
          )}
        </div>
      </div>
    </header>
  );
  if (foreign && !loaded && !error) return <Loading />;
  if (business)
    return (
      <>
        {header}
        <Merchant l={l} t={t} />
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
    t("I tuoi dati", "联系信息", "Your details"),
  ];
  const guestTitle = t("Conferma i dettagli", "确认预约信息", "Review booking");
  const next = t("Continua", "继续", "Continue"),
    all = t(
      "Prima disponibilità",
      "不指定，优先有空的美甲师",
      "First available",
    );
  const nextButton = (
    <button
      key={step}
      className="primary full"
      disabled={
        !loaded || !items.length || (step === 1 && !slot) || !choices.length
      }
      type={step === 2 ? "submit" : "button"}
      form={step === 2 ? "contacts" : undefined}
      onClick={step === 2 ? undefined : step === 0 ? startTimes : () => jump(2)}
    >
      {step === 2 ? guestTitle : next}
    </button>
  );
  const mini = (
    <>
      {items.map((x) => (
        <div key={x.id} className="between mini">
          <span>{serviceLabel(x, l)}</span>
          <b>{priceLabel(x.price, !!x.quote, l)}</b>
          {!step && panel !== "review" && (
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
  const setWeek = (n: number, person = who) => {
    from(n);
    const d = firstScheduledDay(plusDay(today, n), Math.min(6, 60 - n), (day) =>
      scheduled(day, person),
    );
    if (d !== date) chooseDay(d);
  };
  return (
    <>
      {header}
      <main className="container">
        {step === 0 && (
          <section className="hero">
            <div className="heroInfo">
              <div className="eyebrow">
                <span /> NAIL & BEAUTY STUDIO
              </div>
              <h1 className={s.name.length > 12 ? "long" : ""}>{s.name}</h1>
              {s.address && (
                <a
                  href={mapUrl(s)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex"
                >
                  <MapPin />
                  {s.address}
                </a>
              )}
              <button className="bare flex" onClick={() => show("about")}>
                <Clock3 />
                {hours(s, l)}
              </button>
            </div>
            <div className="heroTools flex">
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
          </section>
        )}
        <div className={"booking step" + step} ref={section}>
          <section className="services">
            {step > 0 && (
              <button
                className="link flex back"
                onClick={() => jump(step === 2 ? 1 : 0)}
              >
                <ChevronLeft size={17} />
                {title[step - 1]}
              </button>
            )}
            <div className="between heading">
              <h2>{title[step]}</h2>
              {step === 0 ? (
                <button
                  className="round find"
                  aria-label="Search"
                  onClick={() => {
                    search(!finding);
                    query("");
                  }}
                >
                  {finding ? <X /> : <Search />}
                </button>
              ) : (
                <span className="muted">{step + 1} / 3</span>
              )}
            </div>
            {step === 0 && (
              <>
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
                <div className="tabs">
                  {labels.map(
                    (v, i) =>
                      s.services.some((x) => x.cat === i) && (
                        <button
                          key={i}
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

                {filtered.some((x) => x.quote) && (
                  <p className="priceNote">
                    {t(
                      "Per i prezzi variabili prenoti al minimo indicato. Concordi il prezzo finale di persona in salone prima del servizio.",
                      "起价和区间价项目可按最低价直接预约。请到店与商家当面确认价格后再接受服务。",
                      "For variable prices, book at the minimum shown. Agree on the final price in person at the salon before the service starts.",
                    )}
                  </p>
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
                        <span className="flex muted">
                          <Clock3 size={15} />
                          {durationText([x])}
                        </span>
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
                {!s.live && <div className="notice">{demo(t)}</div>}
                <h3>{t("Professionista", "选择美甲师", "Professional")}</h3>
                <div className="team">
                  {[null, ...choices].map((p) => (
                    <button
                      key={p?.id || "any"}
                      onClick={() => {
                        const id = p?.id || "";
                        prefer(id);
                        pick(0);
                        if (!scheduled(date, id)) setWeek(week, id);
                      }}
                      className={
                        "person " + (who === (p?.id || "") ? "chosen" : "")
                      }
                    >
                      <span className="avatar">
                        {p ? p.name.slice(0, 1) : <CalendarCheck2 size={22} />}
                      </span>
                      {p?.name || all}
                      <small>{p ? duration(lengthFor(p, items), t) : ""}</small>
                    </button>
                  ))}
                </div>
                <div className="between">
                  <h3>
                    {dateText(atRome(date, 720), l, {
                      month: "long",
                      year: "numeric",
                    })}
                  </h3>
                  <div className="flex">
                    {[week - 7, week + 7].map((n) => (
                      <button
                        key={n}
                        className="round"
                        disabled={n < 0 || n > 60}
                        aria-label={n < week ? "Previous" : "Next"}
                        onClick={() => setWeek(n)}
                      >
                        {n < week ? <ChevronLeft /> : <ChevronRight />}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="week">
                  {Array.from({ length: 7 }, (_, i) => {
                    const d = plusDay(today, week + i);
                    return (
                      <button
                        key={i}
                        className={date === d ? "on" : ""}
                        disabled={week + i > 60 || !scheduled(d)}
                        onClick={() => {
                          if (d !== date) chooseDay(d);
                        }}
                      >
                        <small>
                          {dateText(atRome(d, 720), l, { weekday: "short" })}
                        </small>
                        <b>{+d.slice(8)}</b>
                      </button>
                    );
                  })}
                </div>
                <h3>
                  {t("Orari disponibili", "可预约时间", "Available times")}{" "}
                  <small> · {t("Roma", "罗马时间", "Rome")}</small>
                </h3>
                {busy === null ? (
                  !error && <Loading />
                ) : slots.length ? (
                  <div className="times">
                    {slots.map((x) => (
                      <button
                        key={x.ms}
                        className={start === x.ms ? "on" : ""}
                        onClick={() => pick(x.ms)}
                      >
                        {x.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p>
                    {t(
                      "Nessun orario disponibile. Prova un altro giorno.",
                      "当天无可用时间，请选择其他日期。",
                      "No times available. Try another date.",
                    )}
                  </p>
                )}
              </div>
            )}
            {step === 2 && (
              <form
                id="contacts"
                className="stack space"
                onSubmit={(e) => {
                  e.preventDefault();
                  show("review");
                }}
              >
                {account ? (
                  <small>
                    {t("Account", "当前账号", "Account")} · {account}
                  </small>
                ) : (
                  <button
                    type="button"
                    className="link"
                    onClick={() => showCustomer()}
                  >
                    {t(
                      "Accedi o registrati per salvare la prenotazione",
                      "登录或注册，将预约保存到账号",
                      "Sign in or register to save your booking",
                    )}
                  </button>
                )}
                {!s.live ? (
                  <div className="notice">
                    {demo(t)}{" "}
                    {t(
                      "Non servono dati personali.",
                      "无需提交个人信息。",
                      "No personal information needed.",
                    )}
                  </div>
                ) : (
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
                <label>
                  {t(
                    "Richieste extra (facoltative)",
                    "额外需求备注（可选）",
                    "Special requests (optional)",
                  )}
                  <textarea
                    maxLength={500}
                    placeholder={t(
                      "Es. french, nail art…",
                      "例如法式、彩绘…",
                      "E.g. nail art…",
                    )}
                    value={contact.notes}
                    onChange={(e) =>
                      edit({ ...contact, notes: e.target.value })
                    }
                  />
                </label>
                <div className="small">
                  {!s.live && (
                    <p>
                      {t(
                        "Nella prova le note non vengono salvate.",
                        "试约备注仅供预览，不会保存。",
                        "Trial notes are previewed only and are not saved.",
                      )}
                    </p>
                  )}
                  {t(
                    "Concorda gli extra di persona in salone prima del servizio. Non inserire dati sanitari.",
                    "额外服务到店当面确认后收费。请勿填写健康信息。",
                    "Agree on any extras in person before the service. Avoid health information.",
                  )}
                </div>
                {s.live && (
                  <details>
                    <summary>Privacy · {s.legal}</summary>
                    <p>{s.privacy}</p>
                  </details>
                )}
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
          <aside>
            <div className="card">
              <h3 className="flex">
                <CalendarDays size={23} />
                {summary}
              </h3>
              {!items.length ? (
                <div className="empty">
                  <EmptyArt />
                  <b>
                    {t(
                      "Nessun servizio selezionato",
                      "还未选择服务",
                      "No services selected",
                    )}
                  </b>
                  <p>
                    {t(
                      "Seleziona uno o più servizi per iniziare.",
                      "选择一项或多项服务开始预约。",
                      "Select one or more services to get started.",
                    )}
                  </p>
                </div>
              ) : (
                <div className="stack cart">{mini}</div>
              )}
              {nextButton}
              <button
                className="bare reassurance"
                onClick={() => show("policy")}
              >
                <ShieldCheck size={17} />
                {free(t)}
              </button>
            </div>
          </aside>
        </div>
        <footer>
          <span>
            © {new Date().getFullYear()} {s.name}
          </span>
          <button className="link" onClick={() => show("policy")}>
            {t("Condizioni di prenotazione", "预约条款", "Booking terms")}
          </button>
          <a href="/?merchant=1">{area}</a>
        </footer>
      </main>
      {!!items.length && (
        <div className="dock">
          <button className="bare" onClick={() => show("bag")}>
            {items.length} ·{" "}
            {priceLabel(
              total,
              items.some((x) => !!x.quote),
              l,
            )}
            <small>{durationText(items)}</small>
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
          close={() => location.assign("/")}
        >
          <a href="/">Qing Nail</a>
        </Modal>
      )}
      {panel === "about" && (
        <Modal title={about} close={close}>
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
      {panel === "review" && (
        <Modal
          title={guestTitle}
          close={() => {
            if (!saving) close();
          }}
        >
          <strong>
            {s.name} · {s.address}
          </strong>
          {s.live && (
            <span>
              {s.legal} · {s.email} · {s.phone}
            </span>
          )}
          {mini}
          <Deadline start={start} l={l} t={t} />
          {s.live ? (
            <p>
              {contact.name} · {contact.phone} · {contact.email}
            </p>
          ) : (
            <div className="notice">{demo(t)}</div>
          )}
          {contact.notes && <p>{contact.notes}</p>}
          <div className="notice">
            <b>
              {s.autoApprove
                ? t(
                    "Approvazione automatica",
                    "自动通过申请",
                    "Automatic approval",
                  )
                : t(
                    `Tempo massimo di risposta · ${s.approvalHours ?? 12} ore`,
                    `商家审批时限最长为 ${s.approvalHours ?? 12} 小时`,
                    `Maximum review time · ${s.approvalHours ?? 12} hours`,
                  )}
            </b>
            <p>
              {t(
                "L’invio blocca l’orario senza addebiti. Dopo l’approvazione paga da «Le mie prenotazioni» entro 2 ore e prima dell’appuntamento. Alla scadenza l’orario si libera.",
                "提交申请只保留时段，不扣款。通过后请在 2 小时内、预约开始前到「我的预约」支付定金，超时自动释放时段。",
                "Submitting holds your slot at no charge. After approval, pay in My bookings within 2 hours and before your visit. Expired holds are released.",
              )}
            </p>
          </div>
          <Policy t={t} />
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
          {fail}
          <button
            className="primary"
            disabled={saving || !check || (start - now < 14 * DAY && !early)}
            onClick={confirm}
          >
            {saving
              ? "…"
              : t("Invia richiesta", "提交预约申请", "Submit booking request")}
          </button>
        </Modal>
      )}
    </>
  );
}
