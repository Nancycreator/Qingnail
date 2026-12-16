import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { Miniflare, Response } from "miniflare";

test("E-003: email proof before registration, one-use links and revocation", async () => {
  const origin = "https://booking.example.test",
    emails = [];
  let fail = false;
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
      RESEND_API_KEY: randomUUID(),
      QING_MAIL_FROM: "shop@example.test",
    },
    async outboundService(req) {
      assert.equal(req.url, "https://api.resend.com/emails");
      if (fail) return new Response(null, { status: 503 });
      emails.push(await req.json());
      return Response.json({ id: randomUUID() });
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
    const email = "test@example.test",
      password = randomUUID(),
      next = randomUUID();
    assert.equal((await api("customerSession")).mail, true);
    const signup = await api("customerRegister", { email, lang: "zh" });
    assert.equal(signup.sent, true, signup.error);
    assert.equal(signup.cookie, undefined);
    assert.equal(
      (await api("customerLogin", { email, password })).error,
      "credentials",
    );
    function link() {
      const msg = emails.at(-1);
      assert.deepEqual(msg.to, [email]);
      assert.ok(msg.text.includes(origin + "/#account="));
      return msg.text.match(/#account=([a-f0-9]{64})/)[1];
    }
    const finish = (token) => api("customerFinish", { token, password });
    const token = link();
    assert.equal(
      (await api("customerFinish", { token, password: "123" })).error,
      "password",
    );
    assert.equal((await finish(token)).done, true);
    assert.equal((await finish(token)).error, "link");
    const { cookie } = await api("customerLogin", { email, password });
    assert.ok(cookie);
    assert.equal(
      (await api("customerRecover", { email: "nobody@example.test" })).sent,
      true,
    );
    assert.equal(emails.length, 1);
    const recover = () => api("customerRecover", { email });
    await recover();
    const old = link();
    await db.prepare("UPDATE customer_links SET expires=0").run();
    assert.equal((await finish(old)).error, "link");
    await recover();
    const reset = link();
    const answers = await Promise.all(
      [1, 2].map(() => api("customerFinish", { token: reset, password: next })),
    );
    assert.equal(answers.filter((x) => x.done).length, 1);
    assert.equal((await api("customerSession", {}, cookie)).customer, null);
    assert.equal(
      (await api("customerLogin", { email, password })).error,
      "credentials",
    );
    assert.ok((await api("customerLogin", { email, password: next })).cookie);
    fail = true;
    assert.equal(
      (await api("customerRegister", { email: "new@example.test" })).error,
      "mail",
    );
    assert.equal(
      await db.prepare("SELECT count(*) n FROM customer_links").first("n"),
      0,
    );
  } finally {
    await mf.dispose();
  }
});
