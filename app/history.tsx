"use client";
import React, { useEffect, useState } from "react";
import {
  type T,
  type Lang,
  type Order,
  priceLabel,
  cancellationWindow,
  DAY,
  dateText,
  serviceLabel,
} from "./model";
import { api, Bill, Deadline, Modal, errorText, Loading } from "./ui";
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
  close,
  title,
  t,
  l,
}: {
  initial: string;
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
  const all = read(),
    now = Date.now();
  async function load(secret: string, op = "lookup", bg = false) {
    if (!bg) wait(true);
    err("");
    try {
      const r = await api(op, { code: secret.trim() });
      remember(r.order.id, secret.trim());
      choose(r.order.id);
      set(r.order);
      ask("");
      enter("");
    } catch (e) {
      err(errorText(e, t));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (initial && all[initial]) load(all[initial]);
  }, [initial]);
  useEffect(() => {
    if (current?.status === "pending") {
      const interval = setInterval(
        () => load(all[current.id], "lookup", true),
        4000,
      );
      return () => clearInterval(interval);
    }
  }, [current?.status]);
  const r = current?.receipt,
    withdraw = t(
      "Recedere dal contratto qui",
      "在此撤回合同",
      "Withdraw from contract here",
    ),
    cancel = t("Annulla prenotazione", "取消预约", "Cancel booking");
  return (
    <Modal title={title} close={close}>
      {busy && <Loading />}
      {error && <div className="error">{error}</div>}
      {current && r ? (
        <>
          <button
            className="link flex"
            onClick={() => {
              set(undefined);
              ask("");
              choose("");
            }}
          >
            <ChevronLeft size={16} />
            {title}
          </button>
          <h3 className="flex accent">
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
          <Bill items={r.items} total={r.total} t={t} l={l} />
          {current.status === "confirmed" && (
            <Deadline start={current.start} t={t} l={l} />
          )}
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
                {action === "cancel" &&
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
