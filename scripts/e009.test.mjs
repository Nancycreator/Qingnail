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

import { DatabaseSync } from "node:sqlite";
import { globSync } from "node:fs";
import { join, basename } from "node:path";

test("E-009: page through older visits, exclude trial data and rebook from the current menu", async () => {
  const dir = process.env.QING_TEST_STATE;
  assert.ok(dir && basename(dir).startsWith("qing-test-"));
  const file = globSync("**/*.sqlite", { cwd: dir }).find((name) =>
    /^[a-f0-9]{64}\.sqlite$/.test(basename(name)),
  );
  assert.ok(file);
  const { cookie } = await request("register", {
    name: "Archive",
    person: "Giulia",
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  });
  const { shop } = await request("account", {}, cookie);
  const { shop: seed, now } = await request("shop");
  const item = seed.services[0];
  shop.services = [{ ...item, price: 5300 }];
  shop.live = true;
  delete shop.autoApprove;
  const prior = {
    name: "Test A",
    phone: "+39 000 111-2222",
    person: "Giulia",
    items: [item],
    notes: "hidden",
    email: "private@example.test",
    total: item.price,
    deposit: 500,
    lang: "it",
  };
  const db = new DatabaseSync(join(dir, file));
  try {
    db.prepare("UPDATE shops SET profile=? WHERE id=?").run(
      JSON.stringify(shop),
      shop.id,
    );
    const add = db.prepare(
      "INSERT INTO bookings(id,digest,shop,staff,start,end,created,expires,mode,status,receipt,changed) VALUES (?,?,?,?,?,?,?,0,?,'completed',?,?)",
    );
    for (let i = 0; i < 103; i++) {
      const start = now - (i + 100) * m.DAY;
      add.run(
        randomUUID(),
        randomUUID(),
        shop.id,
        shop.team[0].id,
        start,
        start + 30 * m.MIN,
        now,
        i === 0 ? "demo" : "stripe",
        JSON.stringify(prior),
        now,
      );
    }
  } finally {
    db.close();
  }
  assert.equal(
    (await request("shop", { shop: shop.id })).shop.autoApprove,
    true,
  );
  const page = await request("clientHistory", {}, cookie);
  assert.equal(page.orders.length, 100);
  assert.ok(page.more);
  const { created, id } = page.orders.at(-1);
  const tail = await request(
    "clientHistory",
    { cursor: { created, id } },
    cookie,
  );
  assert.equal(tail.orders.length, 2);
  assert.equal(tail.more, false);
  const rows = page.orders.concat(tail.orders);
  assert.equal(new Set(rows.map((o) => o.id)).size, 102);
  assert.ok(
    rows.every(
      (o) => o.mode === "stripe" && !o.receipt.email && !o.receipt.notes,
    ),
  );
  const [profile] = m.clientProfiles(rows, shop);
  assert.equal(profile.visits, 102);
  assert.equal(profile.spend, 102 * item.price);
  assert.ok(m.clientMatches(profile, "1112222"));
  const date = plusDay(ymd(now), 15 - weekday(ymd(now)));
  const slot = slotsFor(shop, shop.services, date, "", [], now)[0];
  const input = {
    repeatOf: id,
    name: "Different",
    phone: "1234567",
    source: "phone",
    shop: shop.id,
    revision: shop.revision,
    date,
    staff: slot.person.id,
    start: slot.ms,
    items: [item.id],
    lang: "it",
  };
  const result = await request("manualBook", input, cookie);
  assert.ok(result.orders, result.error);
  const [repeat] = result.orders;
  assert.equal(repeat.receipt.name, prior.name);
  assert.equal(repeat.receipt.phone, prior.phone);
  assert.equal(repeat.receipt.total, 5300);
  assert.equal(repeat.receipt.deposit, 0);
  assert.equal(repeat.receipt.notes, "");
  assert.equal((await request("manualBook", input, cookie)).error, "conflict");
});
