// A session lives in sessionStorage: random, limited to this tab, gone when it closes.
import { UUID } from "../core/validate.ts";

export interface Session { sid: string; key: string; start: number; seen: number }
export interface Token { sid: string; key: string; at: number }

const CURRENT = "insights.session.v1", OWNED = "insights.recorded.v1";
const IDLE_LIMIT = 30 * 60_000, LENGTH_LIMIT = 11 * 3_600_000, REMEMBER = 90 * 86_400_000;

function load<T>(area: "sessionStorage" | "localStorage", key: string): T | null {
  try {
    return JSON.parse(globalThis[area].getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
function save(area: "sessionStorage" | "localStorage", key: string, value: unknown) {
  try {
    if (value) globalThis[area].setItem(key, JSON.stringify(value));
    else globalThis[area].removeItem(key);
  } catch {} // Storage can be blocked. The session then lasts for this page only.
}
export function uuid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64;
  b[8] = (b[8]! & 63) | 128;
  const h = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Proof of ownership for past sessions, kept in this browser so they can be deleted. Never sent otherwise. */
export const owned = (now = Date.now()): Token[] =>
  (load<Token[]>("localStorage", OWNED) ?? []).filter((t) => UUID.test(t?.sid) && now - t.at < REMEMBER);
export const setOwned = (tokens: Token[]) => save("localStorage", OWNED, tokens.length ? tokens.slice(-200) : null);

export function openSession(now = Date.now()): Session {
  const s = load<Session>("sessionStorage", CURRENT);
  if (s && UUID.test(s.sid) && UUID.test(s.key) && now >= s.start && now - s.seen < IDLE_LIMIT && now - s.start < LENGTH_LIMIT)
    return s;
  const fresh = { sid: uuid(), key: uuid(), start: now, seen: now };
  setOwned([...owned(now), { sid: fresh.sid, key: fresh.key, at: now }]);
  touch(fresh, now);
  return fresh;
}
export function touch(s: Session, now = Date.now()) {
  s.seen = now;
  save("sessionStorage", CURRENT, s);
}
export const closeSession = () => save("sessionStorage", CURRENT, null);
export const tooLong = (s: Session, now = Date.now()) => now - s.start >= LENGTH_LIMIT;
