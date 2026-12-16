import type { Order } from "./model";

function utc(ms: number) {
  return new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
}
function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/[,;]/g, "\\$&");
}
function fold(line: string) {
  const encoder = new TextEncoder();
  let out = "",
    len = 0;
  for (const char of line) {
    const n = encoder.encode(char).length;
    if (len + n > 75) {
      out += "\r\n ";
      len = 1;
    }
    out += char;
    len += n;
  }
  return out;
}
export function calendar(
  order: Order,
  detailsUrl: string,
  description: string,
) {
  const r = order.receipt;
  const title = r.salon + " · " + r.person;
  const start = utc(order.start),
    end = utc(order.end);
  const details = [description, r.notes, detailsUrl].filter(Boolean).join("\n");
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: start + "/" + end,
    location: r.address,
    details,
  });
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Qing Nail//Booking//IT",
    "BEGIN:VEVENT",
    "UID:" + order.id + "@qing-nail",
    "DTSTAMP:" + utc(order.changed),
    "DTSTART:" + start,
    "DTEND:" + end,
    "SUMMARY:" + escapeText(title),
    "DESCRIPTION:" + escapeText(details),
    "LOCATION:" + escapeText(r.address),
    "URL:" + detailsUrl,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
  return {
    ics,
    google: "https://calendar.google.com/calendar/render?" + query,
  };
}
