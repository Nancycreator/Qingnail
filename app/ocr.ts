import type { Service } from "./model";
import { baseServices } from "./seed";
interface OCRWorker {
  recognize: (a: HTMLCanvasElement) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<void>;
  setParameters: (o: object) => Promise<void>;
}
declare global {
  interface Window {
    Tesseract?: {
      createWorker: (
        l: string,
        oem: number,
        options: object,
      ) => Promise<OCRWorker>;
    };
  }
}
// Find a light price sheet on a dark table. Straighten its top edge before OCR.
// Skip low-contrast or full-bleed images so clean scans are left intact.
function straighten(canvas: HTMLCanvasElement) {
  const w = canvas.width,
    h = canvas.height,
    ctx = canvas.getContext("2d")!;
  const data = ctx.getImageData(0, 0, w, h).data;
  const light = (x: number, y: number) => data[(y * w + x) * 4] > 169;
  const edges: number[] = [];
  for (let x = 0; x < w; x++) {
    let count = 0;
    for (let y = 0; y < h; y += 8) if (light(x, y)) count++;
    if (count > (h / 8) * 0.56) edges.push(x);
  }
  if (edges.length < w * 0.32 || edges.length > w * 0.98) return canvas;
  const left = edges[0],
    right = edges[edges.length - 1],
    width = right - left;
  const topAt = (portion: number) => {
    const samples = [];
    for (let i = -25; i <= 25; i++) {
      const x = Math.floor(left + width * portion) + i;
      for (let y = 0; y < h * 0.33; y += 2)
        if (light(x, y) && light(x, y + 5) && light(x, y + 10)) {
          samples.push(y);
          break;
        }
    }
    return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)] ?? 0;
  };
  const a = topAt(0.12),
    b = topAt(0.88),
    slope = (b - a) / (0.76 * width);
  if (Math.abs(slope) > 0.19) return canvas;
  const result = document.createElement("canvas");
  result.width = Math.min(w, Math.ceil(width + h * Math.abs(slope) + 30));
  result.height = h + 20;
  const c = result.getContext("2d")!;
  c.fillStyle = "white";
  c.fillRect(0, 0, result.width, result.height);
  c.translate(15 + (slope < 0 ? -slope * h : 0), 10);
  c.rotate(-Math.atan(slope));
  c.drawImage(canvas, -left, -a + width * 0.12 * slope);
  return result;
}
export async function scan(
  photo: HTMLImageElement,
  angle: number,
  lang: string,
  columns: number,
  progress: (value: number) => void,
) {
  if (!window.Tesseract)
    await new Promise<void>((ok, bad) => {
      const script = document.createElement("script");
      script.onload = () => ok();
      script.onerror = bad;
      script.src = "/ocr/tesseract.min.js";
      document.head.appendChild(script);
    });
  const root = location.origin + "/ocr";
  let part = 0;
  const worker = await window.Tesseract!.createWorker(lang, 1, {
    workerPath: root + "/worker.min.js",
    workerBlobURL: false,
    corePath: root + "/tesseract-core-lstm.wasm.js",
    langPath: root,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text")
        progress(Math.round((100 * (part + m.progress)) / columns));
    },
  });
  try {
    const scale = Math.min(
        3,
        3000 / Math.max(photo.naturalWidth, photo.naturalHeight),
      ),
      w = Math.floor(photo.naturalWidth * scale),
      h = Math.floor(photo.naturalHeight * scale);
    const canvas = document.createElement("canvas"),
      swapped = !!(angle % 180);
    canvas.width = swapped ? h : w;
    canvas.height = swapped ? w : h;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate((angle * Math.PI) / 180);
    context.filter = "grayscale(100%) contrast(135%)";
    context.drawImage(photo, -w / 2, -h / 2, w, h);
    await worker.setParameters({
      tessedit_pageseg_mode: "6",
      preserve_interword_spaces: "1",
    });
    const page = straighten(canvas);
    const blocks = [];
    for (part = 0; part < columns; part++) {
      const crop = document.createElement("canvas");
      crop.width = Math.floor(page.width / columns);
      crop.height = page.height;
      crop.getContext("2d")!.drawImage(page, -part * crop.width, 0);
      blocks.push((await worker.recognize(crop)).data.text);
    }
    return blocks.join("\n");
  } finally {
    await worker.terminate();
  }
}
const normal = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, "");
export const blank = (cat = 0): Service => ({
  id: crypto.randomUUID(),
  it: "",
  en: "",
  zh: "",
  price: 0,
  mins: 30,
  cat,
  img: [0, 5, 6, 7, 8, 7][cat],
  quote: "",
  note: "",
});
export function parseMenu(text: string) {
  const rows: Service[] = [];
  for (const raw of text.split("\n")) {
    const line = raw
      .trim()
      .replace(/\b[eE]\s?(\d+[,.]\d{2})\s*$/, "€$1")
      .replace(/([0-9])[:;](\d{2})\s*$/, "$1.$2")
      .replace(/\s+/gu, " ")
      .replace(/([0-9])\s*([.,])\s*(\d{2})\b/g, "$1.$3");
    const match = line.match(
      /^(.+?)\s*(da\s+|起价\s*)?([€$]?\s*\d{1,4}(?:[.,]\d{1,2})?)(?:\s*[-–~至]\s*€?\s*(\d+(?:[.,]\d+)?))?\s*(?:€|eur|欧元|欧)?\s*(起)?$/i,
    );
    if (!match) continue;
    const name = match[1]
      .replace(/^[\W_]*[A-Z]?\s+(?=[A-Z]{4})/, "")
      .replace(/[.·:：_\-\s]+$/gu, "")
      .trim();
    if (!/[a-zA-Z\u4e00-\u9fff]{2}/.test(name)) continue;
    const price = Math.round(
      Number(match[3].replace(/[^\d.,]/g, "").replace(",", ".")) * 100,
    );
    if (price < 200 || price > 100000) continue;
    const hit = baseServices.find((x) =>
      [x.it, x.en, x.zh].some((t) => normal(t) === normal(name)),
    );
    const cat =
      hit?.cat ??
      (/pedi|足|脚/i.test(name)
        ? 2
        : /gel|凝胶/i.test(name)
          ? 1
          : /massagg|按摩/i.test(name)
            ? 4
            : /viso|ciglia|睫|面部/i.test(name)
              ? 5
              : /depil|脱毛/i.test(name)
                ? 3
                : 0);
    const base = blank(cat);
    const suspect =
      price > 15000 ||
      (/(?:[€$]|\bda|\d)\s*$/i.test(name) && !/(?:\d+\s*min)$/i.test(name));
    rows.push({
      ...base,
      zh: /[\u4e00-\u9fff]/.test(name) ? name : hit?.zh || "",
      en: hit?.en || "",
      it: hit?.it || name,
      price,
      mins: hit?.mins ?? 30,
      img: hit?.img ?? base.img,
      quote: suspect
        ? "€" + price / 100 + " ?"
        : match[4]
          ? "€" + price / 100 + "–" + match[4]
          : match[2] || match[5]
            ? "da €" + price / 100
            : "",
      note: line.slice(0, 120),
    });
  }
  return rows.slice(0, 200);
}
