import { test } from "node:test";
import assert from "node:assert/strict";
import * as model from "../app/model.ts";

const date = "2027-03-28"; // Sunday, spring transition in Rome
const time = (minute) => model.atRome(date, minute);
const shop = {
  id: "test",
  live: false,
  open: 540,
  close: 1080,
  days: [1],
  team: [
    {
      id: "g",
      name: "Giulia",
      days: [0],
      away: [],
      hours: { 0: { open: 480, close: 1140 } },
    },
    { id: "j", name: "Jessica", days: [0], away: [date] },
    { id: "a", name: "Ana", days: [1], away: [] },
  ],
};
const now = time(420);
const order = (id, minute, status = "confirmed", extra = {}) => ({
  id,
  shop: shop.id,
  mode: "demo",
  staff: "g",
  status,
  start: time(minute),
  end: time(minute) + 30 * model.MIN,
  expires: now + model.MIN,
  receipt: { person: "Former" },
  ...extra,
});
test("E-006: calendar follows staff hours, leave, removed staff and Rome dates", () => {
  const plan = model.dayPlan(
    shop,
    [
      order("b", 750),
      order("a", 480),
      order("old", 1200, "completed", { staff: "former" }),
      order("past", 480, "confirmed", { start: time(0) - 1, end: time(0) }),
    ],
    date,
    now,
  );
  assert.deepEqual(
    plan.columns.map((c) => c.id),
    ["g", "j", "a", "former"],
  );
  assert.deepEqual(
    plan.columns[0].events.map((e) => e.order.id),
    ["a", "b"],
  );
  assert.equal(plan.columns[0].shift.start, time(480));
  assert.equal(plan.columns[0].shift.end, time(1140));
  assert.equal(plan.columns[1].reason, "away");
  assert.equal(plan.columns[2].shift, null);
  assert.equal(plan.columns[3].name, "Former");
  assert.equal(plan.start, time(480));
  assert.equal(plan.end, time(1260));
});
test("E-006: only active holds, paid and completed visits occupy the correct salon calendar", () => {
  const statuses = [
    "pending",
    "awaiting_payment",
    "awaiting_approval",
    "confirmed",
    "completed",
    "cancelled",
    "expired",
    "rejected",
    "refunded",
    "refunding",
    "review",
    "retained",
  ];
  const list = statuses.map((s, i) => order(s, 540 + i * 30, s));
  list.push(
    order("expired hold", 540, "awaiting_approval", { expires: now }),
    order("another", 600, "confirmed", { shop: "elsewhere" }),
    order("paid", 690, "confirmed", { mode: "stripe" }),
  );
  const plan = model.dayPlan(shop, list, date, now);
  assert.deepEqual(
    plan.columns[0].events.map((e) => e.order.id),
    statuses.slice(0, 5),
  );
  assert.equal(
    model.dayPlan({ ...shop, live: true }, list, date, now).columns[0].events[0]
      .order.id,
    "paid",
  );
});
test("E-006: overlapping and short visits have accessible lanes, adjacent visits reuse a lane", () => {
  const plan = model.dayPlan(
    shop,
    [
      order("a", 540),
      order("b", 555),
      order("c", 585),
      order("d", 660, "confirmed", { end: time(665) }),
      order("e", 675),
    ],
    date,
    now,
  );
  const events = plan.columns[0].events;
  assert.deepEqual(
    events.map((e) => e.lane),
    [0, 1, 0, 0, 1],
  );
  assert.equal(plan.columns[0].lanes, 2);
});
test("E-006: both daylight changes preserve elapsed hours and a closed day remains navigable", () => {
  for (const [d, hours] of [
    ["2027-03-28", 4],
    ["2027-10-31", 6],
  ]) {
    const plan = model.dayPlan(
      {
        ...shop,
        team: [{ ...shop.team[0], hours: { 0: { open: 0, close: 300 } } }],
      },
      [],
      d,
      now,
    );
    assert.equal((plan.end - plan.start) / model.MIN, hours * 60);
  }
  const closed = model.dayPlan(shop, [], "2027-03-30", now);
  assert.ok(closed.end > closed.start);
  assert.ok(closed.columns.every((c) => !c.shift));
});
