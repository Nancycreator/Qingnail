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
