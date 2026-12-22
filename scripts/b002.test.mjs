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

import { DatabaseSync } from "node:sqlite";
import { globSync } from "node:fs";
import { join, basename } from "node:path";

// Move deadlines only inside the disposable D1 created by test-isolated.
function advance(id, finished = false) {
  const dir = process.env.QING_TEST_STATE;
  assert.ok(dir && basename(dir).startsWith("qing-test-"));
  const file = globSync("**/*.sqlite", { cwd: dir }).find((name) =>
    /^[a-f0-9]{64}\.sqlite$/.test(basename(name)),
  );
  assert.ok(file);
  const db = new DatabaseSync(join(dir, file));
  try {
    assert.equal(
      db
        .prepare(
          finished
            ? "UPDATE bookings SET start=1,end=2 WHERE id=?"
            : "UPDATE bookings SET expires=1 WHERE id=?",
        )
        .run(id).changes,
      1,
    );
  } finally {
    db.close();
  }
}

test("B-003: one quarter rounded UP in €5 increments, capped at the total", () => {
  for (const [total, deposit] of [
    [200, 200],
    [1250, 500],
    [2000, 500],
    [2001, 1000],
    [5300, 1500],
    [6000, 1500],
    [6001, 2000],
    [7700, 2000],
  ])
    assert.equal(model.depositFor(total), deposit);
});

test("B-002: hold → merchant decision → separate payment → credit once at checkout", async () => {
  const register = async () =>
    (
      await request("register", {
        name: "B-002",
        person: "Giulia",
        email: randomUUID() + "@example.test",
        password: randomUUID(),
      })
    ).cookie;
  const cookie = await register();
  const { shop: data } = await request("account", {}, cookie);
  const { shop: seed, now } = await request("shop");
  data.services = [{ ...seed.services[0], price: 5300, quote: "da €53" }];
  data.autoApprove = false;
  const { shop } = await request("save", { data }, cookie);
  const date = model.plusDay(
    model.ymd(now),
    14 - model.weekday(model.ymd(now)) + 1,
  );
  const slot = model.slotsFor(shop, shop.services, date, "", [], now)[0];
  const body = {
    shop: shop.id,
    items: [shop.services[0].id],
    staff: slot.person.id,
    date,
    start: slot.ms,
    revision: shop.revision,
    deposit: 1500,
    lang: "zh",
    early: true,
    accept: true,
    policy: model.policyVersion,
  };
  const book = () => request("book", body);
  const busy = async () => (await request("slots", body)).busy.length;
  const decide = (order, action, auth = cookie, finalTotal) =>
    request("manage", { id: order.id, action, finalTotal }, auth);
  const act = (op, { code }) => request(op, { code });
  const first = await book();
  assert.ok(first.order, first.error);
  const { order } = first;
  assert.equal(order.status, "awaiting_approval");
  assert.equal(order.expires - order.created, 12 * 60 * model.MIN);
  assert.equal(first.url, undefined);
  assert.equal(order.receipt.deposit, 1500);
  assert.equal((await act("pay", first)).error, "state");
  assert.equal(
    (await decide(order, "approve", await register())).error,
    "missing",
  );
  assert.equal((await book()).error, "conflict");
  assert.equal((await decide(order, "reject")).orders[0].status, "rejected");
  assert.equal((await decide(order, "approve")).error, "state");
  assert.equal(await busy(), 0);
  const second = await book();
  const replies = await Promise.all([
    decide(second.order, "approve"),
    decide(second.order, "approve"),
  ]);
  assert.equal(replies.filter((x) => x.error === "state").length, 1);
  const approved = (await act("lookup", second)).order;
  assert.equal(approved.status, "awaiting_payment");
  assert.equal(approved.expires - approved.changed, 2 * 60 * model.MIN);
  assert.equal(await busy(), 1);
  assert.equal((await act("pay", second)).order.status, "confirmed");
  assert.equal((await act("pay", second)).error, "state");
  assert.equal((await decide(approved, "completed")).error, "state");
  advance(approved.id, true);
  assert.equal(
    (await decide(approved, "completed", cookie, 5200)).error,
    "invalid",
  );
  assert.ok(!(await decide(approved, "completed", cookie, 6000)).error);
  const done = (await act("lookup", second)).order;
  assert.equal(done.status, "completed");
  assert.equal(done.receipt.finalTotal - done.receipt.deposit, 4500);
  assert.equal((await decide(done, "completed", cookie, 7000)).error, "state");
  const saved = await request(
    "save",
    { data: { ...shop, approvalHours: 3 } },
    cookie,
  );
  body.revision = saved.shop.revision;
  const late = await book();
  assert.equal(late.order.expires - late.order.created, 3 * 60 * model.MIN);
  advance(late.order.id);
  assert.equal((await decide(late.order, "approve")).error, "state");
  assert.equal((await act("lookup", late)).order.status, "expired");
  assert.equal(await busy(), 0);
  const automatic = await request(
    "save",
    { data: { ...saved.shop, autoApprove: true } },
    cookie,
  );
  body.revision = automatic.shop.revision;
  const unpaid = await book();
  assert.equal(unpaid.order.status, "awaiting_payment");
  advance(unpaid.order.id);
  assert.equal(await busy(), 0);
  const replacement = await book();
  assert.equal((await act("pay", unpaid)).error, "state");
  assert.equal((await act("lookup", unpaid)).order.status, "expired");
  assert.equal(await busy(), 1);
  assert.equal((await act("cancel", replacement)).order.status, "cancelled");
  assert.equal(await busy(), 0);
});

test("B-002: same-day deadlines stop before the visit and keep enough Checkout time", () => {
  const now = 1000,
    start = now + 60 * model.MIN;
  assert.equal(
    model.approvalDeadline({ live: true }, start, now),
    start - 31 * model.MIN,
  );
  assert.equal(model.paymentDeadline(start, now), start);
  assert.equal(model.approvalDeadline({ live: false }, start, now), start);
});
