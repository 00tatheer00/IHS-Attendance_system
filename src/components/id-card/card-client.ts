"use client";
import type { CardAssets, CardStudent } from "./card-pdf";

// 1x1 transparent PNG fallback so PDF generation still works even if a static asset fails on flaky connections
const FALLBACK_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const assetCache = new Map<string, Promise<string>>();

async function fetchDataUrl(url: string): Promise<string> {
  const res = await fetch(url, { cache: "force-cache" });
  if (!res.ok) throw new Error(`Could not load ${url}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function cachedAsset(url: string): Promise<string> {
  let p = assetCache.get(url);
  if (!p) {
    p = fetchDataUrl(url).catch(() => {
      assetCache.delete(url);
      return FALLBACK_PNG;
    });
    assetCache.set(url, p);
  }
  return p;
}

/**
 * Loads only the logo and the avatar(s)/photo(s) needed by `students`, using
 * browser/SW cache and safe fallbacks so slow networks never block the card.
 */
export async function loadCardAssets(students: CardStudent[]): Promise<CardAssets> {
  const genders = new Set(students.map((s) => s.gender ?? "neutral"));
  const [logo, male, female, neutral] = await Promise.all([
    cachedAsset("/ihs-logo.png"),
    genders.has("male") ? cachedAsset("/avatars/male.png") : Promise.resolve(FALLBACK_PNG),
    genders.has("female") ? cachedAsset("/avatars/female.png") : Promise.resolve(FALLBACK_PNG),
    genders.has("neutral") ? cachedAsset("/avatars/neutral.png") : Promise.resolve(FALLBACK_PNG),
  ]);

  const photos = new Map<string, string>();
  await Promise.all(
    students
      .filter((s) => s.photoUrl)
      .map(async (s) => {
        try {
          photos.set(s.id, await fetchDataUrl(s.photoUrl!));
        } catch {}
      }),
  );

  return { logo, avatars: { male, female, neutral }, photos };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const cardFileName = (s: Pick<CardStudent, "roll_no">) => `${s.roll_no}-IHS-ID-Card`;
