// Locks backups with her password before they leave the phone (AES-256-GCM, key from PBKDF2-SHA-256).
const ROUNDS = 600_000;
export interface Locked { app: 'medlog-locked'; v: 1; rounds: number; salt: string; iv: string; data: string }
export interface Lock { key: CryptoKey; salt: string; rounds: number }

const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: string, rounds: number): Promise<Lock> {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  // Not extractable: the phone can use the key for weekly backups, but it can't be read out again.
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { key, salt, rounds };
}
export const newLock = (password: string) => derive(password, b64(crypto.getRandomValues(new Uint8Array(16))), ROUNDS);

export async function lock(text: string, l: Lock): Promise<Locked> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, l.key, new TextEncoder().encode(text));
  return { app: 'medlog-locked', v: 1, rounds: l.rounds, salt: l.salt, iv: b64(iv), data: b64(new Uint8Array(data)) };
}
export async function unlock(f: Locked, by: string | Lock): Promise<string> {
  if (f.v !== 1 || !(f.rounds >= 1 && f.rounds <= 5_000_000)) throw new Error('This backup is from a newer version of MedLog.');
  const l = typeof by === 'string' ? await derive(by, f.salt, f.rounds) : by;
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, l.key, unb64(f.data))); } catch { throw new Error("That password doesn't open this backup."); }
}
export function asLocked(text: string): Locked | null {
  try { const x = JSON.parse(text); return x?.app === 'medlog-locked' && typeof x.data === 'string' && typeof x.iv === 'string' && typeof x.salt === 'string' ? x : null; } catch { return null; }
}

/* ---------- the family list: locked with a random key that only travels inside the family code ---------- */

export interface Sealed { iv: string; data: string }
export const newShareKey = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const shareKey = (k: string) => crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function seal(x: unknown, key: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), data: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await shareKey(key), new TextEncoder().encode(JSON.stringify(x))))) };
}
export async function unseal(s: Sealed, key: string): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) }, await shareKey(key), unb64(s.data))));
}
