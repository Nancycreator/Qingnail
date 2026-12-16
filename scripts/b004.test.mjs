import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as model from "../app/model.ts";

const endpoint = `http://127.0.0.1:${Number(process.env.QING_TEST_PORT || 5173)}/api`;
async function request(op, body = {}, cookie = "") {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ op, ...body }),
    redirect: "error",
  });
  const result = await response.json();
  if (response.ok) assert.equal(result.error, undefined);
  return {
    ...result,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

test("B-004: all eight variable prices use the lower amount, including the legacy pedicure", async () => {
  const { shop } = await request("shop");
  const prices = shop.services
    .filter((x) => x.quote)
    .map((x) => [x.id, x.price]);
  assert.deepEqual(prices, [
    ["s3", 1000],
    ["s5", 5500],
    ["s7", 2000],
    ["s8", 3000],
    ["s10", 2500],
    ["s15", 500],
    ["s22", 1500],
    ["s31", 6000],
  ]);
});

test("B-004: fixed, range and from services book together at minimum, with server-checked deposit", async () => {
  const { shop, now } = await request("shop");
  assert.equal(shop.live, false);
  const items = shop.services.filter((x) => ["s0", "s3", "s5"].includes(x.id));
  const date = model.plusDay(
    model.ymd(now),
    15 - model.weekday(model.ymd(now)),
  );
  const slot = model.slotsFor(shop, items, date, "giulia", [], now)[0];
  const body = {
    items: items.map((x) => x.id),
    staff: slot.person.id,
    date,
    start: slot.ms,
    revision: shop.revision,
    policy: model.policyVersion,
    lang: "zh",
    early: true,
    accept: true,
  };
  const result = await request("book", { ...body, deposit: 2000 });
  assert.ok(result.order, result.error);
  const { order } = await request("lookup", { code: result.code });
  assert.equal(order.receipt.total, 7700);
  assert.equal(order.receipt.deposit, 2000);
  assert.deepEqual(
    order.receipt.items.map((x) => x.quote),
    ["", "€10–15", "da €55"],
  );
  assert.ok(order.receipt.items.every((x) => !x.note));
  assert.equal(
    (await request("cancel", { code: result.code })).order.status,
    "cancelled",
  );
  assert.equal(
    (await request("book", { ...body, deposit: 1924 })).error,
    "stripe",
  );
});

test("B-004: merchant minimum survives reload and cannot leak a private note", async () => {
  const { cookie } = await request("register", {
    name: "B-004",
    person: "Giulia",
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  });
  const { shop } = await request("account", {}, cookie);
  const sample = (await request("shop")).shop.services[0];
  shop.services = [
    { ...sample, price: 1250, quote: "da €12.5", note: "internal" },
  ];
  const saved = await request("save", { data: shop }, cookie);
  assert.equal(saved.shop.services[0].note, "internal");
  const { shop: publicShop } = await request("shop", { shop: shop.id });
  assert.equal(publicShop.services[0].price, 1250);
  assert.equal(publicShop.services[0].note, "");
  assert.equal(publicShop.services[0].quote, "da €12.5");
  shop.revision = saved.shop.revision;
  shop.team[0].away = ["2027-02-29"];
  assert.equal(
    (await request("save", { data: shop }, cookie)).error,
    "invalid",
  );
});

test("B-004: no scheduled day does not jump to the end of the booking window", () => {
  const today = "2026-12-16";
  assert.equal(
    model.firstScheduledDay(today, 60, () => false),
    today,
  );
  const last = model.plusDay(today, 60);
  assert.equal(
    model.firstScheduledDay(today, 60, (d) => d === last),
    last,
  );
  assert.equal(
    model.firstScheduledDay(today, 6, (d) => d === model.plusDay(today, 2)),
    model.plusDay(today, 2),
  );
});

test("B-004: only the original Qing Nail surcharge is excluded from the minimum", () => {
  const legacy = { id: "s10", price: 2800, quote: "€25 + 3?" };
  const normalize = (service, id = "qing-nail") =>
    model.bookingService(id, service);
  assert.equal(normalize(legacy).price, 2500);
  assert.equal(normalize(legacy, "other-shop").price, 2800);
  assert.equal(normalize({ ...legacy, price: 3200 }).price, 3200);
  assert.equal(normalize({ ...legacy, quote: "" }).price, 2800);
});

test("B-004: OCR keeps minimums, decimal commas and surcharges separate", async () => {
  const { parsePriceLine } = await import("../app/menu-price.ts");
  for (const [line, name, price, quote] of [
    ["Pedicure curativo €25 + 3?", "Pedicure curativo", 2500, "da €25"],
    ["Manicure + smalto €18", "Manicure + smalto", 1800, ""],
    ["Lash extensions from €60", "Lash extensions", 6000, "da €60"],
    ["Rimozione da €10,50 – €15", "Rimozione", 1050, "€10.5–15"],
    ["修眉 5至8欧", "修眉", 500, "€5–8"],
    ["凝胶延长 55欧起", "凝胶延长", 5500, "da €55"],
    ["Massaggio 30 min €25", "Massaggio 30 min", 2500, ""],
  ]) {
    const row = parsePriceLine(line);
    assert.deepEqual(
      [row?.name, row?.price, row?.quote],
      [name, price, quote],
      line,
    );
  }
  assert.equal(parsePriceLine("Supplemento + €3"), null);
  assert.equal(parsePriceLine("Manicure $40"), null);
});

test("B-004: the 24-hour cancellation cutoff is inclusive and uses elapsed time", () => {
  const start = Date.parse("2027-03-28T07:00:00Z");
  assert.equal(model.cancellationWindow(start, start - model.DAY), "open");
  assert.equal(model.cancellationWindow(start, start - model.DAY + 1), "late");
  assert.equal(model.cancellationWindow(start, start), "past");
});

test("B-004: range limits and localized minimums stay consistent with the numeric price", () => {
  assert.equal(model.rangeLimit({ price: 1250, quote: "€12,50–15" }), 1500);
  assert.equal(model.validRange({ price: 1250, quote: "€12.5–12" }), false);
  assert.equal(model.rangeLimit({ price: 1300, quote: "€12.5–15" }), undefined);
  for (const [lang, prefix, suffix] of [
    ["zh", "", " 起"],
    ["it", "da ", ""],
    ["en", "from ", ""],
  ]) {
    const fixed = model.money(1250, lang);
    assert.equal(model.priceLabel(1250, false, lang), fixed);
    assert.equal(model.priceLabel(1250, true, lang), prefix + fixed + suffix);
  }
});
