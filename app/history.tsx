"use client";
import React, { useEffect, useState, useRef } from "react";
import {
  type T,
  type Lang,
  type Order,
  priceLabel,
  money,
  awaiting,
  cancellationWindow,
  DAY,
  dateText,
  serviceLabel,
} from "./model";
import {
  api,
  Bill,
  Deadline,
  Modal,
  errorText,
  Loading,
  useBookingClock,
  onMounted,
} from "./ui";
import { CalendarCheck, Copy, ChevronLeft } from "lucide-react";
const read = (): Record<string, string> =>
  JSON.parse(localStorage.getItem("reservations") || "{}");
export const remember = (id: string, code: string) =>
  localStorage.setItem(
    "reservations",
    JSON.stringify({ ...read(), [id]: code }),
  );
export function status(o: Order, t: T) {
  const labels: Record<string, string> = {
    awaiting_approval: t(
      "In attesa del salone",
      "等待商家审批",
      "Awaiting salon approval",
    ),
    awaiting_payment: t("Caparra da pagare", "待付定金", "Deposit due"),
    rejected: t("Richiesta rifiutata", "商家已拒绝", "Request declined"),
    no_show: t("Assente", "未到店", "No-show"),
    cancelled: t("Appuntamento annullato", "预约已取消", "Booking cancelled"),
    pending: t("Pagamento in attesa", "等待付款确认", "Payment pending"),
    expired: t("Scaduta", "已超时", "Expired"),
    confirmed: t("Prenotazione confermata", "预约已确认", "Booking confirmed"),
    review: t(
      "Cancellata · caparra in verifica",
      "已取消 · 定金待核查",
      "Cancelled · deposit under review",
    ),
    retained: t("Caparra trattenuta", "已保留定金", "Deposit retained"),
    completed: t("Completata", "已完成", "Completed"),
    refunding: t(
      "Cancellata · rimborso in corso",
      "已取消 · 退款处理中",
      "Cancelled · refund pending",
    ),
    refunded: t(
      "Cancellata · caparra rimborsata",
      "已取消 · 定金已退",
      "Cancelled · deposit refunded",
    ),
  };
  return (
    (o.mode === "demo" ? t("Prova · ", "试约 · ", "Demo · ") : "") +
    labels[o.status]
  );
}
export function History({
  initial,
  email,
  login,
  close,
  title,
  t,
  l,
}: {
  initial: string;
  email: string;
  login: () => void;
  close: () => void;
  title: string;
  t: T;
  l: Lang;
}) {
  const [id, choose] = useState(initial),
    [code, enter] = useState(""),
    [current, set] = useState<Order>(),
    [action, ask] = useState(""),
    [busy, wait] = useState(false),
    [error, err] = useState(""),
    [copied, copy] = useState(false);
  const latest = useRef(0);
  const [mine, orders] = useState<Order[]>([]);
  const all = read(),
    now = useBookingClock();
  async function load(
    secret: string | undefined,
    op = "lookup",
    bg = false,
    booking = id,
  ) {
    const seq = ++latest.current;
    if (!bg) {
      wait(true);
      err("");
    }
    try {
      const r = await api(
        op,
        secret ? { code: secret.trim() } : { id: booking },
      );
      if (seq !== latest.current) return;
      if (r.url) {
        location.assign(r.url);
        return;
      }
      if (secret) remember(r.order.id, secret.trim());
      choose(r.order.id);
      set(r.order);
      if (!bg) {
        ask("");
        enter("");
      }
    } catch (e) {
      if (seq === latest.current && !bg) err(errorText(e, t));
    } finally {
      if (seq === latest.current && !bg) wait(false);
    }
  }
  const lookup = React.useEffectEvent((booking: string, bg: boolean) =>
    load(all[booking], "lookup", bg, booking),
  );
  const report = React.useEffectEvent((e: unknown) => err(errorText(e, t)));
  const hasCode = !!all[initial];
  useEffect(() => {
    if (initial && (hasCode || email))
      return onMounted(() => void lookup(initial, false));
  }, [initial, email, hasCode]);
  useEffect(() => {
    let active = true;
    if (email && !current?.id)
      api("customerOrders")
        .then((r) => {
          if (active) orders(r.orders);
        })
        .catch((e) => {
          if (active) report(e);
        });
    return () => {
      active = false;
    };
  }, [email, current?.id]);
  useEffect(() => {
    if (!action && !busy && current?.id && awaiting(current.status)) {
      const interval = setInterval(() => lookup(current.id, true), 6000);
      return () => clearInterval(interval);
    }
  }, [current?.status, current?.id, busy, action]);
  const r = current?.receipt,
    withdraw = t(
      "Recedere dal contratto qui",
      "在此撤回合同",
      "Withdraw from contract here",
    ),
    unpaid =
      current?.status === "awaiting_approval" ||
      current?.status === "awaiting_payment",
    cancel = unpaid
      ? t("Annulla richiesta", "取消申请", "Cancel request")
      : t("Annulla prenotazione", "取消预约", "Cancel booking");
  return (
    <Modal title={title} close={close}>
      {busy && <Loading />}
      {error && <div className="error">{error}</div>}
      {current && r ? (
        <>
          <button
            className="link flex"
            onClick={() => {
              latest.current++;
              wait(false);
              set(undefined);
              ask("");
              choose("");
            }}
          >
            <ChevronLeft size={16} />
            {title}
          </button>
          <h3 role="status" className="flex accent">
            <CalendarCheck />
            {status(current, t)}
          </h3>
          {current.mode === "demo" && (
            <div className="notice">
              {t(
                "Solo simulazione. Nessuna prenotazione reale o transazione.",
                "仅模拟体验，没有真实预约和交易。",
                "Trial only. No real appointment or transaction.",
              )}
            </div>
          )}
          <b>
            {r.salon} · {r.person}
          </b>
          <span>
            {dateText(current.start, l)} · {r.address}
          </span>
          {r.items.map((x) => (
            <div className="between mini" key={x.id}>
              <span>{serviceLabel(x, l)}</span>
              <b>{priceLabel(x.price, !!x.quote, l)}</b>
            </div>
          ))}
          <Bill
            items={r.items}
            total={r.finalTotal ?? r.total}
            deposit={r.deposit}
            state={current.status}
            t={t}
            l={l}
          />
          {unpaid && !action && (
            <>
              <div className="notice">
                <b>
                  {current.status === "awaiting_approval"
                    ? t(
                        "In attesa, nessun addebito. Risposta entro",
                        "时段已保留，尚未扣款。审批截止",
                        "Slot held at no charge. Review by",
                      )
                    : t(
                        "Paga per confermare entro",
                        "请在此时间前付款以确认预约",
                        "Pay to confirm by",
                      )}{" "}
                  {dateText(current.expires, l)} · Roma
                </b>
                <p>
                  {t(
                    "Alla scadenza l’orario si libera. Controlla qui lo stato della richiesta.",
                    "超时将释放时段。可在「我的预约」查看进度。",
                    "Your slot is released at the deadline. Check My bookings for updates.",
                  )}
                </p>
              </div>
              {current.status === "awaiting_payment" && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => load(all[id], "pay")}
                >
                  {current.mode === "demo"
                    ? t("Simula pagamento", "模拟支付定金", "Simulate deposit")
                    : t("Paga la caparra", "支付定金", "Pay deposit")}{" "}
                  · {money(r.deposit, l)}
                </button>
              )}
              <button
                className="link"
                disabled={busy}
                onClick={() => load(all[id])}
              >
                {t("Aggiorna stato", "刷新状态", "Refresh status")}
              </button>
              <button
                className="outline"
                disabled={busy}
                onClick={() => {
                  latest.current++;
                  ask("cancel");
                }}
              >
                {cancel}
              </button>
            </>
          )}
          {["expired", "rejected", "cancelled"].includes(current.status) && (
            <p>
              {t(
                "Orario liberato. Puoi inviare una nuova richiesta.",
                "时段已释放，可以重新申请预约。",
                "The slot has been released. You can make another request.",
              )}
            </p>
          )}
          {current.status === "confirmed" && (
            <Deadline start={current.start} t={t} l={l} />
          )}
          {all[id] && (
            <div className="notice">
              <b>
                {t(
                  "Codice privato · conservalo",
                  "私密查询码 · 请保存",
                  "Save your private code",
                )}
              </b>
              <button
                className="bare flex code"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(all[id]);
                    copy(true);
                  } catch {
                    window.prompt("Code", all[id]);
                  }
                }}
              >
                {all[id]} <Copy size={16} />
                {copied ? " ✓" : ""}
              </button>
            </div>
          )}
          {current.reason && (
            <p>
              {current.reason === "withdraw"
                ? t("Recesso ricevuto", "已收到撤回申请", "Withdrawal received")
                : t("Aggiornamento", "更新时间", "Updated")}{" "}
              · {dateText(current.changed, l)} · {current.id.slice(0, 8)}
            </p>
          )}
          {action ? (
            <>
              <b>{action === "withdraw" ? withdraw : cancel}</b>
              <span>
                {r.name} · {r.email} · {current.id.slice(0, 8)}
              </span>
              <p>
                {unpaid
                  ? t(
                      "L’orario verrà liberato.",
                      "取消后时段立即释放。",
                      "This will release the slot.",
                    )
                  : action === "cancel" &&
                      cancellationWindow(current.start, now) !== "open"
                    ? t(
                        "Meno di 24 ore. La caparra potrebbe essere trattenuta.",
                        "距预约不足 24 小时，定金可能不予退还。",
                        "Less than 24h left. The deposit may be retained.",
                      )
                    : t(
                        "È previsto il rimborso della caparra.",
                        "将退还定金。",
                        "Your deposit will be refunded.",
                      )}
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => load(all[id], action)}
              >
                {action === "withdraw"
                  ? t("Conferma recesso", "确认撤回", "Confirm withdrawal")
                  : t(
                      "Conferma cancellazione",
                      "确认取消",
                      "Confirm cancellation",
                    )}
              </button>
              <button className="link" onClick={() => ask("")}>
                {t("Indietro", "返回", "Back")}
              </button>
            </>
          ) : (
            current.status === "confirmed" && (
              <>
                {current.start > now && (
                  <button className="outline" onClick={() => ask("cancel")}>
                    {cancel}
                  </button>
                )}
                {now <= current.created + 14 * DAY && (
                  <button className="link" onClick={() => ask("withdraw")}>
                    {withdraw}
                  </button>
                )}
              </>
            )
          )}
          <button className="link" onClick={() => window.print()}>
            {t(
              "Stampa o salva la ricevuta",
              "打印或保存回执",
              "Print or save receipt",
            )}
          </button>
        </>
      ) : (
        !busy && (
          <>
            {email ? (
              <>
                <small>{email}</small>
                {mine.length === 0 && (
                  <p>
                    {t(
                      "Nessuna prenotazione associata.",
                      "这个账号暂无预约。",
                      "No bookings on this account yet.",
                    )}
                  </p>
                )}
                {mine.map((o) => (
                  <button
                    key={o.id}
                    className="outline"
                    onClick={() => load(undefined, "lookup", false, o.id)}
                  >
                    {o.receipt.salon} · {dateText(o.start, l)} · {status(o, t)}
                  </button>
                ))}
              </>
            ) : (
              <button className="primary" onClick={login}>
                {t("Accedi o registrati", "登录 / 注册", "Sign in or register")}
              </button>
            )}
            {!!Object.keys(all).length && (
              <small>
                {t(
                  "Prenotazioni come ospite su questo dispositivo",
                  "本设备的游客预约",
                  "Guest bookings on this device",
                )}
              </small>
            )}
            {Object.keys(all)
              .reverse()
              .map((v) => (
                <button
                  key={v}
                  className="outline"
                  onClick={() => load(all[v])}
                >
                  {t("Prenotazione", "预约", "Booking")} #{v.slice(0, 8)}
                </button>
              ))}
            <label>
              {t(
                "Codice privato della prenotazione",
                "预约私密查询码",
                "Private booking code",
              )}
              <input value={code} onChange={(e) => enter(e.target.value)} />
            </label>
            <button
              className="primary"
              disabled={!code.trim()}
              onClick={() => load(code)}
            >
              {t("Trova prenotazione", "查询预约", "Find booking")}
            </button>
          </>
        )
      )}
    </Modal>
  );
}
