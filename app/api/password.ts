import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { requireThat } from "./store";
function derive(password: string, salt: string) {
  return scryptSync(password, salt, 32, {
    N: 16384,
    r: 8,
    p: 5,
    maxmem: 32 * 1024 * 1024,
  });
}
export function makeVerifier(password: unknown) {
  requireThat(
    typeof password === "string" &&
      password.length <= 128 &&
      password.trim().length >= 12,
    "password",
  );
  const salt = randomBytes(16).toString("hex");
  return "s1:" + salt + ":" + derive(password, salt).toString("hex");
}
export function matches(
  account: { verifier: string } | null,
  password: unknown,
) {
  requireThat(
    typeof password === "string" &&
      password.length <= 128 &&
      password.length > 0,
    "credentials",
  );
  // Missing accounts take the same key derivation path.
  const [kind, salt, hash] = (
    account?.verifier || "s1:" + "0".repeat(32) + ":" + "0".repeat(64)
  ).split(":");
  const actual = derive(password, salt);
  return (
    timingSafeEqual(actual, Buffer.from(hash, "hex")) &&
    kind === "s1" &&
    !!account
  );
}
