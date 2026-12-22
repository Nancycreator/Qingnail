"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  X,
  LoaderCircle,
  ChevronDown,
  Check,
  Globe2,
  ShieldCheck,
  MapPin,
  Clock3,
  Phone,
  ExternalLink,
} from "lucide-react";
import {
  type T,
  type Lang,
  type Service,
  type Shop,
  law,
  depositFor,
  clock,
  translate,
  lc,
  money,
  priceLabel,
  cancellationWindow,
  rangeLimit,
  zone,
  dateText,
  DAY,
} from "./model";
export const errorText = (e: unknown, t: T) => {
  const msgs: Record<string, string> = {
    mail: t(
      "Email non disponibile. Riprova più tardi.",
      "发信服务暂不可用，请稍后重试。",
      "Email unavailable. Try again later.",
    ),
    link: t(
      "Link scaduto o non valido. Richiedine un altro.",
      "链接已过期或失效，请重新申请。",
      "Expired or invalid link. Request a new one.",
    ),
    calendar: t(
      "Impossibile collegare Google Calendar.",
      "暂时无法连接 Google 日历。",
      "Unable to connect Google Calendar.",
    ),
    code: t("Codice non valido.", "查询码无效。", "Invalid code."),
    credentials: t(
      "Email o password non valida.",
      "邮箱或密码不正确。",
      "Incorrect email or password.",
    ),
    password: t(
      "Usa da 12 a 128 caratteri per la password.",
      "密码长度需为 12 至 128 个字符。",
      "Use a password of 12 to 128 characters.",
    ),
    different: t(
      "Scegli una password diversa dalla precedente.",
      "新密码不能与原密码相同。",
      "Choose a different password.",
    ),
    used: t(
      "Email non disponibile. Prova ad accedere.",
      "该邮箱无法注册，请尝试登录。",
      "This email is unavailable. Try signing in.",
    ),
    cookie: t(
      "Abilita i cookie e accedi di nuovo.",
      "请允许本站使用 Cookie 后重新登录。",
      "Enable cookies for this site and sign in again.",
    ),
    state: t(
      "Lo stato è cambiato. Aggiorna la pagina.",
      "状态已变化，请刷新。",
      "Status changed. Please refresh.",
    ),
    missing: t("Elemento non trovato.", "未找到。", "Not found."),
    rate: t(
      "Troppi tentativi. Riprova più tardi.",
      "操作频繁，请稍后重试。",
      "Too many attempts. Try later.",
    ),
    auth: t("Accedi per continuare.", "请先登录。", "Sign in first."),
    taken: t(
      "Salone già attivato.",
      "这家店已被激活。",
      "Salon already activated.",
    ),
    stripe: t(
      "Verifica Stripe e i dati legali del salone.",
      "请核对 Stripe 配置和商户资料。",
      "Check Stripe and business details.",
    ),
    conflict: t(
      "Orario o listino modificato. Aggiorna e scegli di nuovo.",
      "时间或价格有变，请刷新重选。",
      "Availability or prices changed. Refresh and reselect.",
    ),
    invalid: t(
      "Controlla i dati inseriti.",
      "请核对输入的信息。",
      "Check the details entered.",
    ),
  };
  return (
    msgs[(e as Error)?.message] ||
    t(
      "Connessione non riuscita. Riprova.",
      "连接失败，请重试。",
      "Connection failed. Please retry.",
    )
  );
};
export async function api(op: string, data: object = {}) {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...data }),
  });
  const result = (await r.json()) as {
    error?: string;
    shop: Shop;
    now: number;
    calendar: import("./calendar-settings").CalendarInfo;
    revoke?: string;
    times: { ms: number; label: string }[];
    busy: import("./model").Busy[];
    rev: number;
    order: import("./model").Order;
    url?: string;
    more?: boolean;
    checkoutFailed?: boolean;
    code: string;
    orders: import("./model").Order[];
    mail?: boolean;
    sent?: boolean;
    customer?: { email: string } | null;
    anonymous?: boolean;
    merchantMail?: boolean;
    recoveryCode?: string;
    mustChange?: boolean;
    done?: boolean;
    user: string;

    ready: boolean;
    suffix: string;
  };
  if (!r.ok || result.error) throw new Error(result.error || "network");
  return result;
}
// Only start the lookup if this mount survived React's initial cleanup.
// This also avoids consuming one-time URL fragments twice in Strict Mode.
export function onMounted(callback: () => void) {
  let active = true;
  queueMicrotask(() => {
    if (active) callback();
  });
  return () => {
    active = false;
  };
}
// Keep time-sensitive actions current even when the booking view is idle.
export function useBookingClock() {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const update = () => tick(Date.now());
    const timer = setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  return now;
}
export function useLanguage() {
  const [pref, change] = useState("it"),
    [lang, setLang] = useState<Lang>("it");
  const apply = (v: string) => {
    const auto = navigator.language.toLowerCase(),
      l =
        v === "auto"
          ? auto.startsWith("zh")
            ? "zh"
            : auto.startsWith("en")
              ? "en"
              : "it"
          : (v as Lang);
    document.documentElement.lang = l;
    setLang(l);
    change(v);
    localStorage.setItem("lang", v);
  };
  useEffect(() => {
    const read = () => apply(localStorage.getItem("lang") || "auto");
    read();
    window.addEventListener("languagechange", read);
    return () => window.removeEventListener("languagechange", read);
  }, []);
  const t = translate(lang),
    [show, toggle] = useState(false);
  const picker = (
    <div className="lang">
      <button
        className="bare flex"
        aria-expanded={show}
        onClick={() => toggle(!show)}
      >
        <Globe2 size={18} />
        {lang === "zh" ? "中文" : lang.toUpperCase()}
        <ChevronDown size={15} />
      </button>
      {show && (
        <>
          <div className="cover" onClick={() => toggle(false)} />
          <div className="popup">
            {[
              ["auto", t("Lingua del sistema", "跟随系统", "System language")],
              ["it", "Italiano"],
              ["zh", "简体中文"],
              ["en", "English"],
            ].map(([value, label]) => (
              <button
                key={value}
                onClick={() => {
                  apply(value);
                  toggle(false);
                }}
              >
                {label}
                {pref === value && <Check size={16} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
  return { lang, t, picker };
}
export function Flower() {
  return (
    <svg
      viewBox="0 0 58 58"
      width="38"
      height="38"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.55"
      aria-hidden
    >
      {[0, 60, 120, 180, 240, 300].map((n) => (
        <g key={n} transform={"rotate(" + n + " 29 29)"}>
          <path d="M29 30C27 26 15 14 29 2Q43 13 29 30Z" />
          <path d="M29 29V14" strokeWidth="1" />
        </g>
      ))}
      <circle cx="29" cy="29" r="3" fill="currentColor" />
    </svg>
  );
}
export function EmptyArt() {
  return (
    <svg
      className="emptyart"
      width="142"
      height="105"
      viewBox="0 0 154 116"
      fill="none"
      stroke="#ad526c"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.6"
      aria-hidden
    >
      <ellipse
        cx="77"
        cy="74"
        rx="62"
        ry="35"
        fill="#fbecef"
        stroke="none"
        transform="rotate(-12 77 74)"
      />
      <g transform="rotate(-12 67 62)">
        <path d="M53 45L51 13Q60 8 71 13L69 45Z" fill="#fffbfa" />
        <path d="M56 15L57 41M64 14V40M54 45H68V50H54Z" />
        <rect x="39" y="50" width="45" height="48" rx="9" fill="#fffdfb" />
        <rect
          x="43"
          y="55"
          width="37"
          height="38"
          rx="6"
          fill="#f2c4cd"
          strokeWidth="1"
        />
        <path d="M47 61V72" stroke="white" strokeWidth="3" />
        <path
          d="M61 84Q45 73 54 68Q59 66 61 72Q64 65 69 68Q77 73 61 84"
          fill="#fffaf7"
        />
      </g>
      <path
        d="M84 95Q108 78 111 42M97 82Q84 71 93 60Q102 70 97 82M104 70Q108 56 123 61Q116 71 104 70M90 92Q104 77 115 83Q104 95 90 92"
        fill="#fff6f5"
      />
      <g transform="translate(111 38)">
        {[0, 72, 144, 216, 288].map((a) => (
          <path
            key={a}
            transform={"rotate(" + a + ")"}
            d="M0 0C-17 -10 -3 -20 1 -16Q9 -12 0 0"
            fill="#fffbfb"
          />
        ))}
        <circle r="3" fill="#e69cae" />
      </g>
      <path d="M25 29Q25 37 32 37Q25 37 25 45Q25 37 18 37Q25 37 25 29M83 11Q83 18 89 18Q83 18 83 25Q83 18 77 18Q83 18 83 11M132 68V78M127 73H137" />
    </svg>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <div className="between">
          <h2>{title}</h2>
          <button className="round" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export const Loading = () => (
  <div className="center">
    <LoaderCircle className="spin" />
  </div>
);
export function hours(s: Shop, l: Lang) {
  const fmt = (n: number) =>
    new Intl.DateTimeFormat(lc(l), { weekday: "short", timeZone: zone }).format(
      new Date(2026, 1, 1 + n, 12),
    );
  const days = s.days.slice().sort((a, b) => (a || 7) - (b || 7));
  const list =
    days.length > 1 && days.every((n, i) => i === 0 || (n || 7) === days[0] + i)
      ? fmt(days[0]) + " – " + fmt(days[days.length - 1])
      : days.map(fmt).join(", ");
  return list + "  " + clock(s.open) + " – " + clock(s.close);
}
export const mapUrl = (s: Shop) =>
  "https://www.google.com/maps/search/?api=1&query=" +
  encodeURIComponent(s.name + " " + s.address + " Italia");
export function Info({ s, l, t }: { s: Shop; l: Lang; t: T }) {
  return (
    <div className="stack">
      <h3>{s.name}</h3>
      {s.address && (
        <a className="flex" href={mapUrl(s)} target="_blank" rel="noreferrer">
          <MapPin />
          {s.address}
          <ExternalLink size={16} />
        </a>
      )}
      <div className="flex">
        <Clock3 />
        {hours(s, l)}
      </div>
      {s.phone && (
        <a className="flex" href={"tel:" + s.phone}>
          <Phone />
          {s.phone}
        </a>
      )}
      {s.email && <a href={"mailto:" + s.email}>{s.email}</a>}
      {s.legal && <p>{s.legal}</p>}
      <h3>{t("Il team", "服务团队", "Team")}</h3>
      <div className="flex wrap">
        {s.team.map((p) => (
          <span className="chip" key={p.id}>
            {p.name}
          </span>
        ))}
      </div>
      {!s.live && <div className="notice">{demo(t)}</div>}
      <Policy t={t} />
    </div>
  );
}
export const demo = (t: T) =>
  t(
    "Modalità prova. Orari e durate da confermare. Nessun addebito o appuntamento reale.",
    "试约模式，排班和时长待核实。不会扣款，也不代表真实预约。",
    "Preview only. Availability and durations are estimates. No charge or real appointment.",
  );
export const free = (t: T) =>
  t(
    "Cancellazione gratuita fino a 24 ore prima",
    "提前至少 24 小时可免费取消",
    "Free cancellation up to 24 hours before",
  );
export function Policy({ t }: { t: T }) {
  return (
    <section className="policy">
      <b className="flex">
        <ShieldCheck size={18} />
        {t(
          "Caparra e cancellazione",
          "定金与取消政策",
          "Deposit & cancellation",
        )}
      </b>
      <p>
        {t(
          "La caparra è il 25% arrotondato per eccesso al multiplo di 5 € più vicino, fino al totale. La caparra viene scalata per intero dal conto. Rimborso integrale se annulli con almeno 24 ore di anticipo. In caso di disdetta tardiva o mancata presentazione che costituisca grave inadempimento a te imputabile, il salone può recedere e trattenere la caparra. Se è il salone a essere inadempiente, puoi recedere ed esigere il doppio.",
          "定金按订单总额的 25% 向上取整至 €5 的倍数，最高不超过订单总额。结账时全额抵扣。提前至少 24 小时取消全额退还。逾期取消或未到店，若构成顾客应负责的重大违约，商家可解除合同并保留定金。若商家违约，顾客可解除合同并要求双倍返还。",
          "The deposit is 25% rounded up to the next multiple of €5, capped at the total. The full deposit comes off your final bill. Cancel at least 24 hours in advance for a full refund. If a late cancellation or missed visit is a serious breach attributable to you, the salon may terminate and retain the deposit. If the salon is in breach, you may terminate and claim twice the deposit.",
        )}
      </p>
      <p>
        {t(
          "Restano salvi i diritti di legge. Di norma puoi recedere entro 14 giorni dalla conclusione del contratto online tramite “Le mie prenotazioni” o dichiarazione esplicita al salone. In caso di avvio anticipato richiesto, può essere dovuto un importo proporzionale. Il diritto può cessare dopo la completa esecuzione con consenso e presa d’atto.",
          "法定权利优先。网签通常可在订约后 14 天内通过“我的预约”或明确通知店铺撤回。要求提前服务时，可能需按比例支付已提供服务。经事先同意并确认，服务全部履行后可丧失撤回权。",
          "Statutory rights remain. Generally, you may withdraw within 14 days of contracting online via My bookings or clear notice to the salon. If you request an early start you may owe a proportionate amount. The right may end after full performance with prior consent and acknowledgment.",
        )}
      </p>
      <a target="_blank" rel="noreferrer" href={law(1385)}>
        Codice civile art. 1385
      </a>{" "}
      · Codice del consumo{" "}
      {[33, 52, 54, 59].map((n) => (
        <a target="_blank" rel="noreferrer" key={n} href={law(n)}>
          art. {n === 54 ? "54-bis" : n}{" "}
        </a>
      ))}
    </section>
  );
}
export function Price({ s, l }: { s: Service; l: Lang }) {
  const max = rangeLimit(s);
  return max ? (
    <>
      {money(s.price, l)}–{money(max, l)}
    </>
  ) : (
    <>{priceLabel(s.price, !!s.quote, l)}</>
  );
}
export function Bill({
  total,
  deposit = depositFor(total),
  state = "",
  items,
  l,
  t,
}: {
  total: number;
  deposit?: number;
  state?: string;
  items: Service[];
  l: Lang;
  t: T;
}) {
  const paid = state === "confirmed" || state === "completed";
  const variable = state !== "completed" && items.some((x) => !!x.quote);
  const closed =
    state &&
    !paid &&
    !["awaiting_approval", "awaiting_payment", "pending"].includes(state);
  return (
    <div className="bill">
      <div className="between">
        <strong>{t("Totale", "合计", "Total")}</strong>
        <strong>{priceLabel(total, variable, l)}</strong>
      </div>
      <div className="between accent">
        <span>
          {paid
            ? t("Caparra versata", "已付定金", "Deposit paid")
            : closed
              ? t("Caparra prevista", "原定定金", "Original deposit")
              : t("Caparra", "预约定金", "Deposit")}
        </span>
        <b>{money(deposit, l)}</b>
      </div>
      {!closed && (
        <div className="between muted">
          <span>
            {state === "completed"
              ? t("Saldo dopo la caparra", "抵扣后尾款", "Balance after credit")
              : t("Saldo in salone", "到店尾款", "Balance at salon")}
          </span>
          {priceLabel(total - deposit, variable, l)}
        </div>
      )}
      {!state && (
        <small>
          {t(
            "25% arrotondato per eccesso a multipli di 5 €, fino al totale.",
            "定金按 25% 向上取整至 €5 的倍数，最高不超过总价。",
            "25% rounded up to a multiple of €5, capped at the total.",
          )}
        </small>
      )}
      {variable && !closed && (
        <p className="priceNote">
          {t(
            "Prenoti al prezzo minimo, su cui si calcola la caparra. Prima del servizio concordi di persona in salone il prezzo finale e gli eventuali extra.",
            "定金按最低价计算。请在到店后、服务开始前与商家当面确认最终价格和加项费用。",
            "Your booking and deposit are based on the minimum price. Agree on the final price and any extras in person at the salon before the service starts.",
          )}
        </p>
      )}
    </div>
  );
}
export function Deadline({ start, l, t }: { start: number; l: Lang; t: T }) {
  const [now, setNow] = useState(() => Date.now());
  const period = cancellationWindow(start, now);
  useEffect(() => {
    if (period === "past") return;
    const until = period === "open" ? start - DAY + 1 : start;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(DAY, Math.max(0, until - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [start, period, now]);
  if (period === "past") return null;
  if (period === "late")
    return (
      <p className="notice" role="status">
        {t(
          "Mancano meno di 24 ore. Il termine per la cancellazione gratuita è già passato.",
          "距预约不足 24 小时，已过免费取消截止时间。",
          "Less than 24 hours remain. The free cancellation deadline has passed.",
        )}
      </p>
    );
  return (
    <div className="small">
      {t(
        "Cancellazione gratuita entro il ",
        "免费取消截止时间 ",
        "Cancel free by ",
      )}
      <b>{dateText(start - DAY, l)}</b> ·{" "}
      {t("ora di Roma", "罗马时间", "Rome time")}
    </div>
  );
}
