import test from "node:test";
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
test("E-001: email sign-up, isolated accounts, cross-device bookings and session revocation", async () => {
  const creds = {
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  };
  assert.equal((await request("customerSession")).mail, false);
  assert.equal(
    (await request("customerRecover", { email: creds.email })).error,
    "mail",
  );
  const signup = await request("customerRegister", creds);
  assert.equal(signup.customer?.email, creds.email, signup.error);
  assert.match(signup.header, /HttpOnly/);
  assert.match(signup.header, /Secure/);
  assert.equal(
    (
      await request("customerRegister", {
        ...creds,
        email: creds.email.toUpperCase(),
      })
    ).error,
    "used",
  );
  assert.equal(
    (await request("customerLogin", { ...creds, password: randomUUID() }))
      .error,
    "credentials",
  );
  assert.equal((await request("account", {}, signup.cookie)).anonymous, true);
  const { shop, now } = await request("shop");
  const date = plusDay(ymd(now), 15 - weekday(ymd(now)));
  const slot = slotsFor(shop, [shop.services[0]], date, "giulia", [], now)[0];
  const input = {
    date,
    items: [shop.services[0].id],
    staff: slot.person.id,
    start: slot.ms,
    revision: shop.revision,
    deposit: 500,
    lang: "zh",
    early: true,
    accept: true,
    policy: policyVersion,
  };
  const first = await request("book", input, signup.cookie);
  assert.ok(first.order, first.error);
  assert.equal(first.code, undefined);
  assert.ok(!("customer" in first.order));
  const second = await request("customerLogin", {
    ...creds,
    email: creds.email.toUpperCase(),
  });
  assert.notEqual(second.cookie, signup.cookie);
  const id = first.order.id;
  assert.equal(
    (await request("customerOrders", {}, second.cookie)).orders[0].id,
    id,
  );
  const other = await request("customerRegister", {
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  });
  assert.deepEqual(
    (await request("customerOrders", {}, other.cookie)).orders,
    [],
  );
  for (const op of ["lookup", "cancel", "pay", "withdraw"]) {
    assert.equal((await request(op, { id }, other.cookie)).error, "code");
    assert.ok((await request(op, { id })).error);
  }
  assert.equal((await request("lookup", { id }, second.cookie)).order.id, id);
  assert.equal(
    (await request("cancel", { id }, second.cookie)).order.status,
    "cancelled",
  );
  const guest = await request("book", {
    ...input,
    email: creds.email,
    customer: signup.customer,
  });
  assert.equal(guest.code.length, 32);
  assert.equal(
    (await request("customerOrders", {}, second.cookie)).orders.length,
    1,
  );
  assert.ok(
    (await request("customerLogout", {}, second.cookie)).header.includes(
      "Max-Age=0",
    ),
  );
  assert.equal(
    (await request("customerOrders", {}, second.cookie)).error,
    "auth",
  );
  assert.equal(
    (await request("customerSession", {}, signup.cookie)).customer.email,
    creds.email,
  );
  assert.ok(
    (await request("customerRegister", { ...creds, password: "weak" })).error,
  );
});

test("E-002: customer login, approval, deposit, reschedule, early refund and release", async () => {
  const creds = {
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  };
  assert.equal((await request("customerSession")).mail, false);
  assert.equal(
    (await request("customerRecover", { email: creds.email })).error,
    "mail",
  );
  const signup = await request("customerRegister", creds);
  assert.ok(signup.customer, signup.error);
  await request("customerLogout", {}, signup.cookie);
  assert.equal(
    (await request("customerSession", {}, signup.cookie)).customer,
    null,
  );
  const customer = (await request("customerLogin", creds)).cookie;
  assert.ok(customer);
  const merchant = (
    await request("register", {
      name: "QA Sandbox",
      person: "Giulia",
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    })
  ).cookie;
  assert.ok(merchant);
  const { shop: data } = await request("account", {}, merchant);
  assert.ok(data.id && data.id !== "qing-nail" && !data.live);
  const { shop: seed, now } = await request("shop");
  data.services = [{ ...seed.services[0], price: 5300, quote: "da €53" }];
  data.autoApprove = false;
  const { shop } = await request("save", { data }, merchant);
  assert.equal(shop.id, data.id);
  const date = plusDay(ymd(now), 15 - weekday(ymd(now)));
  const slot = slotsFor(shop, shop.services, date, "", [], now)[0];
  const body = {
    shop: shop.id,
    items: [shop.services[0].id],
    staff: slot.person.id,
    date,
    start: slot.ms,
    revision: shop.revision,
    deposit: 1500,
    lang: "it",
    early: true,
    accept: true,
    policy: policyVersion,
    accountEmail: creds.email,
  };
  const { order } = await request("book", body, customer);
  assert.equal(order.status, "awaiting_approval");
  assert.equal(order.receipt.deposit, 1500);
  const weekQuery = { shop: shop.id, date: plusDay(date, -6), span: 7 };
  const week = await request("slots", weekQuery);
  assert.deepEqual(week.busy, [
    { staff: order.staff, start: order.start, end: order.end },
  ]);
  assert.deepEqual(
    (await request("slots", { ...weekQuery, span: 6 })).busy,
    [],
  );
  for (const span of [0, 8, 2.5, "7"])
    assert.equal(
      (await request("slots", { ...weekQuery, span })).error,
      "invalid",
    );
  assert.equal(
    (await request("slots", { ...weekQuery, date: plusDay(ymd(now), 60) }))
      .error,
    "invalid",
  );
  const { id } = order;
  const act = (op) => request(op, { id }, customer);
  assert.equal((await act("pay")).error, "state");
  assert.equal((await request("book", body, customer)).error, "conflict");
  assert.equal(
    (await request("manage", { id, action: "approve" }, merchant)).error,
    undefined,
  );
  assert.equal((await act("lookup")).order.status, "awaiting_payment");
  assert.equal((await act("pay")).order.status, "confirmed");
  assert.equal((await act("pay")).error, "state");
  const options = await request("moveOptions", { id, date }, merchant);
  const start = options.times.find((t) => t.ms !== slot.ms).ms;
  assert.equal(
    (
      await request(
        "manage",
        {
          id,
          action: "reschedule",
          date,
          start,
          previousStart: slot.ms,
          revision: shop.revision,
        },
        merchant,
      )
    ).error,
    undefined,
  );
  assert.equal(
    (await request("customerOrders", {}, customer)).orders[0].start,
    start,
  );
  assert.equal((await act("cancel")).order.status, "refunded");
  assert.equal((await request("slots", body)).busy.length, 0);
  await request("customerLogout", {}, customer);
  await request("logout", {}, merchant);
  assert.equal((await request("customerSession", {}, customer)).customer, null);
  assert.equal((await request("account", {}, merchant)).anonymous, true);
});

test("E-005: a week skips occupied days, covers Rome DST and stops at day 60", async () => {
  const { bookableWeek, atRome } = await import("../app/model.ts");
  const service = { id: "gel", mins: 30 };
  const team = [{ id: "g", days: [0, 1, 2, 3, 4, 5, 6], time: {}, away: [] }];
  const shop = { team, open: 540, close: 570 };
  for (const date of ["2027-03-27", "2027-10-30"]) {
    const now = atRome(date, 360);
    const busy = [
      { staff: "g", start: atRome(date, 540), end: atRome(date, 570) },
    ];
    const week = bookableWeek(shop, [service], date, "g", busy, now);
    assert.equal(week.length, 7);
    assert.equal(week[0].slots.length, 0);
    assert.equal(week.find((d) => d.slots.length).date, plusDay(date, 1));
    assert.equal(week[1].slots[0].label, "09:00");
    assert.equal(
      bookableWeek(shop, [service], plusDay(date, 56), "g", [], now).length,
      5,
    );
  }
});

test("E-005: agenda combines Rome date, staff and text, prioritizes expiring decisions", async () => {
  const { agendaRows } = await import("../app/model.ts");
  const a = {
    id: "AA910",
    staff: "g",
    start: Date.parse("2027-06-01T22:30Z"),
    expires: 200,
    status: "awaiting_approval",
    receipt: {
      name: "Élisa",
      phone: "+39 333 123",
      email: "a@example.test",
      items: [{ it: "Manicure", zh: "手部", en: "Manicure" }],
    },
  };
  const orders = [
    { ...a, status: "confirmed", id: "Y" },
    a,
    { ...a, id: "B", expires: 100 },
    { ...a, staff: "j" },
    { ...a, start: a.start - 3600000 },
  ];
  for (const term of ["elisa", "333123", "手部", "manicure", "@example"]) {
    assert.deepEqual(
      agendaRows(orders, "2027-06-02", "g", term).map((o) => o.id),
      ["B", "AA910", "Y"],
    );
  }
  assert.equal(agendaRows([a], "", "", "#aa91").length, 1);
  assert.equal(orders[0].id, "Y");
});
