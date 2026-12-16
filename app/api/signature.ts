import { createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
type Hold = { id: string; shop: string; expires: number };
export function signDecision(row: Hold, action: string, key: string) {
  return createHmac("sha256", key)
    .update(
      JSON.stringify(["decision-v1", row.shop, row.id, action, row.expires]),
    )
    .digest("hex");
}
export function validDecision(
  row: Hold,
  action: string,
  signature: string,
  key: string,
  now: number,
) {
  return (
    (action === "approve" || action === "reject") &&
    row.expires > now &&
    /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(signDecision(row, action, key), "hex"),
    )
  );
}
