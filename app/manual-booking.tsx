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
  plusDay,
} from "./model";
import { Modal, errorText } from "./ui";

export type Opening = { date: string; staff: string; start: number };
export type ManualInput = Opening & {
  repeatOf?: string;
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
  opening: initial,
  repeat,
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
  repeat?: Order;
  now: number;
  l: Lang;
  t: T;
  save: (v: ManualInput) => Promise<void>;
  close: () => void;
  example?: boolean;
}) {
  const [opening, change] = useState(initial);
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
    if (repeat)
      return repeat.receipt.items
        .map((i) => i.id)
        .filter((id) => services.some((s) => s.id === id));
    const first = services.find((s) =>
      times([s]).some((slot) => slot.ms === opening.start),
    );
    return first ? [first.id] : [];
  });
  const [name, identify] = useState(
    repeat?.receipt.name ?? (example ? "Demo" : ""),
  );
  const [phone, contact] = useState(
    shop.live ? (repeat?.receipt.phone ?? "") : "",
  );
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
  const title = repeat
    ? t("Prenota di nuovo", "再次预约", "Book again")
    : t("Nuovo appuntamento", "新增预约", "New booking");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !selected || !name.trim()) return;
    wait(true);
    fail("");
    try {
      await save({
        ...opening,
        repeatOf: repeat?.id,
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
        {repeat ? (
          <>
            <div className="fields repeatFields">
              <label>
                {t("Data · Roma", "日期 · 罗马时间", "Date · Rome")}
                <input
                  type="date"
                  min={ymd(now)}
                  max={plusDay(ymd(now), 60)}
                  required
                  value={opening.date}
                  onChange={(e) => {
                    if (e.target.value) {
                      change({ ...opening, date: e.target.value });
                      move(0);
                    }
                  }}
                />
              </label>
              <label>
                {t("Professionista", "美甲师", "Professional")}
                <select
                  value={opening.staff}
                  onChange={(e) => {
                    const next = shop.team.find(
                      (person) => person.id === e.target.value,
                    )!;
                    const can = eligibleServices(shop, next);
                    pick(ids.filter((id) => can.some((s) => s.id === id)));
                    change({ ...opening, staff: next.id });
                    move(0);
                  }}
                >
                  {shop.team.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {repeat.receipt.items.some(
              (i) => !services.some((s) => s.id === i.id),
            ) && (
              <small role="status">
                {t(
                  "Alcuni servizi precedenti non sono disponibili. Controlla il listino attuale.",
                  "部分原项目已下架或该员工无法提供，请按现价重新选项目。",
                  "Some previous services are unavailable. Review the current menu.",
                )}
              </small>
            )}
          </>
        ) : (
          <strong>
            {p.name} ·{" "}
            {dateText(opening.start, l, {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}{" "}
            · {t("Roma", "罗马时间", "Rome")}
          </strong>
        )}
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
            readOnly={!!repeat}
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
              readOnly={!!repeat}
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
                {repeat && slots.length
                  ? t("Scegli orario", "选择时间", "Choose time")
                  : t(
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
        {!selected && (!repeat || !slots.length) && (
          <small role="alert">
            {t(
              "Nessun orario disponibile. Cambia data, servizio o orario.",
              "当前无合适空档，请换日期、项目或时间。",
              "No matching slot. Change date, service or time.",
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
