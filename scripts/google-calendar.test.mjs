import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, globSync } from "node:fs";
import { Miniflare, Response } from "miniflare";
import {
  policyVersion,
  slotsFor,
  ymd,
  plusDay,
  weekday,
  MIN,
} from "../app/model.ts";

// No external service or real credentials. Exercise the compiled Worker through HTTP.
test("C-002: merchant OAuth → paid event → move in place → cancel, retries and disconnect", async () => {
  const secret = randomUUID(),
    job = randomUUID(),
    origin = "https://booking.example.test",
    refresh = randomUUID();
  const sha = (value) => createHash("sha256").update(value).digest("hex");
  const owner = sha(randomUUID()),
    other = sha(randomUUID()),
    events = new Map(),
    writes = [],
    unexpected = [];
  let fail = false,
    revoked = false,
    subject = randomUUID(),
    revocations = 0,
    challenge = "";
  const emails = [];
  const mf = new Miniflare({
    modules: [
      "dist/server/index.js",
      ...globSync("dist/server/**/*.js").filter(
        (p) => p !== "dist/server/index.js",
      ),
    ].map((path) => ({ path, type: "ESModule" })),
    modulesRoot: "dist/server",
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
      GOOGLE_CLIENT_ID: "mock-client",
      GOOGLE_CLIENT_SECRET: randomUUID(),
      QING_CALENDAR_KEY: randomBytes(32).toString("base64"),
    },
    async outboundService(req) {
      const u = new URL(req.url);
      if (u.hostname === "api.resend.com") {
        emails.push(await req.json());
        return Response.json({ id: randomUUID() });
      }
      if (u.hostname === "api.stripe.com")
        return Response.json({
          url: "https://checkout.stripe.com/c/pay/mock",
          id: "cs_mock",
          status: "succeeded",
        });
      if (req.url === "https://oauth2.googleapis.com/token") {
        const p = new URLSearchParams(await req.text());
        if (p.get("grant_type") === "authorization_code") {
          assert.equal(
            createHash("sha256")
              .update(p.get("code_verifier"))
              .digest("base64url"),
            challenge,
          );
          return Response.json({
            refresh_token: refresh,
            access_token: "access",
            scope:
              "openid https://www.googleapis.com/auth/calendar.events.owned",
          });
        }
        assert.equal(p.get("refresh_token"), refresh);
        return revoked
          ? Response.json({ error: "invalid_grant" }, { status: 400 })
          : Response.json({ access_token: "access" });
      }
      if (req.url === "https://oauth2.googleapis.com/revoke") {
        revocations++;
        return new Response(null);
      }
      if (req.url === "https://openidconnect.googleapis.com/v1/userinfo")
        return Response.json({ sub: subject });
      if (
        u.hostname === "www.googleapis.com" &&
        u.pathname.startsWith("/calendar/v3/calendars/primary/events")
      ) {
        assert.equal(req.headers.get("authorization"), "Bearer access");
        const id = u.pathname.split("/").at(-1),
          old = events.get(id);
        if (req.method === "GET")
          return old ? Response.json(old) : new Response(null, { status: 404 });
        if (req.method === "POST") {
          const event = await req.json();
          assert.match(event.id, /^[0-9a-v]{5,}$/);
          if (events.has(event.id)) return new Response(null, { status: 409 });
          events.set(event.id, { ...event, etag: '"v1"' });
          writes.push("create");
          // A lost response must not cause another event or invalidate the payment.
          return fail
            ? new Response(null, { status: 503 })
            : Response.json(events.get(event.id));
        }
        assert.equal(req.headers.get("if-match"), old.etag);
        if (req.method === "PATCH") {
          events.set(id, { ...old, ...(await req.json()), etag: '"v2"' });
          writes.push("move");
          return Response.json(events.get(id));
        }
        if (req.method === "DELETE") {
          events.delete(id);
          writes.push("delete");
          return new Response(null, { status: 204 });
        }
      }
      unexpected.push(req.url);
      return new Response(null, { status: 403 });
    },
  });
  try {
    const db = await mf.getD1Database("DB");
    for (const { tag } of JSON.parse(readFileSync("drizzle/meta/_journal.json"))
      .entries)
      for (const sql of readFileSync("drizzle/" + tag + ".sql", "utf8").split(
        "--> statement-breakpoint",
      ))
        if (sql.trim()) await db.prepare(sql.trim()).run();
    const run = (s, ...args) =>
      db
        .prepare(s)
        .bind(...args)
        .run();
    const cookie = (v) => "__Host-salon=" + v;
    const api = async (op, body = {}, who = owner) =>
      (
        await mf.dispatchFetch(origin + "/api", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: cookie(who) },
          body: JSON.stringify({ op, ...body }),
        })
      ).json();
    const { shop, now } = await api("shop");
    shop.live = true;
    shop.autoApprove = true;
    shop.revision = 1;
    for (const [id, token] of [
      [shop.id, owner],
      ["another", other],
    ]) {
      await run(
        "INSERT INTO shops VALUES (?,?,?,1)",
        id,
        id,
        JSON.stringify({ ...shop, id }),
      );
      await run(
        "INSERT INTO merchants(owner,email,verifier,initial,version) VALUES (?,?,?,0,1)",
        id,
        id + "@example.test",
        "-",
      );
      await run(
        "INSERT INTO merchant_sessions VALUES (?,?,1,?)",
        sha(token),
        id,
        now + 3600000,
      );
    }
    const begin = async () => {
      const r = await api("calendarConnect");
      assert.ok(r.url, r.error);
      const p = new URL(r.url).searchParams;
      assert.equal(p.get("access_type"), "offline");
      assert.equal(p.get("redirect_uri"), origin + "/api/google/callback");
      challenge = p.get("code_challenge");
      return p.get("redirect_uri") + "?code=mock&state=" + p.get("state");
    };
    const callback = async (url, token = owner) =>
      (
        await mf.dispatchFetch(url, {
          headers: { cookie: cookie(token) },
          redirect: "manual",
        })
      ).headers.get("location");
    const info = async () => (await api("account")).calendar;
    assert.equal((await api("calendarConnect", {}, "")).error, "auth");
    const expired = await begin();
    await run("UPDATE calendar_links SET expires=0 WHERE shop=?", shop.id);
    assert.match(await callback(expired), /calendar=error/);
    const url = await begin();
    assert.match(await callback(url, other), /calendar=error/);
    assert.match(await callback(url), /calendar=connected/);
    assert.match(await callback(url), /calendar=error/);
    assert.equal((await info()).status, "connected");
    assert.equal(
      (await api("account", {}, other)).calendar.status,
      "disconnected",
    );
    assert.ok(!JSON.stringify(await api("account")).includes(refresh));
    assert.ok(
      !JSON.stringify(
        await db.prepare("SELECT * FROM calendar_links").all(),
      ).includes(refresh),
    );
    const date = plusDay(ymd(now), 15 - weekday(ymd(now))),
      service = shop.services[0];
    const slot = slotsFor(shop, [service], date, "giulia", [], now)[0];
    const book = (offset) =>
      api("book", {
        shop: shop.id,
        name: "Guest",
        phone: "3900000011",
        email: "customer@example.test",
        notes: "Blue · 3900000011 · customer@example.test",
        date,
        staff: slot.person.id,
        start: slot.ms + offset,
        items: [service.id],
        lang: "zh",
        policy: policyVersion,
        revision: 1,
        early: true,
        accept: true,
        deposit: 500,
      });
    const pay = async (id) => {
      const raw = JSON.stringify({
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_mock",
            payment_status: "paid",
            metadata: { reservation: id },
            currency: "eur",
            amount_total: 500,
            client_reference_id: id,
            payment_intent: "intent_" + id,
          },
        },
      });
      const time = Math.floor(Date.now() / 1000),
        mac = createHmac("sha256", secret)
          .update(time + "." + raw)
          .digest("hex");
      return mf.dispatchFetch(origin + "/api/stripe", {
        method: "POST",
        headers: { "stripe-signature": "t=" + time + ",v1=" + mac },
        body: raw,
      });
    };
    const first = await book(0),
      hold = await book(60 * MIN);
    const { id, start } = first.order;
    const move = {
      action: "reschedule",
      id,
      date,
      start: start + 30 * MIN,
      previousStart: start,
      revision: 1,
    };
    assert.equal((await api("manage", move)).error, "state");
    assert.equal(events.size, 0);
    assert.equal((await pay(id)).status, 200);
    await pay(id);
    assert.deepEqual(writes, ["create"]);
    const confirmations = emails.slice(-2);
    assert.ok(confirmations[0].attachments[0].filename.endsWith(".ics"));
    assert.equal(confirmations[1].attachments, undefined);
    assert.ok(!confirmations[1].html.includes("calendar.google.com"));
    const options = await api("moveOptions", { id, date });
    assert.ok(options.times.some((t) => t.ms === move.start));
    assert.ok(
      !options.times.some((t) => t.ms === start || t.ms === hold.order.start),
    );
    const [event] = events.values();
    assert.equal(Date.parse(event.start.dateTime), start);
    assert.equal(event.start.timeZone, "Europe/Rome");
    assert.equal(event.visibility, "private");
    assert.equal(Date.parse(event.end.dateTime), first.order.end);
    assert.match(event.description, /Caparra versata/);
    assert.ok(event.description.includes("order=" + id));
    assert.match(event.description, /Blue/);
    for (const forbidden of [first.code, "3900000011", "customer@example.test"])
      assert.ok(!JSON.stringify(event).includes(forbidden));
    assert.equal((await api("manage", move, other)).error, "missing");
    assert.equal(
      (await api("manage", { ...move, start: hold.order.start })).error,
      "conflict",
    );
    assert.equal((await api("manage", move)).error, undefined);
    assert.equal((await api("manage", move)).error, "conflict");
    assert.equal(events.size, 1);
    assert.equal(Date.parse(events.get(event.id).start.dateTime), move.start);
    assert.deepEqual(writes, ["create", "move"]);
    const lookup = async () =>
      (await api("lookup", { code: first.code })).order;
    assert.equal((await lookup()).start, move.start);
    assert.equal((await lookup()).receipt.deposit, 500);
    assert.ok(!JSON.stringify(await lookup()).includes(event.id));
    assert.equal(
      (await api("cancel", { code: first.code })).order.status,
      "refunded",
    );
    assert.equal(events.size, 0);
    await pay(id);
    assert.deepEqual(writes, ["create", "move", "delete"]);
    fail = true;
    await pay(hold.order.id);
    fail = false;
    assert.equal(
      (await api("lookup", { code: hold.code })).order.status,
      "confirmed",
    );
    assert.equal((await info()).pending, 1);
    await api("calendarRetry");
    assert.equal((await info()).pending, 0);
    assert.equal(events.size, 1);
    assert.equal(writes.filter((w) => w === "create").length, 2);
    revoked = true;
    await api("manage", { id: hold.order.id, action: "refunding" });
    assert.equal((await info()).status, "reconnect");
    const original = subject;
    subject = randomUUID();
    revoked = false;
    assert.match(await callback(await begin()), /calendar=error/);
    subject = original;
    assert.match(await callback(await begin()), /calendar=connected/);
    await mf.dispatchFetch(origin + "/api/jobs", {
      method: "POST",
      headers: { authorization: "Bearer " + job },
    });
    assert.equal(events.size, 0);
    await api("calendarDisconnect");
    assert.equal((await info()).status, "disconnected");
    assert.equal(revocations, 1);
    // Disconnect pauses all writes. A later authorized reconnect backfills future paid visits.
    const extra = await book(120 * MIN);
    assert.equal((await pay(extra.order.id)).status, 200);
    assert.equal(events.size, 0);
    assert.match(await callback(await begin()), /calendar=connected/);
    assert.equal(events.size, 1);
    const [extraEvent] = events.values();
    // Never delete a foreign event, even if its ID matches. Once the marker
    // is restored, the authenticated retry job can finish the pending cancellation.
    const marker = extraEvent.extendedProperties.private;
    extraEvent.extendedProperties.private = { qingBooking: randomUUID() };
    assert.equal(
      (await api("withdraw", { code: extra.code })).order.status,
      "refunded",
    );
    assert.equal(events.size, 1);
    assert.equal((await info()).pending, 1);
    extraEvent.extendedProperties.private = marker;
    await run("UPDATE calendar_events SET retry=0");
    await mf.dispatchFetch(origin + "/api/jobs", {
      method: "POST",
      headers: { authorization: "Bearer " + job },
    });
    assert.equal(events.size, 0);
    assert.equal((await info()).pending, 0);
    // A connected shop in trial mode still never sends demo bookings to Google.
    const before = writes.length;
    shop.live = false;
    await run(
      "UPDATE shops SET profile=? WHERE id=?",
      JSON.stringify(shop),
      shop.id,
    );
    const demo = await book(0);
    assert.equal(
      (await api("pay", { code: demo.code })).order.status,
      "confirmed",
    );
    await api("calendarRetry");
    assert.equal(writes.length, before);
    assert.equal(events.size, 0);
    assert.deepEqual(unexpected, []);
  } finally {
    await mf.dispose();
  }
});
