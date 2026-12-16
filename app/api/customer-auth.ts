import { randomBytes } from "node:crypto";
import { z } from "zod";
import { DAY, MIN } from "../model";
import {
  db,
  sql,
  digest,
  requireThat,
  throttle,
  view,
  type Row,
} from "./store";
import { makeVerifier, matches } from "./password";

import { emailEnabled, sendLink, finishLink } from "./customer-mail";
const cookieName = "__Host-qing-customer";
const duration = 14 * DAY;
const emailAddress = z
  .string()
  .trim()
  .email()
  .max(120)
  .transform((s) => s.toLowerCase());
type Customer = { id: string; email: string };
async function sessionHash(req: Request) {
  const token = req.headers
    .get("cookie")
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}
function setCookie(headers: Headers, value = "") {
  headers.set(
    "Set-Cookie",
    cookieName +
      "=" +
      value +
      "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
      (value ? duration / 1000 : 0),
  );
}
export async function customerSession(req: Request) {
  const hash = await sessionHash(req);
  return hash
    ? sql(
        "SELECT c.id,c.email FROM customers c JOIN customer_sessions s ON c.id=s.customer WHERE s.hash=? AND s.expires>? AND (?=0 OR c.verified_at IS NOT NULL)",
        hash,
        Date.now(),
        Number(emailEnabled()),
      ).first<Customer>()
    : null;
}
export async function customerAuth(
  req: Request,
  headers: Headers,
  body: Record<string, unknown>,
) {
  const { op, password } = body;
  if (op === "customerSession") {
    const customer = await customerSession(req);
    return {
      mail: emailEnabled(),
      customer: customer ? { email: customer.email } : null,
    };
  }
  if (op === "customerLogout") {
    const hash = await sessionHash(req);
    if (hash)
      await sql("DELETE FROM customer_sessions WHERE hash=?", hash).run();
    setCookie(headers);
    return { customer: null };
  }
  if (op === "customerOrders") {
    const customer = await customerSession(req);
    requireThat(customer, "auth");
    const orders = await sql(
      "SELECT * FROM bookings WHERE customer=? ORDER BY created DESC LIMIT 100",
      customer.id,
    ).all<Row>();
    return { orders: orders.results.map(view) };
  }
  if (op === "customerFinish") return finishLink(req, body.token, password);
  if (op === "customerRecover" || (op === "customerRegister" && emailEnabled()))
    return sendLink(
      req,
      emailAddress.parse(body.email),
      op === "customerRecover",
      body.lang,
    );
  requireThat(op === "customerRegister" || op === "customerLogin");
  const email = emailAddress.parse(body.email);
  const signup = op === "customerRegister";
  await throttle(
    req,
    signup ? "customer-create" : "customer-login",
    signup ? 8 : 20,
    15 * MIN,
  );
  let id: string, verifier: string;
  if (signup) {
    id = crypto.randomUUID();
    verifier = makeVerifier(password);
    const result = await sql(
      "INSERT OR IGNORE INTO customers (id,email,verifier,created) VALUES(?,?,?,?)",
      id,
      email,
      verifier,
      Date.now(),
    ).run();
    requireThat(result.meta.changes, "used");
  } else {
    const account = await sql(
      "SELECT id,verifier,verified_at FROM customers WHERE email=?",
      email,
    ).first<{ id: string; verifier: string; verified_at: number | null }>();
    requireThat(matches(account, password) && account, "credentials");
    if (emailEnabled() && !account.verified_at)
      return sendLink(req, email, false, body.lang);
    id = account.id;
    verifier = account.verifier;
  }
  const token = randomBytes(32).toString("hex");
  const [, grant] = await db().batch([
    sql(
      "DELETE FROM customer_sessions WHERE expires<=? OR hash=?",
      Date.now(),
      await sessionHash(req),
    ),
    sql(
      "INSERT INTO customer_sessions(hash,customer,expires) SELECT ?,id,? FROM customers WHERE id=? AND verifier=?",
      await digest(token),
      Date.now() + duration,
      id,
      verifier,
    ),
  ]);
  requireThat(grant.meta.changes, "credentials");
  setCookie(headers, token);
  return { customer: { email } };
}
