/**
 * Complete roll number in the standard form DEPT-INTAKE-NN, e.g. "car f26 1"
 * → "CAR-F26-01". Returns null when any part is missing.
 */
export function normalizeRoll(input: string): string | null {
  const m = input
    .toUpperCase()
    .replace(/[–—_\s]+/g, "-")
    .replace(/-+/g, "-")
    .match(/^-?([A-Z]{2,5})-?([FS]\d{2})-?(\d{1,3})-?$/);
  if (!m) return null;
  const n = Number(m[3]);
  if (!n) return null;
  return `${m[1]}-${m[2]}-${String(n).padStart(2, "0")}`;
}
