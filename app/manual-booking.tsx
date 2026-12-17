"use client";
import React, { useState } from "react";
import {
  type Shop,
  type Order,
  type T,
  type Lang,
  type Staff,
  type Service,
  capable,
  manualSlots,
  lengthFor,
  serviceLabel,
  priceLabel,
  dateText,
  calendarVisit,
  MIN,
  ymd,
} from "./model";
import { Modal, errorText } from "./ui";

export type Opening = { date: string; staff: string; start: number };
export type ManualInput = Opening & {
  source: "phone" | "walkin";
  name: string;
  phone: string;
  notes: string;
  shop: string;
  revision: number;
  lang: Lang;
  items: string[];
};
export const sourceText = (source: ManualInput["source"], t: T) =>
  source === "walkin"
    ? t("In salone", "到店", "Walk-in")
    : t("Telefono", "电话", "Phone");

export function eligibleServices(shop: Shop, p: Staff) {
  return shop.services.filter((s) => capable(p, [s]));
}

export function ManualBooking({
  shop,
  orders,
  opening,
  now,
  l,
  t,
  save,
  close,
  example,
}: {
  shop: Shop;
  orders: Order[];
  opening: Opening;
  now: number;
  l: Lang;
  t: T;
  save: (v: ManualInput) => Promise<void>;
  close: () => void;
  example?: boolean;
}) {
  const p = shop.team.find((person) => person.id === opening.staff)!;
  const services = eligibleServices(shop, p);
  const busy = orders.filter(
    (o) =>
      o.staff === p.id &&
      calendarVisit(shop, o, now) &&
      ymd(o.start) === opening.date,
  );
  const times = (items: Service[]) =>
    manualSlots(shop, items, opening.date, p.id, busy, now);
  const [source, choose] = useState<ManualInput["source"]>("walkin");
  const [start, move] = useState(opening.start);
  const [ids, pick] = useState<string[]>(() => {
    const first = services.find((s) =>
      times([s]).some((slot) => slot.ms === opening.start),
    );
    return first ? [first.id] : [];
  });
  const [name, identify] = useState(example ? "Demo" : "");
  const [phone, contact] = useState("");
  const [notes, note] = useState("");
  const [pending, wait] = useState(false),
    [error, fail] = useState("");
  const items = services.filter((s) => ids.includes(s.id));
  const slots = times(items);
  const selected = slots.find((x) => x.ms === start);
  const total = items.reduce((sum, s) => sum + s.price, 0);
  const variable = items.some((s) => s.quote);
  const time = (ms: number) =>
    dateText(ms, l, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const title = t("Nuovo appuntamento", "新增预约", "New booking");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !selected || !name.trim()) return;
    wait(true);
    fail("");
    try {
      await save({
        ...opening,
        shop: shop.id,
        revision: shop.revision,
        start,
        source,
        name: name.trim(),
        phone,
        notes,
        items: ids,
        lang: l,
      });
    } catch (e) {
      fail(errorText(e, t));
      wait(false);
    }
  }
  return (
    <Modal
      title={title}
      close={() => {
        if (!pending) close();
      }}
    >
      <form className="manualForm stack" onSubmit={submit}>
        <strong>
          {p.name} ·{" "}
          {dateText(opening.start, l, {
            weekday: "short",
            day: "numeric",
            month: "short",
          })}{" "}
          · {t("Roma", "罗马时间", "Rome")}
        </strong>
        <div className="viewSwitch">
          {(["walkin", "phone"] as const).map((s) => (
            <button
              type="button"
              key={s}
              aria-pressed={source === s}
              onClick={() => choose(s)}
            >
              {sourceText(s, t)}
            </button>
          ))}
        </div>
        {!shop.live && (
          <small>
            {example
              ? t(
                  "Solo esempio. I dati si cancellano ricaricando la pagina.",
                  "仅供体验，刷新页面后清空。",
                  "Sample only. Reload to clear.",
                )
              : t(
                  "Prova. Usa un nome inventato. Non inserire dati personali.",
                  "试约请用虚构称呼，勿填真实个人信息。",
                  "Trial. Use a fictional name without personal data.",
                )}
          </small>
        )}
        <label>
          {t("Nome cliente", "顾客称呼", "Customer name")}
          <input
            autoComplete="off"
            required
            maxLength={80}
            value={name}
            onChange={(e) => identify(e.target.value)}
          />
        </label>
        {shop.live && (
          <label>
            {t("Telefono (facoltativo)", "电话（选填）", "Phone (optional)")}
            <input
              type="tel"
              autoComplete="off"
              maxLength={30}
              value={phone}
              onChange={(e) => contact(e.target.value)}
            />
          </label>
        )}
        {Array.from(
          { length: ids.length + (ids.length < services.length ? 1 : 0) },
          (_, i) => (
            <label key={i}>
              {i === 0
                ? t("Servizio", "服务项目", "Service")
                : ids[i]
                  ? t("Servizio aggiuntivo", "附加项目", "Extra service")
                  : t("Aggiungi servizio", "添加项目", "Add service")}
              <select
                value={ids[i] || ""}
                required={i === 0}
                onChange={(e) => {
                  const updated = [...ids];
                  updated[i] = e.target.value;
                  pick(updated.filter(Boolean));
                }}
              >
                <option value="">
                  {ids[i]
                    ? t("Rimuovi", "移除", "Remove")
                    : t("Scegli servizio…", "选择项目…", "Select service…")}
                </option>
                {services
                  .filter((s) => s.id === ids[i] || !ids.includes(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {serviceLabel(s, l)} · {lengthFor(p, [s])} min ·{" "}
                      {priceLabel(s.price, !!s.quote, l)}
                    </option>
                  ))}
              </select>
            </label>
          ),
        )}
        <label>
          {t("Orario", "预约时间", "Time")}
          <select
            required
            value={selected ? String(start) : ""}
            onChange={(e) => move(Number(e.target.value))}
          >
            {!selected && (
              <option value="">
                {t(
                  "Scegli un altro orario",
                  "请另选时间",
                  "Select another time",
                )}
              </option>
            )}
            {slots.map((x) => (
              <option key={x.ms} value={x.ms}>
                {x.label} – {time(x.ms + x.mins * MIN)}
              </option>
            ))}
          </select>
        </label>
        {!selected && (
          <small role="alert">
            {t(
              "La durata non è disponibile a quest’ora. Cambia servizio o orario.",
              "这个时段已被占用或时长不足，请换项目或时间。",
              "This time is unavailable or too short. Change the time or service.",
            )}
          </small>
        )}
        {shop.live && (
          <label>
            {t("Note", "备注", "Notes")}
            <textarea
              maxLength={500}
              value={notes}
              onChange={(e) => note(e.target.value)}
            />
          </label>
        )}
        <div className="notice stack">
          <strong>
            {priceLabel(total, variable, l)} · {lengthFor(p, items)} min
          </strong>
          <small>
            {t(
              "Conferma diretta, senza caparra. Pagamento in salone.",
              "直接确认，不收定金，到店付款。",
              "Confirm directly without a deposit. Pay in salon.",
            )}{" "}
            {variable &&
              t(
                "Prezzo finale da concordare in salone.",
                "最终价格到店面议。",
                "Agree final price in person.",
              )}
          </small>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="primary"
          disabled={!selected || !name.trim() || pending}
        >
          {example
            ? t("Aggiungi all’esempio", "添加到示例", "Add to sample")
            : t("Conferma appuntamento", "确认预约", "Confirm booking")}
        </button>
      </form>
    </Modal>
  );
}
