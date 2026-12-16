// Run against an isolated loopback preview after the local D1 migration.
import assert from "node:assert/strict";
import {
  ymd,
  atRome,
  plusDay,
  DAY,
  MIN,
  weekday,
  money,
  policyVersion,
  slotsFor,
} from "../app/model.ts";
const base = `http://127.0.0.1:${Number(process.env.QING_TEST_PORT || 5173)}/api`;
let cookie = "",
  slug = "";
async function request(op, body = {}) {
  const res = await fetch(base, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ op, shop: slug || undefined, ...body }),
  });
  if (op === "register") cookie = res.headers.get("set-cookie").split(";")[0];
  return res.json();
}
const { shop: seed, now } = await request("shop");
await request("register", {
  name: "Settlement",
  person: "Giulia",
  email: crypto.randomUUID() + "@example.test",
  password: crypto.randomUUID(),
});
const { shop: own } = await request("account");
slug = own.id;
const { shop } = await request("save", {
  data: { ...own, team: seed.team, services: seed.services, autoApprove: true },
});
cookie = "";

assert.equal(shop.live, false);
assert.equal(shop.services.length, 32);
assert.equal(money(1200, "it").replace(/\s/gu, ""), "12€");
assert.equal(money(750, "it").replace(/\s/gu, ""), "7,50€");
assert.equal(
  atRome("2026-03-29", 540) - atRome("2026-03-28", 540),
  23 * 60 * MIN,
);
assert.equal(
  atRome("2026-10-25", 540) - atRome("2026-10-24", 540),
  25 * 60 * MIN,
);
const date = plusDay(ymd(now), 7);
const d = weekday(date) === 0 ? plusDay(date, 1) : date;
const services = shop.services.slice(0, 2);
const times = slotsFor(shop, services, d, "", [], now);
assert.equal(times[0].mins, 70);
const alt = slotsFor(
  shop,
  services,
  d,
  "",
  [
    {
      staff: times[0].person.id,
      start: times[0].ms,
      end: times[0].ms + 70 * MIN,
    },
  ],
  now,
);
assert.equal(alt[0].mins, 60);
assert(alt[0].person.id !== times[0].person.id);
const input = {
  date: d,
  items: services.map((x) => x.id),
  staff: times[0].person.id,
  start: times[0].ms,
  revision: shop.revision,
  deposit: 1000,
  lang: "it",
  early: true,
  accept: true,
  policy: policyVersion,
};
assert.equal((await request("book", { ...input, deposit: 1 })).error, "stripe");
assert.equal(
  (await request("book", { ...input, accept: false })).error,
  "invalid",
);
const batch = await Promise.all(
  [0, 1].map((n) =>
    request("book", { ...input, start: input.start + n * 15 * MIN }),
  ),
);
assert.equal(batch.filter((x) => x.error === "conflict").length, 1);
const { order, code } = batch.find((x) => x.order);
assert.equal(order.receipt.total, 3000);
assert.equal(order.receipt.deposit, 1000);
assert.equal(
  (await request("lookup", { code })).order.status,
  "awaiting_payment",
);
assert.equal((await request("pay", { code })).order.status, "confirmed");
assert.equal((await request("cancel", { code })).order.status, "refunded");
assert.equal((await request("cancel", { code })).error, "state");
assert.equal((await request("slots", { date: d })).busy.length, 0);
assert.equal(
  (await request("manage", { id: order.id, action: "completed" })).error,
  "auth",
);
const tomorrow = plusDay(ymd(now), 1);
const soon = [ymd(now), tomorrow]
  .flatMap((d) => slotsFor(shop, services, d, "", [], now))
  .find((x) => x.ms - now < DAY);
if (soon) {
  const trial = await request("book", {
    ...input,
    start: soon.ms,
    date: ymd(soon.ms),
    staff: soon.person.id,
  });
  assert.equal(
    (await request("pay", { code: trial.code })).order.status,
    "confirmed",
  );
  assert.equal(
    (await request("cancel", { code: trial.code })).order.status,
    "review",
  );
}
console.log(
  "PASS: prices, 25% deposit, consent, DST, assignment, overlapping writes, cancellation, private management" +
    (soon ? ", late review" : ""),
);
