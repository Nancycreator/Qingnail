// Parse the base amount before looking at optional extras. Keep the original
// line in the merchant's notes so OCR can always be checked before import.
export function parsePriceLine(raw: string) {
  const line = raw
    .trim()
    .replace(/\b[eE]\s?(\d+[,.]\d{2})\s*$/, "€$1")
    .replace(/([0-9])[:;](\d{2})\s*$/, "$1.$2")
    .replace(/\s+/gu, " ")
    .replace(/([0-9])\s*([.,])\s*(\d{2})\b/g, "$1.$3");
  if (/[$£¥]/.test(line)) return null;
  const match = line.match(
    /^(.+?)\s*(?:(?:\bda\b|\bfrom\b|起价)\s*)?€?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|eur|欧元|欧)?\s*(?:([-–~至+])\s*€?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|eur|欧元|欧)?)?\s*(起)?\s*(\?)?$/i,
  );
  if (!match) return null;
  const name = match[1]
    .replace(/^[\W_]*[A-Z]?\s+(?=[A-Z]{4})/, "")
    .replace(/[.·:：_\-\s]+$/gu, "")
    .trim();
  if (!/[a-zA-Z\u4e00-\u9fff]{2}/.test(name) || /[+€]$/.test(name)) return null;
  const cents = (value: string) =>
    Math.round(Number(value.replace(",", ".")) * 100);
  const a = cents(match[2]);
  const b = match[4] && match[3] !== "+" ? cents(match[4]) : a;
  const price = Math.min(a, b);
  if (price < 200 || price > 100000) return null;
  const suspect =
    price > 15000 || /\d$/.test(name) || (match[6] && match[3] !== "+");
  const variable =
    match[3] ||
    match[5] ||
    /^(?:\s*)(?:da\b|from\b|起价)/i.test(line.slice(match[1].length));
  const quote = suspect
    ? "€" + price / 100 + " ?"
    : a !== b
      ? "€" + price / 100 + "–" + Math.max(a, b) / 100
      : variable
        ? "da €" + price / 100
        : "";
  return { name, price, quote, line };
}
