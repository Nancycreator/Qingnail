import { env } from "cloudflare:workers";
import { dateText } from "../../model";
import { sql, requireThat, type Row } from "../store";
import { decide } from "../approval";
import { validDecision } from "../signature";
import { mailReady } from "../notifications";

function page(content: string, status = 200) {
  return new Response(
    '<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Qing Nail</title><body><main><h1>Qing Nail</h1>' +
      content +
      "</main></body></html>",
    {
      status,
      headers: {
        "Content-Type": "text/html;charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}
async function decision(req: Request, submit: boolean) {
  try {
    const query = new URL(req.url).searchParams;
    const id = query.get("id"),
      action = query.get("action") || "",
      sig = query.get("sig") || "";
    requireThat(mailReady() && id);
    const row = await sql(
      "SELECT * FROM bookings WHERE id=? AND mode='stripe' AND status='awaiting_approval'",
      id,
    ).first<Row>();
    const key = (env as unknown as Record<string, string>).QING_LINK_SECRET;
    requireThat(row && validDecision(row, action, sig, key, Date.now()));
    const approve = action === "approve";
    if (!submit)
      return page(
        "<p>" +
          dateText(row.start, "it") +
          " · Europe/Rome · #" +
          row.id.slice(0, 8) +
          '</p><form method="post"><button name="confirm" value="yes">' +
          (approve ? "Conferma approvazione" : "Conferma rifiuto") +
          "</button></form>",
      );
    requireThat((await req.formData()).get("confirm") === "yes");
    await decide(row, action);
    return page(
      approve
        ? "Richiesta approvata. In attesa del pagamento."
        : "Richiesta rifiutata. Orario liberato.",
    );
  } catch {
    return page("Link non valido, già utilizzato o scaduto.", 400);
  }
}
export const GET = (req: Request) => decision(req, false);
export const POST = (req: Request) => decision(req, true);
