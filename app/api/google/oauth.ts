import { env } from "cloudflare:workers";
import { Buffer } from "node:buffer";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { MIN } from "../../model";
import { cookieHash, merchantAuth } from "../merchant-auth";
import { digest, managed, sql, requireThat } from "../store";
import { publicOrigin } from "../notifications";

const config = env as unknown as Record<string, string>;
const scope = "https://www.googleapis.com/auth/calendar.events.owned";
const callback = () => publicOrigin() + "/api/google/callback";
const key = () => Buffer.from(config.QING_CALENDAR_KEY, "base64");
export function configured() {
  try {
    return !!(
      config.GOOGLE_CLIENT_ID &&
      config.GOOGLE_CLIENT_SECRET &&
      key().length === 32 &&
      publicOrigin()
    );
  } catch {
    return false;
  }
}
const verifier = (state: string) =>
  createHmac("sha256", key())
    .update("google-pkce:" + state)
    .digest("base64url");
async function encryptionKey() {
  return crypto.subtle.importKey(
    "raw",
    new Uint8Array(key()),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
const context = (shop: string) =>
  new TextEncoder().encode("qing-calendar:v1:" + shop);
async function seal(shop: string, token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: context(shop) },
    await encryptionKey(),
    new TextEncoder().encode(token),
  );
  return Buffer.concat([iv, new Uint8Array(bytes)]).toString("base64");
}
async function unseal(shop: string, sealed: string) {
  const bytes = new Uint8Array(Buffer.from(sealed, "base64"));
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: context(shop) },
    await encryptionKey(),
    bytes.slice(12),
  );
  return new TextDecoder().decode(data);
}
export async function begin(req: Request, shop: string) {
  const session = await cookieHash(req);
  requireThat(configured() && session, "calendar");
  const state = randomBytes(32).toString("base64url");
  const saved = await sql(
    `INSERT INTO calendar_links(shop,state,session,expires) VALUES (?,?,?,?)
 ON CONFLICT(shop) DO UPDATE SET state=excluded.state,session=excluded.session,expires=excluded.expires
 WHERE status!='connected'`,
    shop,
    await digest(state),
    session,
    Date.now() + 10 * MIN,
  ).run();
  requireThat(saved.meta.changes, "state");
  const params = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    redirect_uri: callback(),
    response_type: "code",
    scope: "openid " + scope,
    access_type: "offline",
    prompt: "consent select_account",
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256")
      .update(verifier(state))
      .digest("base64url"),
  });
  return { url: "https://accounts.google.com/o/oauth2/v2/auth?" + params };
}
async function exchange(fields: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.GOOGLE_CLIENT_ID,
      client_secret: config.GOOGLE_CLIENT_SECRET,
      ...fields,
    }),
    signal: AbortSignal.timeout(6000),
    redirect: "manual",
  });
  const result = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
    error?: string;
  };
  if (!response.ok || !result.access_token)
    throw new Error(
      result.error === "invalid_grant" ? "reconnect" : "calendar",
    );
  return result;
}
export async function finish(req: Request) {
  const query = new URL(req.url).searchParams;
  const code = query.get("code"),
    state = query.get("state"),
    session = await cookieHash(req);
  requireThat(configured() && session && state && code && !query.has("error"));
  const auth = await merchantAuth(req, { op: "reload" }, new Headers());
  requireThat("owner" in auth && auth.owner);
  const shop = await managed(auth.owner);
  requireThat(shop);
  // Consume once before exchange. A later disconnect or login supersedes an in-flight handshake.
  const claim = crypto.randomUUID();
  const linked = await sql(
    `UPDATE calendar_links SET state=? WHERE shop=? AND state=? AND session=? AND expires>? RETURNING subject`,
    claim,
    shop.id,
    await digest(state),
    session,
    Date.now(),
  ).first<{ subject: string | null }>();
  requireThat(linked);
  const tokens = await exchange({
    grant_type: "authorization_code",
    code,
    redirect_uri: callback(),
    code_verifier: verifier(state),
  });
  requireThat(tokens.refresh_token && tokens.scope?.split(" ").includes(scope));
  const profile = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      headers: { Authorization: "Bearer " + tokens.access_token },
      signal: AbortSignal.timeout(5000),
      redirect: "manual",
    },
  );
  requireThat(profile.ok);
  const { sub } = (await profile.json()) as { sub: string };
  requireThat(typeof sub === "string" && sub.length);
  const identity = await digest("google:" + sub);
  requireThat(!linked.subject || identity === linked.subject);
  const result = await sql(
    `UPDATE calendar_links SET status='connected',token=?,subject=?,state=NULL,session=NULL,expires=NULL
  WHERE shop=? AND state=? AND session=? AND expires>? AND EXISTS(SELECT 1 FROM merchant_sessions WHERE hash=? AND owner=? AND expires>?)`,
    await seal(shop.id, tokens.refresh_token),
    identity,
    shop.id,
    claim,
    session,
    Date.now(),
    session,
    auth.owner,
    Date.now(),
  ).run();
  requireThat(result.meta.changes);
  return shop.id;
}
export async function accessToken(shop: string, sealed: string) {
  try {
    const result = await exchange({
      grant_type: "refresh_token",
      refresh_token: await unseal(shop, sealed),
    });
    return result.access_token!;
  } catch (e) {
    if (e instanceof Error && e.message === "reconnect")
      await invalidate(shop, sealed);
    throw e;
  }
}
export async function invalidate(shop: string, sealed: string) {
  await sql(
    "UPDATE calendar_links SET status='reconnect',token=NULL WHERE shop=? AND token=?",
    shop,
    sealed,
  ).run();
}
export async function disconnect(shop: string) {
  const row = await sql(
    "SELECT token,subject FROM calendar_links WHERE shop=?",
    shop,
  ).first<{ token: string; subject: string }>();
  await sql(
    "UPDATE calendar_links SET status='disconnected',token=NULL,state=NULL,session=NULL,expires=NULL WHERE shop=?",
    shop,
  ).run();
  if (!row?.token) return;
  // Google revocation can affect other grants for the same account and project.
  if (
    await sql(
      "SELECT shop FROM calendar_links WHERE subject=? AND token IS NOT NULL",
      row.subject,
    ).first()
  )
    return;
  try {
    const revoked = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      body: new URLSearchParams({ token: await unseal(shop, row.token) }),
      signal: AbortSignal.timeout(5000),
      redirect: "manual",
    });
    if (!revoked.ok) return "manual";
  } catch {
    return "manual";
  }
}
