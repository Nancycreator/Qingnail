import test from "node:test";
import * as m from "../app/model.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  policyVersion,
  slotsFor,
  ymd,
  plusDay,
  weekday,
} from "../app/model.ts";

const endpoint =
  "http://127.0.0.1:" + Number(process.env.QING_TEST_PORT || 5173) + "/api";
async function request(op, body = {}, cookie = "") {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ op, ...body }),
    redirect: "error",
  });
  const header = res.headers.get("set-cookie");
  return { ...(await res.json()), header, cookie: header?.split(";")[0] };
}

test("E-009: separate namesakes, normalize phones, count final sales and preferences only once", () => {
  const shop = { id: "test", live: true };
  const order = (id, status, phone, extras = {}) => ({
    id,
    shop: shop.id,
    mode: "stripe",
    staff: "g",
    start: Number(id),
    status,
    receipt: {
      name: "Élisa B.",
      phone,
      person: "Giulia",
      items: [{ id: "s1" }],
      total: 5300,
      deposit: 1500,
      ...extras,
    },
  });
  const a = order("1", "completed", "+39 333 123-4567", { finalTotal: 6000 });
  const all = [
    a,
    order("2", "completed", "0039 3331234567", { name: "Elisa B." }),
    ...[
      "cancelled",
      "confirmed",
      "refunded",
      "awaiting_payment",
      "rejected",
    ].map((s, i) =>
      order(String(i + 3), s, "3331234567", { items: [{ id: "s2" }] }),
    ),
    order("8", "completed", "3339990000"),
    order("9", "completed", ""),
    order("10", "completed", ""),
    { ...a, shop: "other" },
    { ...a, mode: "demo" },
  ];
  const profiles = m.clientProfiles(all, shop);
  assert.equal(profiles.length, 4);
  assert.equal(profiles.filter((p) => m.clientMatches(p, "elisa")).length, 4);
  for (const term of [
    "4567",
    "333 123",
    "0039 3331234567",
    "+39 (333) 1234567",
  ]) {
    const hits = profiles.filter((p) => m.clientMatches(p, term));
    assert.equal(hits.length, 1);
    const [p] = hits;
    assert.equal(p.visits, 2);
    assert.equal(p.spend, 11300);
    assert.equal(p.history.length, 7);
    assert.equal(p.services.length, 1);
    assert.equal(p.services[0].count, 2);
    assert.equal(p.services[0].item.id, "s1");
    assert.equal(p.person, "Giulia");
    assert.equal(p.repeat.id, "2");
  }
});

test("E-009: direct trial checkout, private history and same-shop repeat only", async () => {
  const register = async () =>
    (
      await request("register", {
        name: "Studio",
        person: "Giulia",
        email: randomUUID() + "@example.test",
        password: randomUUID(),
      })
    ).cookie;
  const owner = await register(),
    other = await register();
  const { shop: data } = await request("account", {}, owner);
  const { shop: seed, now } = await request("shop");
  data.services = seed.services.slice(0, 1);
  const { shop } = await request("save", { data }, owner);
  assert.equal(shop.autoApprove, true);
  const date = plusDay(ymd(now), 15 - weekday(ymd(now)));
  const slots = slotsFor(shop, shop.services, date, "", [], now);
  const body = {
    shop: shop.id,
    date,
    start: slots[0].ms,
    staff: slots[0].person.id,
    items: [shop.services[0].id],
    revision: shop.revision,
    lang: "it",
    name: "Guest",
    phone: "12345678",
    deposit: m.depositFor(shop.services[0].price),
    accept: true,
    early: true,
    policy: policyVersion,
    checkout: true,
  };
  const booked = await request("book", body);
  assert.equal(booked.order.status, "confirmed");
  assert.equal(booked.url, undefined);
  assert.equal((await request("book", body)).error, "conflict");
  assert.equal((await request("clientHistory")).error, "auth");
  assert.deepEqual(
    (await request("clientHistory", { shop: shop.id }, other)).orders,
    [],
  );
  const repeat = {
    ...body,
    start: slots.at(-1).ms,
    source: "phone",
    repeatOf: booked.order.id,
  };
  assert.ok(
    (await request("manualBook", { ...repeat, repeatOf: randomUUID() }, owner))
      .error,
  );
  const { shop: otherShop } = await request("account", {}, other);
  assert.ok(
    (
      await request(
        "manualBook",
        { ...repeat, shop: otherShop.id, revision: otherShop.revision },
        other,
      )
    ).error,
  );
  const result = await request("manualBook", repeat, owner);
  assert.equal(result.error, undefined);
  const { orders, more } = await request("clientHistory", {}, owner);
  assert.equal(orders.length, 2);
  assert.equal(more, false);
  const recent = orders[0];
  assert.equal(recent.receipt.deposit, 0);
  assert.equal(recent.receipt.name, "Demo");
  assert.equal(recent.receipt.phone, "");
  assert.equal(m.clientProfiles(orders, shop).length, 1);
  assert.ok(!JSON.stringify(orders).includes("12345678"));
  assert.ok(
    orders.every((o) => !("digest" in o || "customer" in o || "payment" in o)),
  );
});
