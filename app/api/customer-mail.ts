import { env } from "cloudflare:workers";
import { randomBytes } from "node:crypto";
import { MIN, translate, type T } from "../model";
import { db, sql, digest, requireThat, throttle } from "./store";
import { makeVerifier } from "./password";
import { publicOrigin } from "./notifications";
const config = env as unknown as Record<string, string>;
export function emailEnabled() {
  try {
    return !!(config.RESEND_API_KEY && config.QING_MAIL_FROM && publicOrigin());
  } catch {
    return false;
  }
}

export async function sendLink(
  req: Request,
  email: string,
  reset: boolean,
  lang: unknown,
) {
  requireThat(emailEnabled(), "mail");
  await throttle(req, "customer-link", 12, 15 * MIN);
  const now = Date.now(),
    ttl = reset ? 30 : 60;
  const token = randomBytes(32).toString("hex"),
    hash = await digest(token);
  // Bound deliveries to this address across IPs. Never store the bearer token.
  const key = await digest(
    "customer-link/" + email + "/" + Math.floor(now / (15 * MIN)),
  );
  const [, limit] = await db().batch([
    sql("DELETE FROM customer_links WHERE expires<=?", now),
    sql(
      "INSERT INTO limits(id,n,expiry) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET n=n+1 RETURNING n",
      key,
      now + 15 * MIN,
    ),
  ]);
  const generic = { sent: true };
  if (Number((limit.results[0] as { n: number }).n) > 4) return generic;
  const account = await sql(
    "SELECT verified_at FROM customers WHERE email=?",
    email,
  ).first();
  if (reset ? !account : account?.verified_at != null) return generic;
  await sql(
    "INSERT INTO customer_links(hash,email,purpose,expires) VALUES (?,?,?,?)",
    hash,
    email,
    reset ? "reset" : "verify",
    now + ttl * MIN,
  ).run();
  const t = translate(lang === "en" || lang === "zh" ? lang : "it");
  const subject = reset
    ? t("Reimposta la password", "重设密码", "Reset your password")
    : t("Verifica la tua email", "验证邮箱", "Verify your email");
  try {
    await deliverLink(email, token, ttl, t, subject, "/#account=");
  } catch {
    await sql("DELETE FROM customer_links WHERE hash=?", hash).run();
    if (!reset) throw Error("mail");
  }
  return generic;
}

export async function deliverLink(
  email: string,
  token: string,
  ttl: number,
  t: T,
  subject: string,
  path: "/#account=" | "/?merchant=1#merchant-reset=",
) {
  const text =
    subject +
    " · Qing Nail\n\n" +
    publicOrigin() +
    path +
    token +
    "\n\n" +
    t(
      "Questo link monouso scade tra " +
        ttl +
        " minuti. Se non hai richiesto questa email, ignorala.",
      "链接仅可使用一次，" + ttl + " 分钟后过期。如非本人操作，请忽略。",
      "This one-time link expires in " +
        ttl +
        " minutes. Ignore this email if you did not request it.",
    );
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + config.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.QING_MAIL_FROM,
      to: [email],
      subject: "Qing Nail · " + subject,
      text,
    }),
  });
  requireThat(res.ok, "mail");
}

export async function finishLink(
  req: Request,
  token: unknown,
  password: unknown,
) {
  await throttle(req, "customer-finish", 15, 15 * MIN);
  requireThat(
    typeof token === "string" && /^[a-f0-9]{64}$/.test(token),
    "link",
  );
  const hash = await digest(token);
  const row = await sql(
    "SELECT email,purpose FROM customer_links WHERE hash=? AND expires>?",
    hash,
    Date.now(),
  ).first<{ email: string; purpose: string }>();
  requireThat(row, "link");
  const verifier = makeVerifier(password),
    now = Date.now();
  // D1 executes the entire batch transactionally. Recheck the token inside the write.
  const valid =
    "EXISTS(SELECT 1 FROM customer_links WHERE hash=? AND email=? AND expires>?)";
  const args = [hash, row.email, now] as const;
  const [result] = await db().batch([
    row.purpose === "reset"
      ? sql(
          "UPDATE customers SET verifier=?,verified_at=? WHERE email=? AND " +
            valid,
          verifier,
          now,
          row.email,
          ...args,
        )
      : sql(
          "INSERT INTO customers(id,email,verifier,created,verified_at) SELECT ?,?,?,?,? WHERE " +
            valid +
            " ON CONFLICT(email) DO UPDATE SET verifier=excluded.verifier,verified_at=excluded.verified_at WHERE customers.verified_at IS NULL",
          crypto.randomUUID(),
          row.email,
          verifier,
          now,
          now,
          ...args,
        ),
    sql(
      "DELETE FROM customer_sessions WHERE customer IN (SELECT id FROM customers WHERE email=? AND verifier=?)",
      row.email,
      verifier,
    ),
    sql(
      "DELETE FROM customer_links WHERE email=? AND " + valid,
      row.email,
      ...args,
    ),
  ]);
  requireThat(result.meta.changes === 1, "link");
  return { done: true };
}
