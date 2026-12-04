"use client";
/**
 * Instant HTML5 Canvas renderer for the student ID card (CR80: 54 × 85.6 mm).
 * Matches card-pdf.ts layout and proportions without needing PDF.js or the
 * 1.27 MB pdf.worker.min.mjs on student phones.
 */
import QRCode from "qrcode";
import { INSTITUTE, QR_PREFIX } from "@/config/institute";
import type { CardAssets, CardStudent } from "./card-pdf";

const CARD = { w: 54, h: 85.6 } as const;
const PT_TO_MM = 25.4 / 72;

const C = {
  indigo: "#2e1a8a",
  indigoDeep: "#1b0e5c",
  indigoSoft: "#eeebfa",
  indigoLine: "#ded9f5",
  gold: "#c9a227",
  ink: "#1b1530",
  muted: "#6b6585",
  white: "#ffffff",
  lavender: "rgb(214, 208, 245)",
};

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Courier New", monospace';

const loadedImages = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(src: string | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  let p = loadedImages.get(src);
  if (!p) {
    p = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    loadedImages.set(src, p);
  }
  return p;
}

function setFont(ctx: CanvasRenderingContext2D, pt: number, weight: "normal" | "bold" = "bold", family = SANS) {
  ctx.font = `${weight} ${pt * PT_TO_MM}px ${family}`;
}

function fitSize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxPt: number, minPt: number, weight: "normal" | "bold" = "bold", family = SANS) {
  for (let pt = maxPt; pt >= minPt; pt -= 0.25) {
    setFont(ctx, pt, weight, family);
    if (ctx.measureText(text).width <= maxWidth) return pt;
  }
  setFont(ctx, minPt, weight, family);
  return minPt;
}

function spacedText(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, charSpaceMm: number) {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + charSpaceMm * Math.max(0, chars.length - 1);
  let x = cx - total / 2;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = "left";
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i]!, x, y);
    x += widths[i]! + charSpaceMm;
  }
  ctx.textAlign = prevAlign;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, r: number) {
  const iw = img.naturalWidth || w;
  const ih = img.naturalHeight || h;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

export async function drawCardCanvas(
  canvas: HTMLCanvasElement,
  s: CardStudent,
  page: 1 | 2,
  pxPerMm: number,
  assets?: Partial<CardAssets> | null,
) {
  const W = CARD.w;
  const H = CARD.h;
  const cx = W / 2;
  canvas.width = Math.ceil(W * pxPerMm);
  canvas.height = Math.ceil(H * pxPerMm);
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  ctx.scale(pxPerMm, pxPerMm);
  ctx.textBaseline = "alphabetic";

  if (page === 1) {
    const photoSrc = assets?.photos?.get(s.id) ?? s.photoUrl ?? undefined;
    const avatarSrc = assets?.avatars?.[s.gender ?? "neutral"];
    const [logoImg, photoImg] = await Promise.all([loadImage(assets?.logo), loadImage(photoSrc ?? avatarSrc)]);

    // Background
    ctx.fillStyle = C.white;
    ctx.fillRect(0, 0, W, H);

    // Header band with diagonal facet
    ctx.fillStyle = C.indigo;
    ctx.fillRect(0, 0, W, 31);
    ctx.fillStyle = C.indigoDeep;
    ctx.beginPath();
    ctx.moveTo(W * 0.45, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 31);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.indigo;
    ctx.beginPath();
    ctx.moveTo(W * 0.62, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.gold;
    ctx.fillRect(0, 31, W, 0.7);

    // Crest + institute name
    ctx.fillStyle = C.white;
    roundRectPath(ctx, 3.6, 3.6, 10.4, 10.4, 1.6);
    ctx.fill();
    if (logoImg) {
      ctx.drawImage(logoImg, 4.1, 4.1, 9.4, 9.4);
    } else {
      ctx.fillStyle = C.indigoSoft;
      roundRectPath(ctx, 4.4, 4.4, 8.8, 8.8, 1.2);
      ctx.fill();
    }

    ctx.fillStyle = C.white;
    ctx.textAlign = "left";
    const title = INSTITUTE.name.toUpperCase();
    fitSize(ctx, title, W - 19.5, 6.6, 5, "bold");
    ctx.fillText(title, 16, 8);
    setFont(ctx, 5.4, "normal");
    ctx.fillStyle = C.lavender;
    ctx.fillText(INSTITUTE.affiliation, 16, 11.6);

    setFont(ctx, 4.6, "bold");
    ctx.fillStyle = C.lavender;
    spacedText(ctx, "STUDENT IDENTITY CARD", cx, 19.5, 0.55);

    // Photo
    const pw = 22;
    const ph = 26.4;
    const px = cx - pw / 2;
    const py = 22.5;
    ctx.fillStyle = C.white;
    roundRectPath(ctx, px - 1.1, py - 1.1, pw + 2.2, ph + 2.2, 2.6);
    ctx.fill();
    if (photoImg) {
      drawCoverImage(ctx, photoImg, px, py, pw, ph, 2);
    } else {
      ctx.fillStyle = C.indigoSoft;
      roundRectPath(ctx, px, py, pw, ph, 2);
      ctx.fill();
      const initials = s.full_name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0])
        .join("")
        .toUpperCase();
      setFont(ctx, 14, "bold");
      ctx.fillStyle = C.indigo;
      ctx.textAlign = "center";
      ctx.fillText(initials, cx, py + ph / 2 + 2);
    }
    ctx.strokeStyle = C.indigoLine;
    ctx.lineWidth = 0.25;
    roundRectPath(ctx, px, py, pw, ph, 2);
    ctx.stroke();

    // Name
    ctx.fillStyle = C.ink;
    ctx.textAlign = "center";
    let nameY = 55.2;
    fitSize(ctx, s.full_name, W - 7, 10.5, 7.5, "bold");
    if (ctx.measureText(s.full_name).width > W - 7) {
      const lines = wrapLines(ctx, s.full_name, W - 7).slice(0, 2);
      const step = 10.5 * PT_TO_MM * 0.95;
      lines.forEach((ln, idx) => ctx.fillText(ln, cx, nameY - 1.6 + idx * step));
      nameY += 1.8;
    } else {
      ctx.fillText(s.full_name, cx, nameY);
    }

    // Roll pill
    setFont(ctx, 8.6, "bold", MONO);
    const rw = ctx.measureText(s.roll_no).width + 6;
    ctx.fillStyle = C.indigoSoft;
    roundRectPath(ctx, cx - rw / 2, nameY + 1.8, rw, 4.8, 2.4);
    ctx.fill();
    ctx.fillStyle = C.indigo;
    ctx.fillText(s.roll_no, cx, nameY + 5.15);

    // Details
    const rows: [string, string][] = [
      ["PROGRAM", `BS ${s.department}`],
      ["BATCH", [s.batch, s.section ? `Sec ${s.section}` : null, s.session].filter(Boolean).join("  ·  ")],
    ];
    if (s.father_name) rows.push(["FATHER NAME", s.father_name]);
    let y = nameY + 11.6;
    ctx.textAlign = "left";
    for (const [label, value] of rows) {
      setFont(ctx, 4.3, "bold");
      ctx.fillStyle = C.muted;
      ctx.fillText(label, 6, y);
      ctx.fillStyle = C.ink;
      fitSize(ctx, value, W - 25, 6.6, 5, "bold");
      ctx.fillText(value, 22, y);
      y += 4.1;
    }

    // Footer
    ctx.fillStyle = C.indigo;
    ctx.fillRect(0, H - 5.2, W, 5.2);
    setFont(ctx, 4.6, "bold");
    ctx.fillStyle = C.white;
    spacedText(ctx, `${INSTITUTE.city.toUpperCase()}  ·  ${INSTITUTE.shortName}`, cx, H - 1.85, 0.5);
  } else {
    ctx.fillStyle = C.white;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = C.indigo;
    ctx.fillRect(0, 0, W, 2.4);
    ctx.fillStyle = C.gold;
    ctx.fillRect(0, 2.4, W, 0.5);

    setFont(ctx, 5, "bold");
    ctx.fillStyle = C.muted;
    spacedText(ctx, "SCAN FOR ATTENDANCE", cx, 8.4, 0.6);

    const qr = QRCode.create(`${QR_PREFIX}${s.qr_token}`, { errorCorrectionLevel: "Q" });
    const n = qr.modules.size;
    const size = 30;
    const m = size / n;
    const quiet = 4 * m;
    const boxTop = 11;
    const qx = cx - size / 2;
    const qy = boxTop + quiet;
    ctx.fillStyle = C.white;
    ctx.strokeStyle = C.indigoLine;
    ctx.lineWidth = 0.3;
    roundRectPath(ctx, qx - quiet, boxTop, size + 2 * quiet, size + 2 * quiet, 2.4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = C.ink;
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (!qr.modules.get(r, c)) {
          c++;
          continue;
        }
        let e = c;
        while (e + 1 < n && qr.modules.get(r, e + 1)) e++;
        ctx.fillRect(qx + c * m, qy + r * m, (e - c + 1) * m + 0.02, m + 0.02);
        c = e + 1;
      }
    }
    const below = boxTop + size + 2 * quiet;

    ctx.textAlign = "center";
    setFont(ctx, 10, "bold", MONO);
    ctx.fillStyle = C.indigo;
    ctx.fillText(s.roll_no, cx, below + 5.2);

    ctx.fillStyle = C.ink;
    fitSize(ctx, s.full_name, W - 8, 7, 5.5, "bold");
    ctx.fillText(s.full_name, cx, below + 9);

    ctx.fillStyle = C.muted;
    const hint = "Show this code to the teacher's camera in every class.";
    fitSize(ctx, hint, W - 8, 4.8, 3.8, "normal");
    ctx.fillText(hint, cx, below + 12.8);

    ctx.strokeStyle = C.indigoLine;
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.moveTo(5, H - 17);
    ctx.lineTo(W - 5, H - 17);
    ctx.stroke();

    setFont(ctx, 4.2, "normal");
    ctx.fillStyle = C.muted;
    const notice = `This card is the property of the ${INSTITUTE.name}. If found, please return to ${INSTITUTE.address}${INSTITUTE.phone ? ` · ${INSTITUTE.phone}` : ""}.`;
    const noticeLines = wrapLines(ctx, notice, W - 10);
    const nStep = 4.2 * PT_TO_MM * 1.25;
    noticeLines.forEach((ln, idx) => ctx.fillText(ln, cx, H - 14.2 + idx * nStep));

    if (s.session) {
      ctx.textAlign = "left";
      setFont(ctx, 5, "bold");
      ctx.fillStyle = C.ink;
      ctx.fillText(`VALID ${s.session}`, 5, H - 5.6);
    }

    ctx.strokeStyle = C.muted;
    ctx.lineWidth = 0.15;
    ctx.beginPath();
    ctx.moveTo(W - 21, H - 6.6);
    ctx.lineTo(W - 5, H - 6.6);
    ctx.stroke();
    ctx.textAlign = "center";
    setFont(ctx, 3.8, "normal");
    ctx.fillStyle = C.muted;
    ctx.fillText("Authorised signature", W - 13, H - 4.6);

    ctx.fillStyle = C.indigo;
    ctx.fillRect(0, H - 2.4, W, 2.4);
  }
  ctx.restore();
}
