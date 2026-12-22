// The built Worker runs against temporary D1. All outbound requests end here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync, globSync } from "node:fs";
import { Miniflare, Response } from "miniflare";
import {
  policyVersion,
  slotsFor,
  ymd,
  plusDay,
  weekday,
} from "../app/model.ts";

test("B-003/N-001/C-001/E-009: signed decisions, direct and approval checkout, verified payment, mail, calendar and late refund", async () => {
  const secret = randomUUID(),
    job = randomUUID(),
    origin = "https://booking.example.test";
  const emails = [],
    charges = [],
    refunds = [],
    closed = [],
    unexpected = [];
  let failNext = false,
    failCheckout = false;
  const url = "https://checkout.stripe.com/c/pay/test";
  const mf = new Miniflare({
    modules: [
      "dist/server/index.js",
      ...globSync("dist/server/**/*.js").filter(
        (path) => path !== "dist/server/index.js",
      ),
    ].map((path) => ({ path, type: "ESModule" })),
    modulesRoot: "dist/server",
    modulesRules: [{ type: "ESModule", include: ["**/*.js"] }],
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"],
    bindings: {
      QING_PUBLIC_ORIGIN: origin,
      QING_LINK_SECRET: randomUUID(),
      QING_JOB_SECRET: job,
      RESEND_API_KEY: randomUUID(),
      QING_MAIL_FROM: "shop@example.test",
      STRIPE_SECRET_KEY: randomUUID(),
      STRIPE_WEBHOOK_SECRET: secret,
    },
    async outboundService(request) {
      if (request.url === "https://api.resend.com/emails") {
        if (failNext) {
          failNext = false;
          return new Response(null, { status: 503 });
        }
        emails.push(await request.json());
        return Response.json({ id: randomUUID() });
      }
      if (request.url === "https://api.stripe.com/v1/checkout/sessions") {
        if (failCheckout) {
          failCheckout = false;
          return Response.json({ error: "unavailable" }, { status: 503 });
        }
        charges.push(new URLSearchParams(await request.text()));
        return Response.json({ id: "cs_mock", url });
      }
      if (
        request.url ===
        "https://api.stripe.com/v1/checkout/sessions/cs_mock/expire"
      ) {
        closed.push(true);
        return Response.json({ status: "expired" });
      }
      if (request.url === "https://api.stripe.com/v1/refunds") {
        refunds.push(new URLSearchParams(await request.text()));
        return Response.json({ status: "succeeded" });
      }
      unexpected.push(request.url);
      return new Response(null, { status: 403 });
    },
  });
  try {
    const db = await mf.getD1Database("DB");
    for (const { tag } of JSON.parse(readFileSync("drizzle/meta/_journal.json"))
      .entries) {
      for (const sql of readFileSync("drizzle/" + tag + ".sql", "utf8").split(
        "--> statement-breakpoint",
      )) {
        if (sql.trim()) await db.prepare(sql.trim()).run();
      }
    }
    const api = async (op, body = {}) =>
      (
        await mf.dispatchFetch(origin + "/api", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ op, ...body }),
        })
      ).json();
    const { shop, now } = await api("shop");
    shop.live = true;
    shop.autoApprove = false;
    shop.services[0].price = 5300;
    shop.revision = 1;
    await db
      .prepare("INSERT INTO shops VALUES (?,?,?,1)")
      .bind(shop.id, "demo-owner", JSON.stringify(shop))
      .run();
    await db
      .prepare(
        "INSERT INTO merchants(owner,email,verifier,initial,version) VALUES ('demo-owner','owner@example.test','-',0,1)",
      )
      .run();
    const date = plusDay(ymd(now), 15 - weekday(ymd(now))),
      service = shop.services[0];
    const slot = slotsFor(shop, [service], date, "giulia", [], now)[0];
    const book = (offset = 0, checkout = false) =>
      api("book", {
        shop: shop.id,
        checkout,
        name: "Guest",
        phone: "00000000",
        email: "customer@example.test",
        notes: "Notes\nBEGIN:VEVENT",
        date,
        staff: slot.person.id,
        start: slot.ms + offset,
        items: [service.id],
        lang: "zh",
        policy: policyVersion,
        revision: 1,
        early: true,
        accept: true,
        deposit: 1500,
      });
    const tick = () =>
      mf.dispatchFetch(origin + "/api/jobs", {
        method: "POST",
        headers: { authorization: "Bearer " + job },
      });
    const action = async (link) =>
      mf.dispatchFetch(link, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "confirm=yes",
      });
    const links = () =>
      Array.from(emails.at(-1).html.matchAll(/href="([^"]+)"/g), (m) =>
        m[1].replaceAll("&amp;", "&"),
      );
    const status = async (code) => (await api("lookup", { code })).order.status;
    async function webhook(id, amount = 1500, key = secret) {
      const payload = JSON.stringify({
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_mock",
            payment_status: "paid",
            metadata: { reservation: id },
            currency: "eur",
            amount_total: amount,
            client_reference_id: id,
            payment_intent: "intent_" + id,
          },
        },
      });
      const time = Math.floor(Date.now() / 1000);
      const mac = createHmac("sha256", key)
        .update(time + "." + payload)
        .digest("hex");
      return mf.dispatchFetch(origin + "/api/stripe", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": "t=" + time + ",v1=" + mac,
        },
        body: payload,
      });
    }
    const first = await book(0, true);
    assert.ok(first.order, first.error);
    assert.equal(first.order.status, "awaiting_approval");
    assert.equal(charges.length, 0);
    assert.equal(emails[0].to[0], "owner@example.test");
    const [approve, reject] = links();
    assert.equal((await mf.dispatchFetch(approve)).status, 200);
    assert.equal(await status(first.code), "awaiting_approval");
    assert.equal(
      (await action(approve.replace("approve", "reject"))).status,
      400,
    );
    assert.equal((await api("pay", { code: first.code })).error, "state");
    failNext = true;
    assert.equal((await action(approve)).status, 200);
    assert.equal((await action(reject)).status, 400);
    assert.equal(
      (await mf.dispatchFetch(origin + "/api/jobs", { method: "POST" })).status,
      401,
    );
    assert.equal((await tick()).status, 200);
    assert.equal(emails[1].to[0], "customer@example.test");
    assert.deepEqual(links(), [url]);
    assert.equal((await api("pay", { code: first.code })).url, url);
    assert.equal(charges.length, 1);
    assert.equal(
      charges[0].get("line_items[0][price_data][unit_amount]"),
      "1500",
    );
    assert.equal((await webhook(first.order.id, 1500, "wrong")).status, 400);
    assert.equal((await webhook(first.order.id, 1325)).status, 400);
    assert.equal(await status(first.code), "awaiting_payment");
    for (let i = 0; i < 2; i++)
      assert.equal((await webhook(first.order.id)).status, 200);
    assert.equal(await status(first.code), "confirmed");
    assert.equal(emails.length, 4);
    assert.deepEqual(
      emails.slice(2).map((mail) => mail.to[0]),
      ["customer@example.test", "owner@example.test"],
    );
    for (const m of emails.slice(2)) {
      assert.match(m.html, /calendar.google.com/);
      const ics = Buffer.from(m.attachments[0].content, "base64").toString();
      assert.ok(ics.split("\r\n").every((s) => Buffer.byteLength(s) <= 75));
      assert.equal(ics.split("\r\nBEGIN:VEVENT").length, 2);
      assert.ok(
        !ics.includes(first.code) &&
          !ics.includes("customer@example.test") &&
          !ics.includes("00000000"),
      );
      assert.ok(
        ics.includes(
          "DTSTART:" +
            new Date(slot.ms).toISOString().replace(/[-:]|\.\d{3}/g, ""),
        ),
      );
    }
    const late = await book(3600000);
    await action(links()[0]);
    await db
      .prepare("UPDATE bookings SET expires=1 WHERE id=?")
      .bind(late.order.id)
      .run();
    await tick();
    assert.equal(await status(late.code), "expired");
    assert.match(emails.at(-1).subject, /超时/);
    const other = await book(3600000);
    assert.equal(other.order.status, "awaiting_approval");
    await webhook(late.order.id);
    await webhook(late.order.id);
    assert.equal(await status(late.code), "refunded");
    assert.equal(refunds.length, 1);
    assert.equal(await status(other.code), "awaiting_approval");
    assert.equal((await action(links()[1])).status, 200);
    assert.match(emails.at(-1).subject, /未接受/);
    const timeout = await book(3600000);
    const old = links()[0];
    await db
      .prepare("UPDATE bookings SET expires=1 WHERE id=?")
      .bind(timeout.order.id)
      .run();
    assert.equal((await action(old)).status, 400);
    await tick();
    assert.match(emails.at(-1).subject, /超时/);
    assert.equal(charges.length, 2);
    const cancel = await book(3600000);
    await action(links()[0]);
    const before = (await api("lookup", { code: cancel.code })).order;
    assert.ok(
      !["checkout", "digest", "mail", "payment"].some(
        (field) => field in before,
      ),
    );
    assert.equal(
      (await api("cancel", { code: cancel.code })).order.status,
      "cancelled",
    );
    assert.equal(closed.length, 1);
    shop.autoApprove = true;
    await db
      .prepare("UPDATE shops SET profile=? WHERE id=?")
      .bind(JSON.stringify(shop), shop.id)
      .run();
    const sent = emails.length;
    const direct = await book(3600000, true);
    assert.equal(direct.url, url);
    assert.equal(direct.order.status, "awaiting_payment");
    assert.equal(emails.length, sent);
    assert.equal((await book(3600000, true)).error, "conflict");
    assert.equal(await status(direct.code), "awaiting_payment");
    assert.equal((await webhook(direct.order.id)).status, 200);
    assert.equal(await status(direct.code), "confirmed");
    assert.equal(emails.length, sent + 2);
    failCheckout = true;
    const retry = await book(7200000, true);
    assert.ok(retry.checkoutFailed);
    assert.equal(await status(retry.code), "awaiting_payment");
    assert.equal((await api("pay", { code: retry.code })).url, url);
    assert.equal((await api("pay", { code: retry.code })).url, url);
    assert.equal(charges.length, 5);
    assert.equal((await webhook(retry.order.id)).status, 200);
    assert.equal(await status(retry.code), "confirmed");
    assert.deepEqual(unexpected, []);
  } finally {
    await mf.dispose();
  }
});
