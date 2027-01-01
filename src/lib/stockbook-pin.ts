/**
 * Second lock for owner-only screens on a shared or unattended device.
 * The data itself is already owner-only in the database (RLS); this PIN stops someone using an
 * unlocked phone or laptop that is signed in as the owner. Only a salted PBKDF2 hash is stored,
 * in the owner's own profile preferences.
 */
export type PinRecord = { salt: string; hash: string; iterations: number };

const ITERATIONS = 150_000;
const UNLOCK_KEY = "stockbook-owner-unlocked-until";
/** Sent on window whenever the PIN is unlocked or locked, so open screens update. */
export const UNLOCK_EVENT = "stockbook-owner-unlock";
export const LOCK_AFTER_MS = 5 * 60 * 1000;

const toHex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) =>
  new Uint8Array(hex.match(/../g)?.map((h) => parseInt(h, 16)) ?? []);

export function isValidPin(pin: string) {
  return /^\d{4,6}$/.test(pin);
}

async function derive(pin: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return toHex(bits);
}

export async function createPinRecord(pin: string): Promise<PinRecord> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toHex(salt), hash: await derive(pin, salt, ITERATIONS), iterations: ITERATIONS };
}

export function asPinRecord(value: unknown): PinRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  return typeof v["salt"] === "string" &&
    typeof v["hash"] === "string" &&
    typeof v["iterations"] === "number"
    ? { salt: v["salt"], hash: v["hash"], iterations: v["iterations"] }
    : null;
}

export async function checkPin(pin: string, record: PinRecord) {
  return (await derive(pin, fromHex(record.salt), record.iterations)) === record.hash;
}

/** Unlock lasts for this browser tab only, and ends after 5 minutes without activity. */
export function isUnlocked(now = Date.now()) {
  try {
    return Number(sessionStorage.getItem(UNLOCK_KEY) ?? 0) > now;
  } catch {
    return false;
  }
}
export function extendUnlock(now = Date.now()) {
  try {
    sessionStorage.setItem(UNLOCK_KEY, String(now + LOCK_AFTER_MS));
    window.dispatchEvent(new Event(UNLOCK_EVENT));
  } catch {
    /* storage unavailable: stays locked */
  }
}
export function lockNow() {
  try {
    sessionStorage.removeItem(UNLOCK_KEY);
    window.dispatchEvent(new Event(UNLOCK_EVENT));
  } catch {
    /* nothing to clear */
  }
}
