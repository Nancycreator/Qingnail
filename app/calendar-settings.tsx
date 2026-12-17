"use client";
import React, { useEffect, useState } from "react";
import { type T, type Lang, type Order, ymd, plusDay, dateText } from "./model";
import { api, errorText, Loading, Modal } from "./ui";
import { CalendarDays } from "lucide-react";

export type CalendarInfo = {
  configured: boolean;
  status: "disconnected" | "connected" | "reconnect";
  pending: number;
};
export function CalendarSettings({
  info,
  t,
  pending,
  dirty,
  call,
  notice,
  manual,
}: {
  info: CalendarInfo;
  t: T;
  pending: boolean;
  dirty: boolean;
  call: (op: string) => Promise<void>;
  notice: string;
  manual: boolean;
}) {
  const [confirm, ask] = useState(false);
  const connected = info.status === "connected",
    reconnect = info.status === "reconnect";
  const unlink = t("Disconnetti", "断开连接", "Disconnect");
  return (
    <section id="google-calendar" className="stack">
      <h3 className="flex">
        <CalendarDays size={20} />
        Google Calendar
      </h3>
      <div className="notice stack">
        <strong role="status">
          {!info.configured
            ? t("Configurazione richiesta", "等待服务器配置", "Setup required")
            : connected
              ? t(
                  "Calendario principale collegato",
                  "已连接主日历",
                  "Primary calendar connected",
                )
              : reconnect
                ? t(
                    "Autorizza di nuovo il tuo account",
                    "授权已失效，请重新连接原账号",
                    "Reconnect your original account",
                  )
                : t("Non collegato", "未连接", "Not connected")}
        </strong>
        <p>
          {t(
            "Sincronizza gli appuntamenti confermati dopo il pagamento, incluse le modifiche e le cancellazioni. Le prove sono escluse.",
            "顾客付定金后，已确认的预约会写入商家主日历。改期更新原事件，取消则移除。试约不会写入。",
            "Paid bookings sync to your primary calendar. Rescheduling updates the event and cancellation removes it. Demo bookings stay off your calendar.",
          )}
        </p>
        {!info.configured && (
          <small>
            {t(
              "Configura OAuth di Google sul server per attivare il collegamento.",
              "请在服务器配置 Google OAuth 后连接。",
              "Configure Google OAuth on the server to enable connection.",
            )}
          </small>
        )}
        {notice === "retry" && connected && info.pending === 0 && (
          <p role="status">
            {t("Tutto sincronizzato.", "同步完成。", "All changes synced.")}
          </p>
        )}
        {notice === "error" && (
          <p role="alert">
            {t(
              "Collegamento non riuscito. Riprova con lo stesso account Google.",
              "连接失败，请用原 Google 账号重试。",
              "Connection failed. Retry with the original Google account.",
            )}
          </p>
        )}
        {manual && (
          <p role="alert">
            {t(
              "Verifica la revoca nelle impostazioni del tuo account Google.",
              "请在 Google 账号设置中检查是否已撤销授权。",
              "Check that access was revoked in your Google account settings.",
            )}
          </p>
        )}
        {info.pending > 0 && (
          <b>
            {t("Da sincronizzare", "待同步", "Pending sync")} · {info.pending}
          </b>
        )}
      </div>
      {!connected && (
        <small>
          {t(
            "Al collegamento, includiamo anche gli appuntamenti futuri già pagati. Gestisci le modifiche qui, non su Google.",
            "连接后也会补同步未来已付定金的预约。请在商家中心改期或取消，Google 端修改不会回传。",
            "Connecting also syncs upcoming paid bookings. Make changes here. Edits in Google do not sync back.",
          )}
        </small>
      )}
      {dirty && (
        <small>
          {t(
            "Salva le modifiche prima di procedere.",
            "请先保存店铺设置。",
            "Save your changes first.",
          )}
        </small>
      )}
      <div className="flex wrap">
        {!connected && (
          <button
            className="outline"
            disabled={!info.configured || pending || dirty}
            onClick={() => call("calendarConnect")}
          >
            {t(
              "Collega Google Calendar",
              "连接 Google 日历",
              "Connect Google Calendar",
            )}
          </button>
        )}
        {connected && (
          <button
            className="outline"
            disabled={!info.configured || pending || dirty}
            onClick={() => call("calendarRetry")}
          >
            {t("Sincronizza ora", "立即同步", "Sync now")}
          </button>
        )}
        {(connected || reconnect) && (
          <button
            className="link"
            disabled={pending || dirty}
            onClick={() => ask(true)}
          >
            {unlink}
          </button>
        )}
      </div>
      {confirm && (
        <Modal title={unlink} close={() => ask(false)}>
          <p>
            {t(
              "Gli eventi esistenti restano nel calendario e non saranno aggiornati finché non ricolleghi lo stesso account.",
              "断开后已有事件会保留，直到重新连接原账号才会继续同步改期和取消。",
              "Existing events remain on your calendar. Changes and cancellations resume when you reconnect the same account.",
            )}
          </p>
          <button
            className="primary"
            disabled={pending}
            onClick={() => {
              ask(false);
              call("calendarDisconnect");
            }}
          >
            {unlink}
          </button>
        </Modal>
      )}
    </section>
  );
}

export function Reschedule({
  o,
  t,
  l,
  pending,
  submit,
}: {
  o: Order;
  t: T;
  l: Lang;
  pending: boolean;
  submit: (data: object) => void;
}) {
  const [date, day] = useState(ymd(o.start)),
    [start, pick] = useState(0),
    [error, err] = useState("");
  const [result, set] = useState<{
    times: { ms: number; label: string }[];
    rev: number;
  }>();
  const today = ymd(Date.now());
  useEffect(() => {
    let active = true;
    if (date && date >= today && date <= plusDay(today, 60)) {
      api("moveOptions", { id: o.id, date })
        .then((a) => {
          if (active) set(a);
        })
        .catch((e) => {
          if (active) err(errorText(e, t));
        });
    }
    return () => {
      active = false;
    };
  }, [o.id, date, today]);
  return (
    <>
      <p>
        {o.receipt.person} ·{" "}
        {o.receipt.source
          ? t(
              "Concorda il nuovo orario con il cliente.",
              "请先与顾客确认新时间。",
              "Agree the new time with the customer first.",
            )
          : t(
              "Caparra invariata. Concorda il nuovo orario con il cliente.",
              "已付定金不变。请先与顾客确认新时间。",
              "The deposit stays the same. Agree the new time with the customer first.",
            )}
      </p>
      <label>
        {t("Nuova data", "新日期", "New date")} ·{" "}
        {t("Roma", "罗马时间", "Rome")}
        <input
          type="date"
          min={today}
          max={plusDay(today, 60)}
          value={date}
          onChange={(e) => {
            day(e.target.value);
            pick(0);
            set(undefined);
            err("");
          }}
        />
      </label>
      {error ? (
        <div className="error">{error}</div>
      ) : !date || date < today || date > plusDay(today, 60) ? (
        <p>
          {t(
            "Scegli una data nei prossimi 60 giorni.",
            "请选择未来 60 天内的日期。",
            "Choose a date in the next 60 days.",
          )}
        </p>
      ) : !result ? (
        <Loading />
      ) : !result.times.length ? (
        <p>
          {t(
            "Nessun orario disponibile. Prova un altro giorno.",
            "当天没有可改约时段，请另选日期。",
            "No times available. Try another date.",
          )}
        </p>
      ) : (
        <div className="times">
          {result.times.map((x) => (
            <button
              key={x.ms}
              aria-pressed={x.ms === start}
              className={x.ms === start ? "on" : ""}
              onClick={() => pick(x.ms)}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
      {start > 0 && (
        <strong>
          {t("Nuovo orario", "改至", "New time")} · {dateText(start, l)}
        </strong>
      )}
      <button
        className="primary"
        disabled={pending || !result || !start}
        onClick={() =>
          submit({
            id: o.id,
            action: "reschedule",
            date,
            start,
            previousStart: o.start,
            revision: result?.rev,
          })
        }
      >
        {t("Conferma spostamento", "确认改期", "Confirm reschedule")}
      </button>
    </>
  );
}
