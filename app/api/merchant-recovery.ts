import { randomBytes } from "node:crypto";
import { z } from "zod";
import { MIN, translate } from "../model";
import { db, digest, requireThat, sql, throttle } from "./store";
import { makeVerifier } from "./password";
import { deliverLink, emailEnabled } from "./customer-mail";

const address = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const backupDigest = (code: string) => digest("merchant-backup/" + code);
export async function newBackup() {
  const raw = randomBytes(16).toString("hex");
  return {
    code: raw.toUpperCase().match(/.{4}/g)!.join("-"),
    hash: await backupDigest(raw),
  };
}
type Merchant = { owner: string; version: number };
type Fields = Record<string, unknown>;

export async function recoverMerchant(req: Request, b: Fields) {
  requireThat(emailEnabled(), "mail");
  await throttle(req, "merchant-link", 12, 15 * MIN);
  const email = address.parse(b.email),
    now = Date.now();
  const bucket = await digest(
    "merchant-link/" + email + "/" + Math.floor(now / (15 * MIN)),
  );
  const [, limit] = await db().batch([
    sql("DELETE FROM merchant_links WHERE expires<=?", now),
    sql(
      "INSERT INTO limits(id,n,expiry) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET n=n+1 RETURNING n",
      bucket,
      now + 15 * MIN,
    ),
  ]);
  const generic = { sent: true };
  if (Number((limit.results[0] as { n: number }).n) > 4) return generic;
  const token = randomBytes(32).toString("hex"),
    hash = await digest(token);
  const inserted = await sql(
    "INSERT INTO merchant_links(hash,owner,version,expires) SELECT ?,owner,version,? FROM merchants WHERE email=? AND initial=0",
    hash,
    now + 30 * MIN,
    email,
  ).run();
  if (!inserted.meta.changes) return generic;
  const t = translate(b.lang === "zh" || b.lang === "en" ? b.lang : "it");
  try {
    await deliverLink(
      email,
      token,
      30,
      t,
      t(
        "Reimposta la password del salone",
        "重置商家密码",
        "Reset your merchant password",
      ),
      "/?merchant=1#merchant-reset=",
    );
  } catch {
    await sql("DELETE FROM merchant_links WHERE hash=?", hash).run();
  }
  return generic;
}

export async function finishMerchant(req: Request, b: Fields) {
  await throttle(req, "merchant-finish", 12, 15 * MIN);
  let proof: string, args: string[];
  if (b.token !== undefined) {
    requireThat(
      typeof b.token === "string" && /^[a-f0-9]{64}$/.test(b.token),
      "link",
    );
    proof =
      "EXISTS(SELECT 1 FROM merchant_links l WHERE l.hash=? AND l.owner=merchants.owner AND l.version=merchants.version AND l.expires>?)";
    args = [await digest(b.token)];
  } else {
    requireThat(typeof b.code === "string" && b.code.length <= 80, "link");
    const code = b.code.replace(/[\s-]/g, "").toLowerCase();
    requireThat(/^[a-f0-9]{32}$/.test(code), "link");
    proof = "email=? AND recovery_hash=?";
    args = [address.parse(b.email), await backupDigest(code)];
  }
  const parameters = () =>
    b.token !== undefined ? [...args, Date.now()] : args;
  const a = await sql(
    "SELECT owner,version FROM merchants WHERE initial=0 AND " + proof,
    ...parameters(),
  ).first<Merchant>();
  requireThat(a, "link");
  const verifier = makeVerifier(b.password),
    backup = await newBackup();
  // Only the transaction that still owns the current proof can rotate credentials.
  const [changed] = await db().batch([
    sql(
      "UPDATE merchants SET verifier=?,recovery_hash=?,version=version+1 WHERE owner=? AND version=? AND initial=0 AND " +
        proof,
      verifier,
      backup.hash,
      a.owner,
      a.version,
      ...parameters(),
    ),
    sql(
      "DELETE FROM merchant_sessions WHERE owner=? AND version<=? AND EXISTS(SELECT 1 FROM merchants WHERE owner=? AND verifier=?)",
      a.owner,
      a.version,
      a.owner,
      verifier,
    ),
    sql(
      "DELETE FROM merchant_links WHERE owner=? AND version<=? AND EXISTS(SELECT 1 FROM merchants WHERE owner=? AND verifier=?)",
      a.owner,
      a.version,
      a.owner,
      verifier,
    ),
  ]);
  requireThat(changed.meta.changes === 1, "link");
  return { done: true, recoveryCode: backup.code };
}
