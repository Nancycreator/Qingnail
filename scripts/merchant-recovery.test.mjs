import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, scryptSync } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { Miniflare, Response } from "miniflare";

const origin = "https://booking.example.test";
async function fixture(t, mail = false) {
  const emails = [];
  const initial = randomUUID(),
    email = "merchant@example.test",
    salt = "1".repeat(32);
  const verifier =
    "s1:" +
    salt +
    ":" +
    scryptSync(initial, salt, 32, {
      N: 16384,
      r: 8,
      p: 5,
      maxmem: 32 * 1024 * 1024,
    }).toString("hex");
  const mf = new Miniflare({
    modules: [
      "dist/server/index.js",
      ...globSync("dist/server/**/*.js").filter(
        (p) => p !== "dist/server/index.js",
      ),
    ].map((path) => ({ path, type: "ESModule" })),
    modulesRoot: "dist/server",
    modulesRules: [{ type: "ESModule", include: ["**/*.js"] }],
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"],
    bindings: {
      QING_INITIAL_LOGIN: JSON.stringify({ email, verifier }),
      ...(mail
        ? {
            QING_PUBLIC_ORIGIN: origin,
            RESEND_API_KEY: randomUUID(),
            QING_MAIL_FROM: "shop@example.test",
          }
        : {}),
    },
    async outboundService(req) {
      assert.equal(req.url, "https://api.resend.com/emails");
      emails.push(await req.json());
      return Response.json({ id: randomUUID() });
    },
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const { tag } of JSON.parse(readFileSync("drizzle/meta/_journal.json"))
    .entries) {
    for (const sql of readFileSync("drizzle/" + tag + ".sql", "utf8").split(
      "--> statement-breakpoint",
    ))
      if (sql.trim()) await db.prepare(sql.trim()).run();
  }
  async function api(op, body = {}, cookie = "") {
    const r = await mf.dispatchFetch(origin + "/api", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ op, ...body }),
    });
    return {
      ...(await r.json()),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  return { api, db, email, initial, emails };
}
test("E-008: first login, offline backup code, session revocation and single-use rotation", async (t) => {
  const { api, db, email, initial } = await fixture(t);
  const password = randomUUID(),
    next = randomUUID();
  const account = await api("account");
  assert.equal(account.merchantMail, false);
  assert.equal((await api("merchantRecover", { email })).error, "mail");
  assert.equal(
    (await api("login", { email, password: initial })).mustChange,
    true,
  );
  const activation = await api("firstPassword", {
    email,
    password: initial,
    nextPassword: password,
  });
  assert.ok(activation.cookie);
  const code = activation.recoveryCode;
  assert.ok(code && code.replaceAll("-", "").length >= 32);
  const saved = await db
    .prepare("SELECT recovery_hash FROM merchants")
    .first("recovery_hash");
  assert.ok(saved && !saved.includes(code.replaceAll("-", "").toLowerCase()));
  const old = await api("login", { email, password });
  assert.ok(old.cookie && !old.recoveryCode);
  const finish = (extra = {}) =>
    api("merchantFinish", { email, code, password: next, ...extra });
  assert.equal((await finish({ email: "unknown@example.test" })).error, "link");
  assert.equal((await finish({ password: "x" })).error, "password");
  const answers = await Promise.all([finish(), finish()]);
  assert.equal(answers.filter((x) => x.done).length, 1);
  const good = answers.find((x) => x.done);
  assert.ok(good.recoveryCode && good.recoveryCode !== code);
  assert.ok(!good.cookie);
  assert.equal((await finish()).error, "link");
  for (const cookie of [old.cookie, activation.cookie])
    assert.equal((await api("account", {}, cookie)).anonymous, true);
  assert.equal((await api("login", { email, password })).error, "credentials");
  const login = await api("login", { email, password: next });
  assert.ok(login.cookie);
  const changed = await api(
    "changePassword",
    { password: next, nextPassword: randomUUID() },
    login.cookie,
  );
  assert.ok(changed.recoveryCode);
  assert.equal((await finish({ code: good.recoveryCode })).error, "link");
});
test("E-008: merchant mail uses its own token scope, expiry, version and generic replies", async (t) => {
  const { api, db, emails } = await fixture(t, true);
  const email = "salon@example.test",
    password = randomUUID(),
    next = randomUUID();
  const signup = await api("register", {
    email,
    password,
    person: "Test",
    name: "Studio",
  });
  assert.ok(signup.recoveryCode);
  const send = (address = email) =>
    api("merchantRecover", { email: address, lang: "zh" });
  assert.deepEqual(await send("missing@example.test"), await send());
  assert.equal(emails.length, 1);
  function token() {
    const msg = emails.at(-1);
    assert.deepEqual(msg.to, [email]);
    assert.ok(msg.text.includes(origin + "/?merchant=1#merchant-reset="));
    return msg.text.match(/#merchant-reset=([a-f0-9]{64})/)[1];
  }
  const expire = token();
  const finish = (token) => api("merchantFinish", { token, password: next });
  await db.prepare("UPDATE merchant_links SET expires=0").run();
  assert.equal((await finish(expire)).error, "link");
  await send();
  const earlier = token();
  assert.equal(
    (await api("customerFinish", { token: earlier, password: next })).error,
    "link",
  );
  await send();
  const latest = token();
  assert.equal((await finish(latest)).done, true);
  for (const key of [earlier, latest])
    assert.equal((await finish(key)).error, "link");
  assert.equal(
    (
      await api("merchantFinish", {
        code: signup.recoveryCode,
        email,
        password,
      })
    ).error,
    "link",
  );
  assert.equal((await api("account", {}, signup.cookie)).anonymous, true);
  assert.ok((await api("login", { email, password: next })).cookie);
});
