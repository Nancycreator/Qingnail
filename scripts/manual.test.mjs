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

test("E-007: Monday to Sunday in Rome, including both DST changes", () => {
  for (const sun of ["2027-03-28", "2027-10-31"]) {
    const week = m.calendarWeek(sun);
    assert.deepEqual(week.map(weekday), [1, 2, 3, 4, 5, 6, 0]);
    assert.equal(week[6], sun);
    assert.deepEqual(m.calendarWeek(week[0]), week);
  }
});
test("E-007: walk-ins can use the current quarter, never past quarters, time off or busy time", () => {
  const date = "2027-03-28",
    at = (n) => m.atRome(date, n);
  const staff = {
    id: "g",
    days: [0],
    time: {},
    away: [],
    hours: { 0: { open: 540, close: 660 } },
  };
  const shop = { team: [staff] },
    items = [{ id: "s", mins: 30 }];
  const busy = [{ staff: "g", start: at(600), end: at(630) }];
  const args = [shop, items, date, "g", busy, at(568)];
  assert.equal(slotsFor(...args).length, 1);
  assert.deepEqual(
    m.manualSlots(...args).map((x) => x.label),
    ["09:15", "09:30", "10:30"],
  );
  staff.away = [date];
  assert.equal(m.manualSlots(...args).length, 0);
  staff.away = [];
  staff.time.s = 0;
  assert.equal(m.manualSlots(...args).length, 0);
});
test("E-007: manual confirmation, atomic occupancy, reschedule and cancellation without a refund", async () => {
  const register = async () =>
    (
      await request("register", {
        name: "Studio",
        person: "Giulia",
        email: randomUUID() + "@example.test",
        password: randomUUID(),
      })
    ).cookie;
  const cookie = await register(),
    other = await register();
  const { shop: data } = await request("account", {}, cookie);
  const { shop: seed, now } = await request("shop");
  const date = plusDay(ymd(now), 15 - weekday(ymd(now)));
  data.services = seed.services.slice(0, 2);
  data.team[0].away = [plusDay(date, 1)];
  data.autoApprove = false;
  const { shop } = await request("save", { data }, cookie);
  const slot = slotsFor(shop, shop.services, date, "", [], now)[0];
  const input = {
    shop: shop.id,
    date,
    start: slot.ms,
    staff: slot.person.id,
    items: shop.services.map((x) => x.id),
    source: "phone",
    revision: shop.revision,
    name: "Test Guest",
    phone: "00000000",
    lang: "it",
    deposit: 1,
    total: 1,
    mins: 1,
  };
  const add = (extra = {}) =>
    request("manualBook", { ...input, ...extra }, cookie);
  assert.equal((await request("manualBook", input)).error, "auth");
  assert.ok((await request("manualBook", input, other)).error);
  for (const extra of [
    { source: "online" },
    { name: " " },
    { revision: 0 },
    { items: ["unknown"] },
    { date: plusDay(date, 1), start: m.atRome(plusDay(date, 1), 540) },
    { start: slot.ms + 1 },
    { date: plusDay(ymd(now), 61) },
  ])
    assert.ok((await add(extra)).error);
  const results = await Promise.all([
    add(),
    add({ start: slot.ms + 15 * m.MIN }),
  ]);
  assert.equal(results.filter((a) => a.error === "conflict").length, 1);
  const [o] = results.find((a) => a.orders).orders;
  assert.equal(o.status, "confirmed");
  assert.equal(o.receipt.source, "phone");
  assert.equal(o.receipt.name, input.name);
  assert.equal(o.receipt.phone, "");
  assert.equal(o.receipt.deposit, 0);
  assert.equal(
    o.receipt.total,
    shop.services.reduce((sum, s) => sum + s.price, 0),
  );
  assert.equal(o.end - o.start, slot.mins * m.MIN);
  const busy = async () =>
    (await request("slots", { shop: shop.id, date })).busy;
  assert.deepEqual(await busy(), [
    { staff: o.staff, start: o.start, end: o.end },
  ]);
  assert.equal((await request("account", {}, other)).orders.length, 0);
  const manage = (action, body = {}) =>
    request("manage", { id: o.id, action, ...body }, cookie);
  assert.equal((await manage("refunding")).error, "state");
  const start = slot.ms + 4 * 60 * m.MIN;
  assert.equal(
    (
      await manage("reschedule", {
        date,
        previousStart: o.start,
        start,
        revision: shop.revision,
      })
    ).orders[0].start,
    start,
  );
  assert.equal((await busy())[0].start, start);
  assert.equal((await manage("cancelled")).orders[0].status, "cancelled");
  assert.equal((await busy()).length, 0);
  const web = {
    ...input,
    deposit: m.depositFor(o.receipt.total),
    policy: policyVersion,
    early: true,
    accept: true,
  };
  // A customer cannot use a merchant-only source to bypass approval.
  const online = await request("book", { ...web, start });
  assert.equal(online.order.status, "awaiting_approval");
  assert.equal(online.order.receipt.source, undefined);
  assert.equal(online.order.receipt.deposit, web.deposit);
  assert.equal((await add({ start })).error, "conflict");
  assert.equal(
    (
      await request(
        "manage",
        { id: online.order.id, action: "cancelled" },
        cookie,
      )
    ).error,
    "state",
  );
  assert.equal(
    (await request("cancel", { code: online.code })).order.status,
    "cancelled",
  );
  const race = await Promise.all([
    request("book", web),
    add({ source: "walkin" }),
  ]);
  assert.equal(race.filter((a) => a.error === "conflict").length, 1);
  const active = (await request("account", {}, cookie)).orders.find(
    (x) => x.status !== "cancelled",
  );
  if (race[0].order) {
    assert.equal(active.receipt.source, undefined);
    assert.equal(active.status, "awaiting_approval");
  } else assert.equal(active.receipt.source, "walkin");
  assert.equal((await busy()).length, 1);
});
