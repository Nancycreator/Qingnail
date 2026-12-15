// Run with `node --test scripts/b001.test.mjs` against a migrated local D1 preview.
// One throwaway test salon per run. Never send test writes to a hosted site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  slotsFor,
  ymd,
  plusDay,
  weekday,
  MIN,
  policyVersion,
} from "../app/model.ts";

const endpoint = `http://127.0.0.1:${Number(process.env.QING_TEST_PORT || 5173)}/api`;
async function request(op, body = {}, cookie = "") {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ op, ...body }),
    redirect: "error",
  });
  const result = await response.json();
  assert.ok(response.ok, op + ": " + result.error);
  return {
    ...result,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

const sunday = { open: 8 * 60, close: 9 * 60 };
const item = {
  id: "nail",
  it: "Manicure",
  zh: "",
  en: "",
  mins: 30,
  price: 1200,
  cat: 0,
  img: 0,
  quote: "",
  note: "",
};

test("B-001: save Giulia Sunday, reload as owner and customer, then reserve", async () => {
  const { cookie } = await request("register", {
    name: "B-001",
    person: "Giulia",
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  });
  const { shop: data } = await request("account", {}, cookie);
  assert.ok(!data.days.includes(0));
  data.services = [item];
  const p = data.team[0];
  p.days.push(0);
  p.hours = { ...p.hours, 0: sunday };
  await request("save", { data }, cookie);
  const { shop: reloaded } = await request("account", {}, cookie);
  assert.ok(reloaded.team[0].days.includes(0));
  const { shop, now } = await request("shop", { shop: data.id });
  assert.equal(shop.revision, reloaded.revision);
  const date = plusDay(ymd(now), 7 - weekday(ymd(now)));
  const { busy } = await request("slots", { shop: data.id, date });
  const times = slotsFor(shop, shop.services, date, p.id, busy, now);
  assert.deepEqual(
    times.map((t) => t.label),
    ["08:00", "08:15", "08:30"],
  );
  assert.deepEqual(reloaded.team[0].hours[0], sunday);
  const { order } = await request("book", {
    shop: shop.id,
    revision: shop.revision,
    items: [item.id],
    staff: p.id,
    date,
    start: times[0].ms,
    deposit: 300,
    accept: true,
    early: true,
    lang: "it",
    policy: policyVersion,
  });
  assert.equal(order.staff, p.id);
  const after = await request("slots", { shop: data.id, date });
  assert.deepEqual(
    slotsFor(shop, shop.services, date, "", after.busy, now).map(
      (t) => t.label,
    ),
    ["08:30"],
  );
  // Changing the template must not move existing shifts, including legacy days.
  reloaded.open = 720;
  await request("save", { data: reloaded }, cookie);
  const final = (await request("shop", { shop: data.id })).shop;
  assert.equal(
    slotsFor(final, [item], plusDay(date, 1), "", [], now)[0].label,
    "09:00",
  );
  // An older merchant tab may still send only weekday flags. Saving a new
  // template must not erase the existing Sunday shift or move Monday.
  delete final.team[0].hours;
  final.open = 780;
  await request("save", { data: final }, cookie);
  const updated = (await request("shop", { shop: data.id })).shop;
  assert.deepEqual(updated.team[0].hours[0], sunday);
  assert.equal(updated.team[0].hours[1].open, 540);
});

const person = {
  id: "g",
  name: "Giulia",
  time: {},
  away: [],
  hours: { 0: sunday },
};
const fixture = { days: [1, 2, 3, 4, 5, 6], open: 540, close: 1200 };
test("B-001: existing Giulia record with Sunday enabled and no hours field", () => {
  const team = [
    { id: "g", name: "Giulia", days: [0, ...fixture.days], time: {}, away: [] },
    { id: "a", name: "Angela", days: fixture.days, time: {}, away: [] },
  ];
  const shop = { ...fixture, team };
  const sunday = "2026-12-20";
  const times = slotsFor(shop, [item], sunday, "g", [], 0);
  assert.equal(times[0]?.label, "09:00");
  assert.equal(times.at(-1)?.label, "19:30");
  assert.equal(slotsFor(shop, [item], sunday, "a", [], 0).length, 0);
  assert.ok(
    slotsFor(shop, [item], sunday, "", [], 0).every((t) => t.person.id === "g"),
  );
});
for (const day of [1, 2, 3, 4, 5, 6, 0]) {
  const d = plusDay("2026-03-23", (day + 6) % 7);
  test("B-001: weekday " + day + " follows only staff hours", () => {
    assert.equal(weekday(d), day);
    const team = [{ ...person, days: [day], hours: { [day]: sunday } }];
    const slots = (date) =>
      slotsFor({ ...fixture, team }, [item], date, "", [], 0);
    assert.deepEqual(
      slots(d).map((s) => s.label),
      ["08:00", "08:15", "08:30"],
    );
    assert.equal(slots(plusDay(d, 1)).length, 0);
    team[0].away = [d];
    assert.equal(slots(d).length, 0);
  });
}
for (const [date, utc] of [
  ["2026-03-29", "06:00"],
  ["2026-10-25", "07:00"],
]) {
  test("B-001: Europe/Rome DST Sunday " + date, () => {
    const team = [{ ...person, days: [0] }];
    const first = slotsFor({ ...fixture, team }, [item], date, "g", [], 0)[0];
    assert.equal(first?.ms, Date.parse(date + "T" + utc + ":00Z"));
    assert.equal(
      first.ms + 30 * MIN,
      Date.parse(date + "T" + utc.slice(0, 2) + ":30:00Z"),
    );
  });
}
test("B-001: spring-forward gap has no invented slots, including when a shift ends at 02:00", () => {
  const d = "2026-03-29";
  function day(open, close) {
    const team = [{ ...person, days: [0], hours: { 0: { open, close } } }];
    return slotsFor({ ...fixture, team }, [item], d, "", [], 0).map(
      (x) => x.label,
    );
  }
  assert.deepEqual(day(60, 120), ["01:00", "01:15", "01:30"]);
  assert.deepEqual(day(120, 180), []);
  assert.deepEqual(day(120, 210), ["03:00"]);
  assert.deepEqual(day(60, 210), ["01:00", "01:15", "01:30", "01:45", "03:00"]);
});
test("B-001: fall-back hour appears once, with the earlier timestamp", () => {
  const d = "2026-10-25";
  const team = [
    { ...person, days: [0], hours: { 0: { open: 120, close: 210 } } },
  ];
  const slots = slotsFor({ ...fixture, team }, [item], d, "", [], 0);
  assert.deepEqual(
    slots.map((x) => x.label),
    ["02:00", "02:15", "02:30", "02:45", "03:00"],
  );
  assert.equal(slots[0].ms, Date.parse("2026-10-25T00:00:00Z"));
});
