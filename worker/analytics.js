import {
  entryNames,
  anchorNames,
  regions,
  regionOf,
  sections,
  validPoint,
} from "../src/live/schema.js";
import { deny, sameOrigin } from "./room.js";

export const uuid = (s) =>
  typeof s === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s);
const text = (s, n = 128) =>
  typeof s === "string" ? s.replace(/[\u0000-\u001f]/g, "").slice(0, n) : null;
const timestamp = (t, now) => Number.isSafeInteger(t) && Math.abs(t - now) < 300000;
export const retention = 90 * 86400000;
function referral(value) {
  try {
    const url = new URL(value);
    if (/^https?:$/.test(url.protocol)) return (url.origin + url.pathname).slice(0, 320);
  } catch {}
  return null;
}
function platform(ua) {
  const browser = /Edg/i.test(ua)
    ? "Edge"
    : /Firefox|FxiOS/i.test(ua)
      ? "Firefox"
      : /OPR\//.test(ua)
        ? "Opera"
        : /Chrome|CriOS/.test(ua)
          ? "Chrome"
          : /Safari/.test(ua)
            ? "Safari"
            : "Other";
  const device = /bot|crawler|spider/i.test(ua)
    ? "Bot"
    : /iPad|Tablet|Android(?!.*Mobile)/i.test(ua)
      ? "Tablet"
      : /Mobile|iPhone|Android/.test(ua)
        ? "Mobile"
        : "Desktop";
  return [browser, device];
}
export function validTrack(p, now) {
  if (!validPoint(p) || !timestamp(p.t, now) || p.region !== regionOf(p.anchor)) return false;
  const [cols, rows] = regions[p.region];
  return (
    Number.isInteger(p.col) &&
    p.col >= 0 &&
    p.col < cols &&
    Number.isInteger(p.row) &&
    p.row >= 0 &&
    p.row < rows &&
    [p.vx, p.vy].every((n) => Number.isFinite(n) && Math.abs(n) <= 200)
  );
}
function validEvent(e, now) {
  if (!e || !timestamp(e.t, now) || !Object.hasOwn(regions, e.section)) return false;
  if (e.kind === "view") return sections.includes(e.section);
  if (e.kind === "time")
    return sections.includes(e.section) && Number.isInteger(e.ms) && e.ms >= 0 && e.ms <= 3600000;
  if (e.kind === "open" || e.kind === "link") {
    return (
      (e.kind === "open" ? entryNames : anchorNames).has(e.target) && regionOf(e.target) === e.section
    );
  }
  return false;
}
async function limitedJSON(request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error();
  const decoder = new TextDecoder();
  let str = "",
    size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > 24576) {
      await reader.cancel();
      throw Error();
    }
    str += decoder.decode(value, { stream: true });
  }
  return JSON.parse(str + decoder.decode());
}

export async function collect(request, env) {
  if (request.method !== "POST") return deny(405);
  if (!sameOrigin(request, env)) return deny(403);
  if (!/^application\/json\b/i.test(request.headers.get("content-type") || "")) return deny(415);
  if (!env.DB) return deny(503);
  // The address is only a short-lived rate-limit key. It is never written to the database.
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  if (env.TELEMETRY_LIMIT && !(await env.TELEMETRY_LIMIT.limit({ key })).success) return deny(429);
  let b;
  try {
    b = await limitedJSON(request);
  } catch {
    return deny(400);
  }
  const now = Date.now();
  if (
    !uuid(b?.id) ||
    !uuid(b.writer) ||
    !Number.isSafeInteger(b.seq) ||
    b.seq < 1 ||
    !["pending", "decline", "accept"].includes(b.choice) ||
    !Array.isArray(b.tracks) ||
    !Array.isArray(b.events) ||
    b.tracks.length > 16 ||
    b.events.length > 24 ||
    !b.events.every((e) => validEvent(e, now))
  )
    return deny(400);
  const accepted = b.choice === "accept";
  if (accepted && !uuid(b.visitor)) return deny(400);
  if (!accepted && (b.visitor != null || b.tracks.length)) return deny(400);
  if (!b.tracks.every((p) => validTrack(p, now))) return deny(400);
  const cf = request.cf || {};
  const [browser, device] = platform(request.headers.get("User-Agent") || "");
  const q = (sql, ...values) => env.DB.prepare(sql).bind(...values);
  // Someone who accepted keeps the same user number on later visits. Every other
  // visit is saved without one, and a database trigger assigns the next number.
  // Withdrawing consent also separates this visit from the person's earlier ones.
  // A private writer capability is independent of the public room ID. Higher
  // sequence numbers win if an unload beacon overtakes an older in-flight POST.
  const batch = [
    q(
      `INSERT INTO visits
    (session_id,writer,seq,consent,visitor_id,user_no,city,region,country,network,browser,device,referrer,ref,start_ms,last_ms,end_ms)
    VALUES (?,?,?,?,?,(SELECT min(user_no) FROM visits WHERE visitor_id=?),?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(session_id) DO UPDATE SET
      user_no=CASE
        WHEN excluded.visitor_id IS NOT NULL THEN COALESCE(excluded.user_no,visits.user_no)
        WHEN visits.visitor_id IS NOT NULL AND EXISTS
          (SELECT 1 FROM visits v WHERE v.user_no=visits.user_no AND v.session_id<>visits.session_id) THEN NULL
        ELSE visits.user_no END,
      seq=excluded.seq,consent=excluded.consent,visitor_id=excluded.visitor_id,last_ms=excluded.last_ms,end_ms=excluded.end_ms
    WHERE visits.writer=excluded.writer AND visits.seq<excluded.seq`,
      b.id,
      b.writer,
      b.seq,
      b.choice,
      accepted ? b.visitor : null,
      accepted ? b.visitor : null,
      text(cf.city),
      text(cf.region),
      text(cf.country, 4),
      text(cf.asOrganization),
      browser,
      device,
      referral(b.referrer),
      text(b.ref, 80),
      now,
      now,
      b.end === true ? now : null,
    ),
  ];
  const guard = [b.id, b.writer, b.seq];
  // Also enforce five samples per second at ingestion, including across batches.
  for (const p of b.tracks) {
    const speed = Math.hypot(p.vx, p.vy);
    batch.push(
      q(
        `INSERT INTO tracks
      SELECT session_id,?,?,?,?,?,?,?,?,?,?,? FROM visits
      WHERE session_id=? AND writer=? AND seq=? AND consent='accept'
      AND NOT EXISTS (SELECT 1 FROM tracks WHERE session_id=? AND ts>?)`,
        p.t,
        p.anchor,
        p.x,
        p.y,
        p.region,
        p.col,
        p.row,
        p.vx,
        p.vy,
        speed,
        speed ? Math.atan2(p.vy, p.vx) : null,
        ...guard,
        b.id,
        p.t - 200,
      ),
    );
  }
  b.events.forEach((e, i) =>
    batch.push(
      q(
        `INSERT INTO events
      SELECT session_id,seq,?,?,?,?,?,? FROM visits WHERE session_id=? AND writer=? AND seq=?
      ON CONFLICT(session_id,seq,ordinal) DO NOTHING`,
        i,
        e.t,
        e.kind,
        e.section,
        e.kind === "time" ? e.ms : null,
        ["open", "link"].includes(e.kind) ? e.target : null,
        ...guard,
      ),
    ),
  );
  await env.DB.batch(batch);
  return deny(204);
}
export async function expire(db, now = Date.now()) {
  const past = now - retention;
  await db.batch([
    db
      .prepare("UPDATE visits SET end_ms=last_ms WHERE end_ms IS NULL AND last_ms<?")
      .bind(now - 120000),
    db.prepare("DELETE FROM tracks WHERE ts<?").bind(past),
    db.prepare("DELETE FROM visits WHERE start_ms<?").bind(past),
  ]);
}
