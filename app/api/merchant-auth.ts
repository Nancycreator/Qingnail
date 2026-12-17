import { newBackup } from "./merchant-recovery";
import { emailEnabled } from "./customer-mail";
import { env } from "cloudflare:workers";
import { randomBytes } from "node:crypto";
import { makeVerifier, matches } from "./password";
import { z } from "zod";
import { db, sql, requireThat, digest, throttle } from "./store";
import { seed, freshShop } from "../seed";
import { MIN } from "../model";

type Account = {
  owner: string;
  email: string;
  verifier: string;
  initial: number;
  version: number;
};
type Fields = Record<string, unknown>;
const address = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const ownerId = "merchant:qing-nail";
const hours = 12;
const cookieName = "__Host-salon";
const lifetime = hours * 3600;
function cookie(token: string) {
  return (
    cookieName +
    "=" +
    token +
    "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
    (token ? lifetime : 0)
  );
}
async function initialize() {
  if (!env.QING_INITIAL_LOGIN) return;
  if (await sql("SELECT owner FROM merchants WHERE owner=?", ownerId).first())
    return;
  const { email, verifier } = JSON.parse(env.QING_INITIAL_LOGIN);
  const normalized = address.parse(email);
  requireThat(/^s1:[a-f0-9]{32}:[a-f0-9]{64}$/.test(verifier));
  // Only create an unclaimed shop. Never replace an owner, profile, or changed password.
  const profile = { ...seed, revision: 1 };
  await db().batch([
    sql(
      "INSERT OR IGNORE INTO shops(id,owner,profile,revision) SELECT ?,?,?,1 WHERE NOT EXISTS(SELECT 1 FROM merchants WHERE email=?)",
      seed.id,
      ownerId,
      JSON.stringify(profile),
      normalized,
    ),
    sql(
      "INSERT OR IGNORE INTO merchants(owner,email,verifier,initial,version) SELECT owner,?,?,1,1 FROM shops WHERE owner=? AND id=?",
      normalized,
      verifier,
      ownerId,
      seed.id,
    ),
  ]);
}
export async function cookieHash(req: Request) {
  const value = (req.headers.get("cookie") || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? await digest(value) : null;
}
async function session(req: Request) {
  const hash = await cookieHash(req);
  if (!hash) return null;
  return sql(
    `SELECT m.* FROM merchant_sessions s JOIN merchants m ON m.owner=s.owner AND m.version=s.version
 WHERE s.hash=? AND s.expires>? AND m.initial=0`,
    hash,
    Date.now(),
  ).first<Account>();
}
async function grant(a: Account, headers: Headers) {
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  const grants = await db().batch([
    sql("DELETE FROM merchant_sessions WHERE expires<=?", now),
    sql(
      "INSERT INTO merchant_sessions(hash,owner,version,expires) SELECT ?,owner,version,? FROM merchants WHERE owner=? AND version=? AND initial=0",
      await digest(token),
      now + lifetime * 1000,
      a.owner,
      a.version,
    ),
  ]);
  requireThat(grants[1].meta.changes, "auth");
  headers.set("Set-Cookie", cookie(token));
}
async function update(
  a: Account,
  password: unknown,
  next: unknown,
  headers: Headers,
) {
  requireThat(password !== next, "different");
  const verifier = makeVerifier(next);
  const backup = await newBackup();
  const outcome = await db().batch([
    sql(
      "UPDATE merchants SET verifier=?, recovery_hash=?, initial=0,version=version+1 WHERE owner=? AND version=? AND verifier=?",
      verifier,
      backup.hash,
      a.owner,
      a.version,
      a.verifier,
    ),
    sql(
      "DELETE FROM merchant_sessions WHERE owner=? AND version<=?",
      a.owner,
      a.version,
    ),
  ]);
  requireThat(outcome[0].meta.changes === 1, "auth");
  await grant({ ...a, initial: 0, version: a.version + 1 }, headers);
  return { done: true, recoveryCode: backup.code };
}
export async function merchantAuth(
  req: Request,
  fields: Fields,
  headers: Headers,
) {
  const { op, password, nextPassword } = fields;
  if (op === "logout") {
    const hash = await cookieHash(req);
    if (hash)
      await sql("DELETE FROM merchant_sessions WHERE hash=?", hash).run();
    headers.set("Set-Cookie", cookie(""));
    return { done: true };
  }
  if (
    op === "account" ||
    op === "register" ||
    op === "login" ||
    op === "firstPassword"
  )
    await initialize();
  if (op === "register") {
    await throttle(req, "createShop", 5, 60 * MIN);
    const email = address.parse(fields.email);
    const name = z.string().trim().min(2).max(60).parse(fields.name);
    const person = z.string().trim().min(1).max(50).parse(fields.person);
    const verifier = makeVerifier(password);
    const backup = await newBackup();
    const owner = "merchant:" + crypto.randomUUID();
    const shop = freshShop(
      "salon-" + crypto.randomUUID().slice(0, 12),
      name,
      person,
    );
    const result = await db().batch([
      sql(
        "INSERT OR IGNORE INTO merchants(owner,email,verifier,initial,version,recovery_hash) VALUES(?,?,?,0,1,?)",
        owner,
        email,
        verifier,
        backup.hash,
      ),
      sql(
        "INSERT INTO shops(id,owner,profile,revision) SELECT ?,owner,?,1 FROM merchants WHERE owner=? AND email=?",
        shop.id,
        JSON.stringify(shop),
        owner,
        email,
      ),
    ]);
    requireThat(result[0].meta.changes && result[1].meta.changes, "used");
    await grant({ owner, email, verifier, initial: 0, version: 1 }, headers);
    return { done: true, recoveryCode: backup.code };
  }
  if (op === "login" || op === "firstPassword") {
    await throttle(req, "merchantLogin", 18, 15 * MIN);
    const email = address.parse(fields.email);
    const a = await sql(
      "SELECT * FROM merchants WHERE email=?",
      email,
    ).first<Account>();
    const ok = matches(a, password);
    requireThat(a && ok, "credentials");
    if (op === "firstPassword") {
      requireThat(a.initial === 1, "auth");
      return update(a, password, nextPassword, headers);
    } else if (a.initial) {
      // No session or customer data is available until the initial password is replaced.
      return { mustChange: true };
    } else await grant(a, headers);
    return { done: true };
  }
  const a = await session(req);
  if (op === "account" && !a)
    return { anonymous: true, merchantMail: emailEnabled() };
  requireThat(a, "auth");
  if (op === "changePassword") {
    await throttle(req, "merchantPassword", 10, 15 * MIN);
    requireThat(matches(a, password), "credentials");
    return update(a, password, nextPassword, headers);
  }
  return { owner: a.owner, email: a.email };
}
