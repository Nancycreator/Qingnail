"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  type Shop,
  type Order,
  type Staff,
  outsideTemplate,
  type Service,
  type T,
  type Lang,
  cats,
  clock,
  ymd,
  plusDay,
  agendaRows,
  dateText,
  shopPath,
  serviceLabel,
  money,
  priceLabel,
  rangeLimit,
  validRange,
  lc,
} from "./model";
import {
  api,
  errorText,
  Modal,
  Loading,
  Price,
  useBookingClock,
  onMounted,
} from "./ui";
import {
  CalendarSettings,
  Reschedule,
  type CalendarInfo,
} from "./calendar-settings";
import { Clients } from "./clients";
import { sourceText } from "./manual-booking";
import { DayCalendar } from "./day-calendar";
import { MerchantLogin } from "./merchant-login";
import { status } from "./history";
import { blank, scan, parseMenu } from "./ocr";
import { staff } from "./seed";
import {
  Check,
  Trash2,
  ScanLine,
  CalendarDays,
  Settings,
  UsersRound,
  ContactRound,
  BookOpen,
  KeyRound,
  RotateCcw,
  RefreshCw,
  Plus,
  ChevronRight,
  LogOut,
  SlidersHorizontal,
  List as ListIcon,
} from "lucide-react";
type Props = { t: T; l: Lang };
const toggle = <V,>(a: V[], v: V) =>
  a.includes(v) ? a.filter((x) => x !== v) : [...a, v];
function Days({
  l,
  days,
  onChange,
}: {
  l: Lang;
  days: number[];
  onChange: (days: number[]) => void;
}) {
  return (
    <div className="flex wrap">
      {[1, 2, 3, 4, 5, 6, 0].map((n) => (
        <button
          key={n}
          aria-pressed={days.includes(n)}
          className={"chip " + (days.includes(n) ? "on" : "")}
          onClick={() => onChange(toggle(days, n).sort())}
        >
          {new Intl.DateTimeFormat(lc(l), { weekday: "short" }).format(
            new Date(2026, 1, 1 + n, 12),
          )}
        </button>
      ))}
    </div>
  );
}
function Editor({
  x,
  change,
  remove,
  t,
  l,
}: { x: Service; change: (s: Service) => void; remove: () => void } & Props) {
  const patch = (v: Partial<Service>) => change({ ...x, ...v });
  const upper = rangeLimit(x);
  const setPrice = (price: number, max: number | undefined) => {
    const quote = !x.quote
      ? ""
      : max === undefined
        ? "da €" + price / 100
        : "€" + price / 100 + "–" + max / 100;
    patch({ price, quote });
  };
  return (
    <details
      className="lineEdit"
      ref={(el) => {
        if (el && !x.it) el.open = true;
      }}
    >
      <summary>
        <span>
          {serviceLabel(x, l) || t("Nuovo servizio", "新项目", "New service")}
        </span>{" "}
        <b className={x.quote.includes("?") ? "accent" : ""}>
          <Price s={x} l={l} /> · {x.mins} min
        </b>
      </summary>
      {x.quote.includes("?") && (
        <p className="notice">
          {t(
            "Verifica il prezzo minimo e il tipo di prezzo prima di pubblicare.",
            "识别金额待核对。请确认最低价与计价方式后再发布。",
            "Check the minimum amount and pricing type before publishing.",
          )}
        </p>
      )}
      <div className="fields">
        {(["it", "zh", "en"] as const).map((lang, i) => (
          <label key={lang}>
            {["Italiano *", "中文", "English"][i]}
            <input
              maxLength={120}
              value={x[lang]}
              onChange={(e) => patch({ [lang]: e.target.value })}
            />
          </label>
        ))}
        <label>
          {t("Categoria", "分类", "Category")}
          <select
            value={x.cat}
            onChange={(e) =>
              patch({
                cat: +e.target.value,
                img: [0, 5, 6, 7, 8, 7][+e.target.value],
              })
            }
          >
            {cats(t).map((a, i) => (
              <option key={i} value={i}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          {x.quote
            ? t("Prezzo minimo", "最低价", "Minimum price")
            : t("Prezzo", "价格", "Price")}{" "}
          (€)
          <input
            type="number"
            step=".01"
            min="2"
            defaultValue={x.price / 100}
            onChange={(e) => setPrice(Math.round(+e.target.value * 100), upper)}
          />
        </label>
        <label>
          {t("Durata", "时长", "Duration")} (min)
          <input
            type="number"
            min={5}
            defaultValue={x.mins}
            onChange={(e) => patch({ mins: +e.target.value })}
          />
        </label>
        <label>
          {t("Tipo di prezzo", "计价方式", "Pricing")}
          <select
            value={x.quote ? "from" : "fixed"}
            onChange={(e) =>
              patch({
                quote: e.target.value === "fixed" ? "" : "da €" + x.price / 100,
              })
            }
          >
            <option value="fixed">{t("Fisso", "固定价", "Fixed price")}</option>
            <option value="from">
              {t("A partire da", "起价 · 到店面议", "Starting price")}
            </option>
          </select>
        </label>
        {x.quote && (
          <label>
            {t("Massimo facoltativo", "区间上限（可选）", "Optional maximum")}{" "}
            (€)
            <input
              type="number"
              step=".01"
              min={(x.price + 1) / 100}
              defaultValue={upper === undefined ? "" : upper / 100}
              onChange={(e) =>
                setPrice(
                  x.price,
                  e.target.value === ""
                    ? undefined
                    : Math.round(+e.target.value * 100),
                )
              }
            />
          </label>
        )}
        <label>
          {t("Immagine", "图片", "Image")}
          <div className="flex">
            <img className="thumb" src={"/service" + x.img + ".webp"} alt="" />
            <select
              value={x.img}
              onChange={(e) => patch({ img: +e.target.value })}
            >
              {[
                "Natural",
                "Rosso",
                "Lima",
                "French",
                "Smalto",
                "Gel",
                "Pedicure",
                "Brow",
                "Spa",
              ].map((a, i) => (
                <option key={i} value={i}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </label>
      </div>
      {upper !== undefined && upper <= x.price ? (
        <p role="alert" className="error">
          {t(
            "Il massimo deve superare il minimo.",
            "区间上限须高于最低价。",
            "The maximum must be higher than the minimum.",
          )}
        </p>
      ) : (
        x.quote && (
          <p className="small">
            {t(
              "Prenotazione e caparra sul minimo. Concorda il prezzo finale con la persona in salone prima del servizio.",
              "按最低价预约和计算定金，服务开始前与顾客当面确认最终价格。",
              "Booking and deposit use the minimum. Agree on the final price in person before the service.",
            )}
          </p>
        )
      )}
      <div className="between">
        {x.note && (
          <span className="small">
            {t("Origine", "原文", "Source")} · {x.note}
          </span>
        )}
        <button className="link flex" onClick={remove}>
          <Trash2 size={16} />
          {t("Rimuovi", "移除", "Remove")}
        </button>
      </div>
    </details>
  );
}
function List({
  rows,
  update,
  t,
  l,
}: { rows: Service[]; update: (x: Service[]) => void } & Props) {
  return (
    <div>
      {rows.map((x, i) => (
        <Editor
          key={x.id}
          x={x}
          t={t}
          l={l}
          change={(v) => update(rows.map((other, j) => (i === j ? v : other)))}
          remove={() => update(rows.filter((a) => a.id !== x.id))}
        />
      ))}
    </div>
  );
}
function Importer({
  t,
  l,
  done,
  close,
}: { done: (rows: Service[]) => void; close: () => void } & Props) {
  const [src, file] = useState(""),
    [angle, turn] = useState(0),
    [language, set] = useState("ita"),
    [cols, split] = useState(1),
    [raw, text] = useState(""),
    [rows, update] = useState<Service[]>([]),
    [progress, tick] = useState(-1),
    [error, err] = useState(""),
    [ok, check] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  function parse(val: string) {
    const result = parseMenu(val);
    update(result);
    check(false);
    err(
      result.length
        ? ""
        : t(
            "Nessuna riga riconosciuta. Correggi il testo o ruota la foto.",
            "未识别项目，请旋转图片或修正文字。",
            "No rows found. Rotate the image or correct the text.",
          ),
    );
  }
  async function read() {
    if (!img.current) return;
    tick(0);
    err("");
    try {
      const result = await scan(img.current, angle, language, cols, tick);
      text(result);
      parse(result);
    } catch {
      err(
        t(
          "Lettura non riuscita. Riprova o incolla il testo.",
          "识别失败，请重试或粘贴文字。",
          "Could not scan. Retry or paste text.",
        ),
      );
    } finally {
      tick(-1);
    }
  }
  return (
    <Modal
      title={t("Importa con AI", "AI 录入价格表", "AI price import")}
      close={close}
    >
      <p className="small">
        {t(
          "La foto resta su questo dispositivo. Allinea le righe in orizzontale. Verifica prezzi, scritte a mano e durate prima di salvare.",
          "照片仅在本机识别。请把文字转正，核对金额、手写改价及预估时长后再保存。",
          "Photo processed on this device. Rotate text upright. Check prices, handwriting and estimated durations before saving.",
        )}
      </p>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={progress >= 0}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            file(URL.createObjectURL(f));
            turn(0);
            text("");
            update([]);
            check(false);
          }
        }}
      />
      {src && (
        <>
          <div className="scanPreview">
            <img
              ref={img}
              src={src}
              style={{ transform: "rotate(" + angle + "deg)" }}
              alt="Listino"
            />
          </div>
          <div className="flex">
            <button
              className="round"
              onClick={() => turn((angle + 270) % 360)}
              aria-label="Rotate"
            >
              <RotateCcw size={18} />
            </button>
            <select value={language} onChange={(e) => set(e.target.value)}>
              <option value="ita">Italiano</option>
              <option value="chi_sim">中文</option>
            </select>
            <select value={cols} onChange={(e) => split(+e.target.value)}>
              {[1, 2].map((n) => (
                <option key={n} value={n}>
                  {n} {t("col.", "栏", "col.")}
                </option>
              ))}
            </select>
          </div>
          <button className="primary" disabled={progress >= 0} onClick={read}>
            <ScanLine size={18} />
            {progress >= 0
              ? progress + "%"
              : t("Leggi foto", "开始识别", "Scan image")}
          </button>
        </>
      )}
      <label>
        {t(
          "Testo del listino · una riga per servizio",
          "价目表文字 · 每行一个项目",
          "Menu text · one item per line",
        )}
        <textarea
          value={raw}
          onChange={(e) => {
            text(e.target.value);
            update([]);
            check(false);
          }}
          placeholder={"Manicure €12,00\nPedicure €28,00"}
        />
      </label>
      <button
        className="outline"
        disabled={!raw.trim() || progress >= 0}
        onClick={() => parse(raw)}
      >
        {t("Estrai righe", "提取项目", "Extract services")}
      </button>
      {error && <div className="error">{error}</div>}
      {!!rows.length && (
        <>
          <h3>
            {t("Da verificare", "待核对", "Review")} · {rows.length}
          </h3>
          <span className="notice">
            {t(
              "Confronta ogni riga con la foto. Le righe mancanti vanno aggiunte a mano.",
              "请对照照片检查漏项与错价。缺失的项目可在草稿里手动添加。",
              "Compare with the photo. Add any missing items manually.",
            )}
          </span>
          <List
            rows={rows}
            update={(next) => {
              update(next);
              check(false);
            }}
            l={l}
            t={t}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={ok}
              onChange={(e) => check(e.target.checked)}
            />
            {t(
              "Ho verificato voci, prezzi e durate.",
              "已核对项目、价格和时长。",
              "I reviewed all entries, prices and durations.",
            )}
          </label>
          <button
            className="primary"
            disabled={
              !ok ||
              progress >= 0 ||
              rows.some(
                (r) =>
                  !r.it.trim() || r.price < 200 || r.mins < 5 || !validRange(r),
              )
            }
            onClick={() => done(rows)}
          >
            {t("Aggiungi alla bozza", "加入草稿", "Add to draft")}
          </button>
        </>
      )}
    </Modal>
  );
}
function TeamMember({
  p,
  s,
  change,
  remove,
  t,
  l,
}: {
  p: Staff;
  s: Shop;
  change: (p: Staff) => void;
  remove: () => void;
} & Props) {
  const [away, day] = useState("");
  const set = (v: Partial<Staff>) => change({ ...p, ...v });
  return (
    <details className="lineEdit">
      <summary>{p.name || "—"}</summary>
      <div className="stack">
        <label>
          {t("Nome", "姓名", "Name")}
          <input
            value={p.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        <strong>
          {t("Orario di lavoro", "工作时间", "Working hours")} · Europe/Rome
        </strong>
        <Days l={l} days={p.days} onChange={(days) => set({ days })} />
        {[1, 2, 3, 4, 5, 6, 0]
          .filter((n) => p.days.includes(n))
          .map((n) => {
            const shift = p.hours?.[n] ?? { open: s.open, close: s.close };
            const label = new Intl.DateTimeFormat(lc(l), {
              weekday: "short",
            }).format(new Date(2026, 1, 1 + n, 12));
            return (
              <div key={n}>
                <div className="flex">
                  <strong style={{ minWidth: "3em" }}>{label}</strong>
                  {(["open", "close"] as const).map((field) => (
                    <input
                      key={field}
                      type="time"
                      aria-label={[
                        p.name,
                        label,
                        field === "open"
                          ? t("Inizio", "开始", "Start")
                          : t("Fine", "结束", "End"),
                      ].join(" ")}
                      value={clock(shift[field])}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const [h, m] = e.target.value.split(":").map(Number);
                        set({
                          hours: {
                            ...p.hours,
                            [n]: { ...shift, [field]: h * 60 + m },
                          },
                        });
                      }}
                    />
                  ))}
                </div>
                {shift.open >= shift.close && (
                  <p className="error">
                    {t(
                      "L’orario di fine deve seguire l’inizio.",
                      "结束时间须晚于开始时间。",
                      "End time must be after start time.",
                    )}
                  </p>
                )}
              </div>
            );
          })}
        <strong>{t("Ferie", "休假", "Days off")}</strong>
        <div className="flex wrap">
          {p.away.map((x) => (
            <button
              className="chip"
              key={x}
              onClick={() => set({ away: toggle(p.away, x) })}
            >
              {x} ×
            </button>
          ))}
        </div>
        <div className="flex">
          <input
            type="date"
            value={away}
            onChange={(e) => day(e.target.value)}
          />
          <button
            className="outline"
            disabled={!away || p.away.includes(away)}
            onClick={() => {
              set({ away: [...p.away, away] });
              day("");
            }}
          >
            {t("Aggiungi ferie", "添加休假", "Day off")}
          </button>
        </div>
        <p className="notice">
          {t(
            "Minuti per ogni servizio. Vuoto = durata standard, 0 = non disponibile. Prezzi uguali per tutto il team.",
            "按项目设置分钟数。留空使用标准时长，填 0 表示不提供，全员使用统一价格。",
            "Minutes per service. Leave blank for default, 0 to disable. Same price for all staff.",
          )}
        </p>
        {s.services.map((x) => (
          <label className="timing" key={x.id}>
            {serviceLabel(x, l)}
            <input
              type="number"
              min={0}
              max={480}
              placeholder={String(x.mins)}
              value={p.time[x.id] ?? ""}
              onChange={(e) => {
                const time = { ...p.time };
                if (!e.target.value) delete time[x.id];
                else time[x.id] = +e.target.value;
                set({ time });
              }}
            />
          </label>
        ))}
        {s.team.length > 1 && (
          <button className="link" onClick={remove}>
            {t("Rimuovi dal team", "移除员工", "Remove professional")}
          </button>
        )}
      </div>
    </details>
  );
}
type Account = {
  shop: Shop | null;
  calendar: CalendarInfo;
  revoke?: string;
  orders: Order[];
  user: string;

  ready: boolean;
  suffix: string;
  anonymous?: boolean;
  merchantMail?: boolean;
};
export function Merchant({ l, t }: Props) {
  const now = useBookingClock();
  const [params] = useState(() => new URLSearchParams(location.search));
  const [account, set] = useState<Account>(),
    [s, draft] = useState<Shop | null>(null),
    [tab, show] = useState(params.get("calendar") ? 3 : 0),
    [notice, feedback] = useState(params.get("calendar") || ""),
    [security, settings] = useState(false),
    [changed, updated] = useState(false),
    [pending, wait] = useState(false),
    [error, err] = useState(""),
    [saved, success] = useState(false);
  const [calendarView, setCalendarView] = useState(!params.has("order"));
  const [calendarDate, setCalendarDate] = useState(() => ymd(Date.now()));
  const [detailId, setDetail] = useState("");
  const [importing, scanMenu] = useState(false),
    [filter, date] = useState(""),
    [by, who] = useState(""),
    [moreFilters, expandFilters] = useState(false),
    [term, search] = useState(""),
    [stage, selectStage] = useState(""),
    [amount, setAmount] = useState(0),
    [job, act] = useState<{ o: Order; action: string; verb: string }>(),
    [added, add] = useState<Service>();
  const labels = [
    t("Agenda", "预约管理", "Appointments"),
    t("Listino", "价目表", "Price list"),
    t("Team", "员工排班", "Team"),
    t("Impostazioni", "店铺设置", "Settings"),
    t("Clienti", "顾客档案", "Clients"),
  ];
  async function call(op: string, body: object = {}) {
    wait(true);
    err("");
    success(false);
    try {
      const a = await api(op, body);
      if (op === "calendarConnect" && a.url) {
        location.assign(a.url);
        return;
      }
      if (op === "manage" && "action" in body && body.action === "reschedule") {
        date("");
        feedback(job?.o.receipt.source ? "manualMoved" : "moved");
        if ("start" in body && typeof body.start === "number")
          setCalendarDate(ymd(body.start));
      }
      if (op.startsWith("calendar"))
        feedback(op === "calendarRetry" ? "retry" : "");
      if (op === "logout") {
        location.replace("/?merchant=1");
        return;
      }
      set(a);
      if (op === "manualBook" || op === "manage" || op === "reload") {
        act(undefined);
      } else draft(a.shop);
      success(op === "save");
    } catch (e) {
      if ((e as Error).message === "auth") {
        draft(null);
        set(undefined);
        settings(false);
        act(undefined);
      }
      if (op === "manualBook") throw e;
      err(errorText(e, t));
    } finally {
      wait(false);
    }
  }
  const openAccount = React.useEffectEvent(() => call("account"));
  useEffect(() => {
    if (params.get("calendar")) history.replaceState(null, "", "/?merchant=1");
    return onMounted(() => void openAccount());
  }, [params]);
  useEffect(() => {
    if (account?.user && tab === 3 && ["error", "connected"].includes(notice))
      document
        .getElementById("google-calendar")
        ?.scrollIntoView({ block: "center" });
  }, [account?.user, tab, notice]);
  useEffect(() => {
    if (
      !account?.user ||
      !s ||
      tab !== 0 ||
      job ||
      pending ||
      security ||
      JSON.stringify(s) !== JSON.stringify(account.shop)
    )
      return;
    let active = true;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const result = await api("reload");
        if (active && result.shop?.id === s.id)
          set((prev) =>
            prev
              ? { ...prev, calendar: result.calendar, orders: result.orders }
              : prev,
          );
      } catch {
        /* The manual refresh button surfaces connection errors. */
      }
    }, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [account, s, tab, job, pending, security]);
  useEffect(() => {
    if (!account?.user) return;
    const id = new URLSearchParams(location.search).get("order");
    if (id)
      document
        .getElementById("order-" + id)
        ?.scrollIntoView({ block: "center" });
  }, [account?.user]);
  const alert = error && (
    <div role="alert" className="error">
      {error}
    </div>
  );
  const controls = (
    <div className="flex between wrap">
      <a className="link" href={shopPath("qing-nail")}>
        {t("Torna al sito", "返回网站", "Back to site")}
      </a>
      {account?.user && (
        <div className="flex wrap">
          <button
            className="link flex"
            disabled={pending}
            onClick={() => {
              updated(false);
              settings(true);
            }}
          >
            <KeyRound size={17} />
            {t("Cambia password", "修改密码", "Change password")}
          </button>
          <button
            className="flex small"
            disabled={pending}
            onClick={() => call("logout")}
          >
            <LogOut size={15} />
            {t("Esci", "退出登录", "Sign out")}
          </button>
        </div>
      )}
    </div>
  );
  const icons = [CalendarDays, BookOpen, UsersRound, Settings, ContactRound];
  if (!s || !account)
    return (
      <main className="container">
        {!account && pending ? (
          <Loading />
        ) : (
          <MerchantLogin
            t={t}
            l={l}
            mail={account?.merchantMail}
            complete={async (registered) => {
              const a = await api("account");
              if (!a.shop) throw new Error("cookie");
              err("");
              set(a);
              draft(a.shop);
              show(registered ? 1 : 0);
            }}
          />
        )}
        {account && (
          <a
            className="calendarExampleLink link"
            href="?merchant=1&preview=calendar"
          >
            <CalendarDays size={17} />
            {t(
              "Vedi un calendario di esempio",
              "查看日历示例",
              "Preview a sample calendar",
            )}
          </a>
        )}
        {account && (
          <a
            className="calendarExampleLink link"
            href="?merchant=1&preview=clients"
          >
            <ContactRound size={17} />
            {t(
              "Vedi clienti di esempio",
              "查看顾客档案示例",
              "Preview sample clients",
            )}
          </a>
        )}
        {alert}
      </main>
    );
  const outside = s.team
    .filter((p) => outsideTemplate(s, p))
    .map((p) => p.name);
  const dirty = JSON.stringify(s) !== JSON.stringify(account.shop);
  function patch(v: Partial<Shop>) {
    draft({ ...s!, ...v });
    success(false);
  }
  const today = ymd(now);
  const tomorrow = plusDay(today, 1);
  const matching = agendaRows(account.orders, filter, by, term);
  const stages = [
    { key: "", title: t("Tutte", "全部", "All") },
    {
      key: "awaiting_approval",
      title: t("Da approvare", "待审批", "For approval"),
    },
    { key: "awaiting_payment", title: t("Da pagare", "待付款", "Payment due") },
    { key: "confirmed", title: t("Confermate", "已确认", "Confirmed") },
    { key: "completed", title: t("Completate", "已完成", "Completed") },
    { key: "other", title: t("Altre", "其他", "Other") },
  ];
  const buckets = stages.map(({ key, title }) => ({
    key,
    title,
    rows: matching.filter((o) => {
      if (!key) return true;
      if (key === "other")
        return ![
          "awaiting_approval",
          "pending",
          "awaiting_payment",
          "confirmed",
          "completed",
        ].includes(o.status);
      return (
        o.status === key ||
        (key === "awaiting_payment" && o.status === "pending")
      );
    }),
  }));
  const orders = buckets.find((b) => b.key === stage)?.rows || matching;
  const filtered = !!(term || by || filter || stage);
  const clearFilters = () => {
    date("");
    who("");
    search("");
    selectStage("");
    expandFilters(false);
  };
  const searchLabel = t(
    "Nome, telefono, email, servizio o codice",
    "搜索姓名、电话、邮箱、服务或订单号",
    "Name, phone, email, service or booking ID",
  );
  const selectedOrder = account.orders.find((o) => o.id === detailId);
  const needsApproval = account.orders.filter(
    (o) => o.status === "awaiting_approval" && o.expires > now,
  ).length;
  const actions = (o: Order) => {
    const buttons: Record<string, string> = {};
    if (o.status === "awaiting_approval") {
      buttons.approve = t("Approva", "同意申请", "Approve");
      buttons.reject = t("Rifiuta", "拒绝申请", "Decline");
    }
    if (o.status === "confirmed" && o.start > now)
      buttons.reschedule = t("Sposta", "改期", "Reschedule");
    if (o.status === "confirmed" && o.start <= now) {
      buttons.completed = t("Completata", "已到店完成", "Completed");
      buttons[o.receipt.source ? "no_show" : "review"] = t(
        "Assenza",
        "未到店",
        "No-show",
      );
    }
    if (o.status === "review")
      buttons.retained = t(
        "Trattieni dopo verifica",
        "核实后保留定金",
        "Retain after review",
      );
    if (o.receipt.source && o.status === "confirmed")
      buttons.cancelled = t(
        "Annulla appuntamento",
        "取消预约",
        "Cancel booking",
      );
    if (
      !o.receipt.source &&
      ["confirmed", "refunding", "review", "retained"].includes(o.status)
    )
      buttons.refunding =
        o.status === "confirmed"
          ? t("Annulla e rimborsa", "取消并退款", "Cancel & refund")
          : t("Rimborsa", "退还定金", "Refund");
    return Object.entries(buttons).map(([action, verb]) => (
      <button
        className={action === "approve" ? "primary" : "outline"}
        key={action}
        disabled={pending}
        onClick={() => {
          feedback("");
          err("");
          setDetail("");
          setAmount(o.receipt.total);
          act({ o, verb, action });
        }}
      >
        {verb}
      </button>
    ));
  };
  const orderCard = (o: Order) => (
    <div id={"order-" + o.id} className="agenda stack" key={o.id}>
      <div className="between wrap">
        <b>
          {dateText(o.start, l)} · {o.receipt.person} ·{" "}
          {(o.end - o.start) / 60000} min
        </b>
        <span className={"agendaStatus " + o.status}>{status(o, t)}</span>
      </div>
      <p>
        {o.receipt.items.map((x) => serviceLabel(x, l)).join(" + ")} ·{" "}
        {priceLabel(
          o.receipt.finalTotal ?? o.receipt.total,
          o.status !== "completed" && o.receipt.items.some((x) => !!x.quote),
          l,
        )}{" "}
        ·{" "}
        {o.receipt.source
          ? sourceText(o.receipt.source, t)
          : t("Caparra", "定金", "Deposit") + " " + money(o.receipt.deposit, l)}
      </p>
      {["awaiting_approval", "awaiting_payment"].includes(o.status) && (
        <b>
          {o.status === "awaiting_approval"
            ? t("Rispondi entro", "审批截止", "Decide by")
            : t("Pagamento entro", "付款截止", "Pay by")}{" "}
          · {dateText(o.expires, l)} · Roma
        </b>
      )}
      {["confirmed", "completed"].includes(o.status) && (
        <b>
          {o.receipt.source
            ? t("Pagamento in salone", "到店付款", "Pay in salon")
            : t(
                "Saldo dopo la caparra",
                "抵扣后尾款",
                "Balance after credit",
              )}{" "}
          ·{" "}
          {priceLabel(
            (o.receipt.finalTotal ?? o.receipt.total) - o.receipt.deposit,
            o.status !== "completed" && o.receipt.items.some((x) => x.quote),
            l,
          )}
        </b>
      )}
      {o.status !== "completed" && o.receipt.items.some((x) => !!x.quote) && (
        <p className="priceNote">
          {t(
            "Concorda in salone il prezzo finale per",
            "到店后请当面确认以下项目的最终价格",
            "Agree on the final price in person for",
          )}{" "}
          ·{" "}
          {o.receipt.items
            .filter((x) => !!x.quote)
            .map((x) => serviceLabel(x, l))
            .join(", ")}
        </p>
      )}
      {(o.mode !== "demo" || o.receipt.source) && (
        <p>
          {[o.receipt.name, o.receipt.phone, o.receipt.email]
            .filter(Boolean)
            .join(" · ")}
          <br />
          {o.receipt.notes}
        </p>
      )}
      <small>
        #{o.id.slice(0, 8)} · {dateText(o.changed, l)}
      </small>
      <div className="flex wrap">{actions(o)}</div>
    </div>
  );
  return (
    <main className="merchant container stack">
      {controls}
      {changed && (
        <div className="notice" role="status">
          {t("Password aggiornata.", "密码已修改。", "Password updated.")}
        </div>
      )}
      {security && (
        <Modal
          title={t("Cambia password", "修改密码", "Change password")}
          close={() => settings(false)}
        >
          <MerchantLogin
            t={t}
            l={l}
            mail={account?.merchantMail}
            current={account.user}
            complete={async () => {
              settings(false);
              updated(true);
            }}
          />
        </Modal>
      )}
      <div className="between wrap">
        <h2>{s.name}</h2>
        <a
          className="outline"
          target="_blank"
          rel="noreferrer"
          href={shopPath(s.id)}
        >
          {t("Pagina pubblica", "顾客页面", "Public page")}
          <ChevronRight size={17} />
        </a>
      </div>
      <div className="tabs">
        {labels.map((v, i) => {
          const Icon = icons[i];
          return (
            <button
              key={v}
              className={"chip " + (i === tab ? "on" : "")}
              onClick={() => show(i)}
            >
              <Icon size={17} />
              {v}
            </button>
          );
        })}
      </div>
      <div className="dashboard stack">
        <div className="between wrap">
          <h3>
            {labels[tab]}{" "}
            {tab === 0 && !s.live && (
              <small className="trialLabel">
                {t(
                  "Prova · Nessun addebito",
                  "试约 · 不扣款",
                  "Trial · No charge",
                )}
              </small>
            )}{" "}
            {tab === 1 ? "· " + s.services.length : ""}
          </h3>
          {tab === 0 && (
            <button
              className="round"
              aria-label={t("Aggiorna", "刷新", "Refresh")}
              disabled={pending}
              onClick={() => call("reload")}
            >
              <RefreshCw size={17} />
            </button>
          )}
          {tab === 1 && (
            <button className="outline" onClick={() => scanMenu(true)}>
              <ScanLine size={18} />
              {t("Importa con AI", "AI 导入价格表", "AI import")}
            </button>
          )}
        </div>
        {tab === 4 && (
          <Clients
            shop={account.shop || s}
            t={t}
            l={l}
            save={async (data) => {
              await call("manualBook", data);
              setCalendarView(true);
              setCalendarDate(data.date);
              feedback("repeat");
              show(0);
            }}
          />
        )}
        {tab === 0 && (
          <>
            {notice === "repeat" && (
              <div className="notice" role="status">
                {t(
                  "Nuovo appuntamento confermato.",
                  "已为老顾客预约，安排已加入日历。",
                  "Repeat booking added to the calendar.",
                )}
              </div>
            )}
            {notice === "manualMoved" && (
              <div className="notice" role="status">
                {t(
                  "Appuntamento spostato.",
                  "改期成功。",
                  "Booking rescheduled.",
                )}
              </div>
            )}
            {notice === "moved" && (
              <div className="notice" role="status">
                {t(
                  "Appuntamento spostato. Caparra invariata.",
                  "改期成功，原定金已保留。",
                  "Appointment rescheduled. Deposit retained for the new time.",
                )}
              </div>
            )}
            {(account.calendar.status === "reconnect" ||
              (account.calendar.status === "connected" &&
                account.calendar.pending > 0)) && (
              <button
                className="link"
                onClick={() => {
                  feedback("connected");
                  show(3);
                }}
              >
                Google Calendar ·{" "}
                {account.calendar.status === "reconnect"
                  ? t("Ricollega", "请重新授权", "Reconnect")
                  : t("Da sincronizzare", "待同步", "Pending sync") +
                    " " +
                    account.calendar.pending}
              </button>
            )}
            <div className="viewsRow">
              <div className="viewSwitch">
                <button
                  aria-pressed={calendarView}
                  onClick={() => {
                    if (
                      !calendarView &&
                      filter &&
                      filter >= plusDay(today, -89) &&
                      filter <= plusDay(today, 60)
                    )
                      setCalendarDate(filter);
                    setCalendarView(true);
                  }}
                >
                  <CalendarDays size={17} />
                  {t("Calendario", "日历", "Calendar")}
                </button>
                <button
                  aria-pressed={!calendarView}
                  onClick={() => setCalendarView(false)}
                >
                  <ListIcon size={17} />
                  {t("Elenco", "列表", "List")}
                </button>
              </div>
              {calendarView && needsApproval > 0 && (
                <button
                  className="pendingJump"
                  onClick={() => {
                    clearFilters();
                    selectStage("awaiting_approval");
                    setCalendarView(false);
                  }}
                >
                  {t("Da approvare", "待审批", "For approval")} ·{" "}
                  {needsApproval}
                  <ChevronRight size={16} />
                </button>
              )}
            </div>
            {calendarView ? (
              <DayCalendar
                shop={account.shop || s}
                orders={account.orders}
                date={calendarDate}
                change={setCalendarDate}
                select={(o) => setDetail(o.id)}
                save={async (data) => {
                  feedback("");
                  await call("manualBook", data);
                }}
                t={t}
                l={l}
              />
            ) : (
              <>
                <div className="agendaFilters">
                  <div className="agendaSearch">
                    <input
                      type="search"
                      value={term}
                      onChange={(e) => search(e.target.value)}
                      aria-label={searchLabel}
                      placeholder={t(
                        "Cerca prenotazioni",
                        "搜索预约",
                        "Search bookings",
                      )}
                    />
                    <button
                      className="outline"
                      aria-expanded={moreFilters}
                      aria-controls="agendaOptions"
                      onClick={() => expandFilters(!moreFilters)}
                    >
                      <SlidersHorizontal size={16} />{" "}
                      {t("Filtri", "筛选", "Filters")}
                      {by || filter ? " •" : ""}
                    </button>{" "}
                  </div>
                  <div className="flex wrap agendaDates">
                    <button aria-pressed={!filter} onClick={() => date("")}>
                      {t("Tutte le date", "全部日期", "All dates")}
                    </button>
                    <button
                      aria-pressed={filter === today}
                      onClick={() => date(today)}
                    >
                      {t("Oggi", "今天", "Today")}
                    </button>
                    <button
                      aria-pressed={filter === tomorrow}
                      onClick={() => date(tomorrow)}
                    >
                      {t("Domani", "明天", "Tomorrow")}
                    </button>
                    {filter && filter !== today && filter !== tomorrow && (
                      <small>{filter}</small>
                    )}
                    {by && (
                      <small>{s.team.find((p) => p.id === by)?.name}</small>
                    )}
                    {filtered && (
                      <button className="link" onClick={clearFilters}>
                        {t("Azzera filtri", "清空筛选", "Clear filters")}
                      </button>
                    )}
                  </div>
                  <div id="agendaOptions" hidden={!moreFilters}>
                    <div className="agendaExtra">
                      <label>
                        {t("Data", "日期", "Date")}{" "}
                        <input
                          type="date"
                          value={filter}
                          aria-label={t("Data", "日期", "Date")}
                          onChange={(e) => date(e.target.value)}
                        />
                      </label>
                      <label>
                        {t("Professionista", "美甲师", "Professional")}{" "}
                        <select
                          aria-label={t(
                            "Professionista",
                            "美甲师",
                            "Professional",
                          )}
                          value={by}
                          onChange={(e) => who(e.target.value)}
                        >
                          <option value="">
                            {t("Tutto il team", "全部员工", "All staff")}
                          </option>
                          {s.team.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                  <div className="agendaStages">
                    {buckets.map(({ key, rows, title }) => (
                      <button
                        key={key}
                        aria-pressed={key === stage}
                        onClick={() => selectStage(key)}
                      >
                        {title} <b>{rows.length}</b>
                      </button>
                    ))}
                  </div>
                </div>
                {!orders.length && (
                  <p className="muted" role="status">
                    {filtered
                      ? t(
                          "Nessuna corrispondenza. Prova a cambiare i filtri.",
                          "没有匹配的订单，请更改筛选条件。",
                          "No matches. Try changing the filters.",
                        )
                      : t(
                          "Nessuna prenotazione.",
                          "暂无预约。",
                          "No appointments.",
                        )}
                  </p>
                )}
                {orders.map(orderCard)}
              </>
            )}
            {selectedOrder && (
              <Modal
                title={t(
                  "Dettagli appuntamento",
                  "预约详情",
                  "Booking details",
                )}
                close={() => setDetail("")}
              >
                {orderCard(selectedOrder)}
              </Modal>
            )}
          </>
        )}
        {tab === 1 && (
          <>
            {s.id === "qing-nail" && (
              <div className="notice">
                {t(
                  "Verifica le modifiche a penna. In fondo alla foto si legge €35 → €38 senza nome completo. Voce non pubblicata. Conferma anche “€25 + 3”.",
                  "请核实手写改价。照片最下方另有 €35 改 €38，项目名称被截断，未单独上架。足部护理“€25 + 3”待核实。",
                  "Check handwritten edits. A final €35 → €38 line has no visible title and was omitted. Confirm “€25 + 3” too.",
                )}
              </div>
            )}
            <button className="outline" onClick={() => add(blank())}>
              <Plus size={18} />
              {t("Aggiungi servizio", "新增项目", "Add service")}
            </button>
            <List
              rows={s.services}
              update={(services) => patch({ services })}
              l={l}
              t={t}
            />
          </>
        )}
        {tab === 2 && (
          <>
            {s.team.map((p) => (
              <TeamMember
                p={p}
                s={s}
                t={t}
                key={p.id}
                l={l}
                change={(v) =>
                  patch({ team: s.team.map((a) => (a.id === p.id ? v : a)) })
                }
                remove={() =>
                  patch({ team: s.team.filter((a) => a.id !== p.id) })
                }
              />
            ))}
            <button
              className="outline"
              onClick={() =>
                patch({
                  team: [
                    ...s.team,
                    staff(
                      crypto.randomUUID(),
                      t("Nuovo membro", "新员工", "New member"),
                      {},
                      s,
                    ),
                  ],
                })
              }
            >
              <Plus size={16} />
              {t("Aggiungi al team", "新增员工", "Add professional")}
            </button>
          </>
        )}
        {tab === 3 && (
          <>
            <label>
              {t("Link da condividere", "店铺分享链接", "Share link")}
              <input
                readOnly
                value={location.origin + shopPath(s.id)}
                onClick={(e) => e.currentTarget.select()}
              />
            </label>
            <div className="fields">
              {(["name", "address", "phone", "email", "legal"] as const).map(
                (key, i) => (
                  <label key={key}>
                    {
                      [
                        t("Salone", "店名", "Name"),
                        t("Indirizzo", "地址", "Address"),
                        t("Telefono", "电话", "Phone"),
                        t(
                          "Email pubblica",
                          "对外联系邮箱",
                          "Public contact email",
                        ),
                        t(
                          "Ragione sociale e P.IVA",
                          "公司名称及税号",
                          "Legal name & VAT ID",
                        ),
                      ][i]
                    }
                    <input
                      value={s[key]}
                      onChange={(e) => patch({ [key]: e.target.value })}
                    />
                  </label>
                ),
              )}
            </div>
            <label>
              {t("Informativa privacy", "隐私声明", "Privacy notice")}
              <textarea
                value={s.privacy}
                onChange={(e) => patch({ privacy: e.target.value })}
              />
            </label>
            <CalendarSettings
              info={account.calendar}
              dirty={dirty}
              t={t}
              pending={pending}
              call={call}
              notice={notice}
              manual={account.revoke === "manual"}
            />
            <h3>{t("Apertura", "营业时间", "Opening hours")} · Europe/Rome</h3>
            <p className="small">
              {t(
                "Questi orari sono il modello per i nuovi membri. Le disponibilità dipendono dai turni del team.",
                "此处为新增员工的默认模板，可约时间按每位员工的排班计算。",
                "These hours are a template for new staff. Staff shifts determine availability.",
              )}
            </p>
            <Days l={l} days={s.days} onChange={(days) => patch({ days })} />
            <div className="flex">
              {(["open", "close"] as const).map((key) => (
                <input
                  type="time"
                  key={key}
                  value={clock(s[key])}
                  onChange={(e) => {
                    if (e.target.value) {
                      const [h, m] = e.target.value.split(":").map(Number);
                      patch({ [key]: h * 60 + m });
                    }
                  }}
                />
              ))}
            </div>
            <h3>
              {t("Approvazione richieste", "预约审批", "Booking approval")}
            </h3>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={s.autoApprove ?? true}
                onChange={(e) =>
                  patch({
                    autoApprove: e.target.checked,
                    approvalHours: s.approvalHours || 12,
                  })
                }
              />
              {t(
                "Prenotazione diretta con caparra",
                "开放时段直接付定金，无需审批",
                "Direct booking with deposit, no approval",
              )}
            </label>
            {!s.autoApprove && (
              <label>
                {t(
                  "Tempo per rispondere (1–72 ore)",
                  "审批时限（1–72 小时）",
                  "Review period (1–72 hours)",
                )}
                <input
                  type="number"
                  min={1}
                  max={72}
                  step={1}
                  value={s.approvalHours === 0 ? "" : (s.approvalHours ?? 12)}
                  onChange={(e) =>
                    patch({ approvalHours: Number(e.target.value) })
                  }
                />
              </label>
            )}
            <p>
              {s.autoApprove
                ? t(
                    "Il cliente sceglie un orario libero e paga subito. Caparra del 25% arrotondata per eccesso a multipli di 5 €, fino al totale.",
                    "顾客选择开放时段，付定金即确认。定金为总价的 25%，向上取整至 €5 的倍数，最高不超过总价。",
                    "Customers select an opening and pay to confirm. Deposits are 25% rounded up to a multiple of €5, capped at the total.",
                  )
                : t(
                    "Le nuove richieste bloccano l’orario. Dopo l’approvazione il cliente ha fino a 2 ore per pagare, prima dell’appuntamento. Caparra del 25% arrotondata per eccesso a multipli di 5 €, fino al totale.",
                    "新申请会保留时段。审批通过后，顾客须在 2 小时内、预约开始前支付定金。定金按 25% 向上取整至 €5 的倍数，最高不超过总价。",
                    "New requests hold a slot. After approval, customers have up to 2 hours to pay before their visit. Deposits are 25% rounded up to a multiple of €5, capped at the total.",
                  )}
            </p>
            <h3>Stripe · {t("Email", "邮件", "Email")}</h3>
            <div className="notice">
              {account.ready
                ? t(
                    "Stripe configurato. Verifica contratto, listino e orari prima di attivare.",
                    "已配置 Stripe。启用前请核对条款、价格和排班。",
                    "Stripe configured. Verify terms, prices and staff before enabling.",
                  )
                : t(
                    "Per i pagamenti, configura questi segreti sul server. Non inserirli nei dati pubblici.",
                    "需在服务器端配置以下密钥。不要填入公开资料。",
                    "Configure these secrets on the server. Keep them out of public fields.",
                  )}
              <p>
                STRIPE_SECRET_KEY{account.suffix}
                <br />
                STRIPE_WEBHOOK_SECRET{account.suffix}
                <br />
                RESEND_API_KEY · QING_MAIL_FROM · QING_PUBLIC_ORIGIN ·
                QING_LINK_SECRET · QING_JOB_SECRET
                <br />
                Webhook · {location.origin}/api/stripe?shop={s.id}
              </p>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                disabled={!account.ready}
                checked={s.live}
                onChange={(e) => patch({ live: e.target.checked })}
              />
              {t(
                "Abilita prenotazioni e pagamenti Stripe",
                "启用真实预约与 Stripe 付款",
                "Enable live bookings and Stripe payments",
              )}
            </label>
          </>
        )}
      </div>
      <div className="saveBar stack">
        {alert}
        {(saved || dirty) && outside.length > 0 && (
          <div role="status" className="notice">
            <b>{outside.join(", ")}</b> ·{" "}
            {t(
              "Turni fuori dagli orari del salone. Dopo il salvataggio questi orari sono prenotabili.",
              "排班超出门店营业时间。保存后顾客仍可预约这些时段。",
              "Shifts outside salon hours. Customers can book them once saved.",
            )}
          </div>
        )}
        {saved && <b className="accent">{t("Salvato", "已保存", "Saved")}</b>}
        {dirty && (
          <div className="between wrap">
            <span>
              {t("Bozza non pubblicata", "草稿尚未发布", "Unpublished changes")}
            </span>
            <button
              className="primary"
              disabled={
                pending ||
                !s.services.every(validRange) ||
                !(
                  Number.isInteger(s.approvalHours ?? 12) &&
                  (s.approvalHours ?? 12) >= 1 &&
                  (s.approvalHours ?? 12) <= 72
                )
              }
              onClick={() => call("save", { data: s })}
            >
              <Check size={18} />
              {t("Salva e pubblica", "保存并发布", "Save & publish")}
            </button>
          </div>
        )}
      </div>
      {importing && (
        <Importer
          t={t}
          l={l}
          close={() => scanMenu(false)}
          done={(rows) => {
            patch({ services: [...rows, ...s.services] });
            scanMenu(false);
          }}
        />
      )}
      {added && (
        <Modal
          title={t("Aggiungi servizio", "新增项目", "Add service")}
          close={() => add(undefined)}
        >
          <Editor
            x={added}
            t={t}
            l={l}
            change={add}
            remove={() => add(undefined)}
          />
          <button
            className="primary"
            disabled={
              !added.it.trim() ||
              added.price < 200 ||
              added.mins < 5 ||
              !validRange(added)
            }
            onClick={() => {
              patch({ services: [added, ...s.services] });
              add(undefined);
            }}
          >
            OK
          </button>
        </Modal>
      )}
      {job && (
        <Modal title={job.verb} close={() => act(undefined)}>
          <p>
            {dateText(job.o.start, l)} · {job.o.receipt.name} ·{" "}
            {job.o.receipt.source
              ? sourceText(job.o.receipt.source, t)
              : money(job.o.receipt.deposit, l)}
          </p>
          {job.action === "reschedule" ? (
            <Reschedule
              o={job.o}
              l={l}
              t={t}
              pending={pending}
              submit={(data) => call("manage", data)}
            />
          ) : job.action === "cancelled" || job.action === "no_show" ? (
            <p>
              {t(
                "L’orario verrà liberato. Nessuna caparra da rimborsare.",
                "该时段将释放，未收定金，无需退款。",
                "This will release the time. No deposit to refund.",
              )}
            </p>
          ) : job.action === "approve" ? (
            <p>
              {t(
                "Il cliente avrà fino a 2 ore per pagare. La prenotazione sarà confermata solo dopo il pagamento.",
                "顾客最多有 2 小时支付定金，付款后预约才会确认。",
                "The customer has up to 2 hours to pay. Payment confirms the appointment.",
              )}
            </p>
          ) : job.action === "reject" ? (
            <p>
              {t(
                "Libera subito l’orario. Nessun addebito.",
                "拒绝后立即释放时段，顾客没有扣款。",
                "Declining releases the slot immediately. No charge.",
              )}
            </p>
          ) : job.action === "completed" ? (
            <>
              {job.o.receipt.items.some((x) => x.quote) && (
                <label>
                  {t(
                    "Totale concordato in salone (€)",
                    "到店商定总价（€）",
                    "Agreed total at salon (€)",
                  )}
                  <input
                    type="number"
                    step=".01"
                    min={job.o.receipt.total / 100}
                    defaultValue={job.o.receipt.total / 100}
                    onChange={(e) =>
                      setAmount(Math.round(Number(e.target.value) * 100))
                    }
                  />
                </label>
              )}
              {amount >= job.o.receipt.total ? (
                <b>
                  {t(
                    "Saldo da riscuotere in salone",
                    "到店应收尾款",
                    "Balance to collect at salon",
                  )}{" "}
                  · {money(amount, l)} − {money(job.o.receipt.deposit, l)} ={" "}
                  {money(amount - job.o.receipt.deposit, l)}
                </b>
              ) : (
                <p className="error">
                  {t(
                    "Inferiore al minimo",
                    "低于预约最低价",
                    "Below the booking minimum",
                  )}
                </p>
              )}
            </>
          ) : (
            <p>
              {t(
                "Verifica la motivazione e i diritti del cliente. Eventuali somme ulteriori vanno gestite separatamente.",
                "请核查原因和顾客的法定权利。额外应付金额需单独处理。",
                "Check the reason and statutory rights. Handle any additional amount separately.",
              )}
            </p>
          )}
          {alert}
          {job.action !== "reschedule" && (
            <button
              disabled={
                pending ||
                (job.action === "completed" && amount < job.o.receipt.total)
              }
              className="primary"
              onClick={() =>
                call("manage", {
                  id: job.o.id,
                  action: job.action,
                  finalTotal: job.action === "completed" ? amount : undefined,
                })
              }
            >
              {job.verb}
            </button>
          )}
        </Modal>
      )}
    </main>
  );
}
