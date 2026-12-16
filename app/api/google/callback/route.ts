import { finish } from "../oauth";
import { syncCalendar } from "../sync";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  let outcome = "error";
  try {
    const shop = await finish(req);
    outcome = "connected";
    await syncCalendar({ shop, manual: true });
  } catch {
    /* Never return authorization codes, tokens or provider responses. */
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: "/?merchant=1&calendar=" + outcome,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
