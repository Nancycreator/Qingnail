import { env } from "cloudflare:workers";
import { Buffer } from "node:buffer";
import { calendar } from "../calendar";
import {
  dateText,
  money,
  translate,
  shopPath,
  serviceLabel,
  priceLabel,
  awaiting,
} from "../model";
import { signDecision } from "./signature";
import { sql, requireThat, view, type Row } from "./store";

const config = env as unknown as Record<string, string>;
export function publicOrigin() {
  const url = new URL(config.QING_PUBLIC_ORIGIN);
  requireThat(
    url.protocol === "https:" && url.origin === config.QING_PUBLIC_ORIGIN,
  );
  return url.origin;
}
export function mailReady() {
  try {
    return !!(
      config.RESEND_API_KEY &&
      config.QING_MAIL_FROM &&
      config.QING_LINK_SECRET?.length >= 32 &&
      config.QING_JOB_SECRET?.length >= 32 &&
      publicOrigin()
    );
  } catch {
    return false;
  }
}
const esc = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function button(label: string, url: string) {
  return (
    '<p><a style="color:#71314d;font-weight:bold" href="' +
    esc(url) +
    '">' +
    esc(label) +
    "</a></p>"
  );
}
async function send(row: Row, owner: boolean) {
  const order = view(row),
    r = order.receipt,
    l = owner ? "it" : r.lang,
    t = translate(l);
  const to = owner
    ? await sql(
        "SELECT m.email FROM merchants m JOIN shops s ON s.owner=m.owner WHERE s.id=?",
        row.shop,
      ).first<string>("email")
    : r.email;
  requireThat(to);
  const site = publicOrigin();
  const items = r.items.map((x) => serviceLabel(x, l)).join(" + ");
  const total = priceLabel(
    r.total,
    r.items.some((x) => x.quote),
    l,
  );
  const price =
    total + " · " + t("Caparra", "定金", "Deposit") + " " + money(r.deposit, l);
  let subject: string,
    body = "",
    attachments;
  switch (row.status) {
    case "awaiting_approval": {
      subject = "Nuova richiesta · Rispondi entro " + dateText(row.expires, l);
      for (const action of ["approve", "reject"]) {
        const query = new URLSearchParams({
          id: row.id,
          action,
          sig: signDecision(row, action, config.QING_LINK_SECRET),
        });
        body += button(
          action === "approve" ? "Approva" : "Rifiuta",
          site + "/api/decision?" + query,
        );
      }
      break;
    }
    case "awaiting_payment": {
      const { paymentLink } = await import("./pay");
      const url = await paymentLink(row);
      subject =
        t(
          "Richiesta approvata · Paga entro ",
          "预约申请已通过，请在此时间前付款 ",
          "Request approved · Pay by ",
        ) + dateText(row.expires, l);
      body = button(
        t("Paga la caparra", "支付定金", "Pay deposit") +
          " " +
          money(r.deposit, l),
        url,
      );
      break;
    }
    case "confirmed": {
      subject = t("Prenotazione confermata", "预约已确认", "Booking confirmed");
      const details = new URL(shopPath(row.shop), site);
      if (owner) details.searchParams.set("merchant", "1");
      details.searchParams.set("order", row.id);
      // Connected owners already have a managed event. A second manual import
      // would create a copy we could not update when the visit moves.
      if (
        owner &&
        (await sql(
          "SELECT shop FROM calendar_links WHERE shop=? AND status='connected'",
          row.shop,
        ).first())
      ) {
        body =
          "<p>Sincronizzazione Google Calendar attiva. Controlla lo stato nell’area business.</p>" +
          button("Prenotazione", details.href);
        break;
      }
      const event = calendar(
        order,
        details.href,
        items + "\n" + price + " · " + t("pagata", "已付", "paid"),
      );
      attachments = [
        {
          filename: "qing-nail.ics",
          content: Buffer.from(event.ics).toString("base64"),
        },
      ];
      body =
        button(
          t(
            "Aggiungi a Google Calendar",
            "添加到 Google 日历",
            "Add to Google Calendar",
          ),
          event.google,
        ) +
        button(t("Prenotazione", "查看预约", "Booking details"), details.href);
      break;
    }
    case "rejected":
      subject = t(
        "Richiesta rifiutata · Nessun addebito",
        "商家未接受预约，未扣款",
        "Request declined · No charge",
      );
      break;
    case "expired":
      subject = t(
        "Richiesta scaduta · Orario liberato",
        "预约已超时，时段已释放",
        "Booking expired · Slot released",
      );
      break;
    default:
      return;
  }
  const current = await sql(
    "SELECT id FROM bookings WHERE id=? AND status=? AND mail=?",
    row.id,
    row.status,
    row.mail,
  ).first();
  if (!current || (awaiting(row.status) && row.expires <= Date.now())) return;
  const html =
    "<h2>" +
    esc(subject) +
    "</h2><p>" +
    esc(
      r.salon +
        " · " +
        r.person +
        " · " +
        dateText(row.start, l) +
        " (Europe/Rome)",
    ) +
    "</p><p>" +
    esc(items) +
    "</p><p>" +
    esc(price) +
    "</p>" +
    body;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + config.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": [
        row.id,
        row.status,
        owner ? "salon" : "customer",
      ].join("/"),
    },
    body: JSON.stringify({
      from: config.QING_MAIL_FROM,
      to: [to],
      subject,
      html,
      attachments,
    }),
    signal: AbortSignal.timeout(6000),
  });
  requireThat(response.ok);
}
// A failed delivery leaves the message on the row for the scheduled retry.
export async function dispatch(row: Row) {
  if (row.mode !== "stripe" || !mailReady() || !row.mail) return;
  const ownerOnly =
    row.status === "confirmed" && row.mail === "confirmed:owner";
  if (!ownerOnly && row.mail !== row.status) return;
  try {
    if (!ownerOnly) {
      await send(row, row.status === "awaiting_approval");
      if (row.status === "confirmed") {
        const marked = await sql(
          "UPDATE bookings SET mail='confirmed:owner' WHERE id=? AND mail='confirmed' AND status='confirmed'",
          row.id,
        ).run();
        if (!marked.meta.changes) return;
        row = { ...row, mail: "confirmed:owner" };
      }
    }
    if (row.status === "confirmed") await send(row, true);
    await sql(
      "UPDATE bookings SET mail=NULL WHERE id=? AND mail=? AND status=?",
      row.id,
      row.mail,
      row.status,
    ).run();
  } catch {
    console.warn("Booking notification queued for retry", row.status);
  }
}
