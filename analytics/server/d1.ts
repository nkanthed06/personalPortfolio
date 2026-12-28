import type { AnalyticsEvent, Batch, Chunk, Layout } from "../core/types.ts";
import type { Summary } from "../core/summary.ts";
import type { Appended, Retention, SessionRow, Store, StoredSession, SummaryRow } from "./store.ts";

/** Recorded bytes allowed per session, several hours of constant movement. */
export const SESSION_BYTES = 6_000_000;
const DAY = 86_400_000;
const FIELDS = "sid,device,started,last,ended,clock,page,w,h,layout,raw";

export async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export class D1Store implements Store {
  private readonly db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }
  private q(sql: string, ...values: unknown[]) {
    return this.db.prepare(sql).bind(...values);
  }

  async ready() {
    await this.q("SELECT sid FROM insight_sessions LIMIT 1").all();
  }

  async append(b: Batch, now: number): Promise<Appended> {
    const hash = await sha256(b.key);
    const [found, gone] = await this.db.batch<Record<string, unknown>>([
      this.q(`SELECT ${FIELDS},key_hash,bytes FROM insight_sessions WHERE sid=?`, b.sid),
      this.q("SELECT 1 FROM insight_deleted WHERE sid=?", b.sid),
    ]);
    if (gone!.results.length) return { ok: false, reason: "deleted" };
    const known = found!.results[0] as (SessionRow & { key_hash: string; bytes: number }) | undefined;
    if (known && known.key_hash !== hash) return { ok: false, reason: "forbidden" };
    if (known && known.bytes > SESSION_BYTES) return { ok: false, reason: "full" };
    // A session clock cannot run ahead of the server's by more than a small drift.
    if (known && b.now > now - known.started + 60_000) return { ok: false, reason: "clock" };

    const layouts: Record<string, Layout> = {}, events: AnalyticsEvent[] = [...b.events];
    for (const { t, layout } of b.layouts) {
      const id = (await sha256(JSON.stringify(layout))).slice(0, 32);
      layouts[id] = layout;
      events.push({ k: "layout", t, id });
    }
    events.sort((x, y) => x.t - y.t);
    let page = known?.page ?? "/", w = known?.w ?? 0, h = known?.h ?? 0, layout = known?.layout ?? null;
    for (const e of events) {
      if (e.k === "page") page = e.path;
      else if (e.k === "viewport") ({ w, h } = e);
      else if (e.k === "layout") layout = e.id;
    }
    const session: SessionRow = {
      sid: b.sid, device: b.device, started: known?.started ?? now - b.now, last: now, ended: b.end ? now : null,
      clock: Math.max(known?.clock ?? 0, b.now), page, w, h, layout, raw: 1,
    };
    const chunk = toChunk(b, events);
    const statements = [
      this.q(
        `INSERT INTO insight_sessions(sid,key_hash,device,started,last,ended,clock,page,w,h,layout)
         SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM insight_deleted WHERE sid=?1)
         ON CONFLICT(sid) DO UPDATE SET last=excluded.last,ended=excluded.ended,clock=max(clock,excluded.clock),
           page=excluded.page,w=excluded.w,h=excluded.h,layout=excluded.layout,summary=NULL
         WHERE key_hash=excluded.key_hash`,
        b.sid, hash, b.device, session.started, now, session.ended, session.clock, page, w, h, layout,
      ),
    ];
    if (b.moves.length || events.length)
      statements.push(this.q(
        `INSERT INTO insight_chunks SELECT ?1,?2,?3,?4
         WHERE EXISTS (SELECT 1 FROM insight_sessions WHERE sid=?1 AND key_hash=?5)
         ON CONFLICT DO NOTHING`,
        b.sid, b.load, b.n, JSON.stringify(chunk), hash,
      ));
    for (const [id, value] of Object.entries(layouts))
      statements.push(this.q(
        "INSERT INTO insight_layouts VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET used=excluded.used",
        id, value.build, JSON.stringify(value), now,
      ));
    await this.db.batch(statements);
    return { ok: true, session, chunk, layouts };
  }

  async forget(sessions: ReadonlyArray<{ sid: string; key: string }>, now: number): Promise<string[]> {
    if (!sessions.length) return [];
    const list = JSON.stringify(await Promise.all(sessions.map(async (s) => [s.sid, await sha256(s.key)])));
    // A session that never arrived is marked too, in case its first batch is still on the way.
    const [marked] = await this.db.batch<{ sid: string }>([
      this.q(
        `INSERT INTO insight_deleted
         SELECT j.value->>0,? FROM json_each(?) j LEFT JOIN insight_sessions s ON s.sid=j.value->>0
         WHERE s.sid IS NULL OR s.key_hash=j.value->>1
         ON CONFLICT(sid) DO UPDATE SET at=excluded.at RETURNING sid`,
        now, list,
      ),
      this.q(
        `DELETE FROM insight_chunks WHERE sid IN
         (SELECT s.sid FROM json_each(?) j JOIN insight_sessions s ON s.sid=j.value->>0 AND s.key_hash=j.value->>1)`,
        list,
      ),
      this.q(
        `DELETE FROM insight_sessions WHERE sid IN
         (SELECT s.sid FROM json_each(?) j JOIN insight_sessions s ON s.sid=j.value->>0 AND s.key_hash=j.value->>1)`,
        list,
      ),
    ]);
    return marked!.results.map((r) => r.sid);
  }

  async remove(sid: string, now: number) {
    await this.db.batch([
      this.q("INSERT INTO insight_deleted VALUES(?,?) ON CONFLICT(sid) DO UPDATE SET at=excluded.at", sid, now),
      this.q("DELETE FROM insight_chunks WHERE sid=?", sid),
      this.q("DELETE FROM insight_sessions WHERE sid=?", sid),
    ]);
  }

  async sessions(r: { from: number; to: number; activeSince?: number; limit: number }): Promise<SessionRow[]> {
    const live = r.activeSince === undefined ? "" : " AND ended IS NULL AND last>=?";
    const { results } = await this.q(
      `SELECT ${FIELDS} FROM insight_sessions WHERE started>=? AND started<?${live} ORDER BY started DESC LIMIT ?`,
      r.from, r.to, ...(live ? [r.activeSince] : []), r.limit,
    ).all<SessionRow>();
    return results;
  }

  async session(sid: string): Promise<StoredSession | null> {
    const [row, data] = await this.db.batch<Record<string, unknown>>([
      this.q(`SELECT ${FIELDS} FROM insight_sessions WHERE sid=?`, sid),
      this.q("SELECT data FROM insight_chunks WHERE sid=?", sid),
    ]);
    const session = row!.results[0] as SessionRow | undefined;
    if (!session) return null;
    const chunks = data!.results.map((c) => JSON.parse(c.data as string) as Chunk);
    chunks.sort((a, b) => a.t0 - b.t0);
    const ids = new Set(chunks.flatMap((c) => c.events.flatMap((e) => (e.k === "layout" ? [e.id] : []))));
    const { results } = await this.q(
      "SELECT id,data FROM insight_layouts WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify([...ids]),
    ).all<{ id: string; data: string }>();
    return { session, chunks, layouts: Object.fromEntries(results.map((l) => [l.id, JSON.parse(l.data) as Layout])) };
  }

  async layout(id: string): Promise<Layout | null> {
    const row = await this.q("SELECT data FROM insight_layouts WHERE id=?", id).first<{ data: string }>();
    return row ? (JSON.parse(row.data) as Layout) : null;
  }
  async layoutsInUse(limit: number) {
    const { results } = await this.q("SELECT id,data FROM insight_layouts ORDER BY used DESC LIMIT ?", limit)
      .all<{ id: string; data: string }>();
    return results.map((l) => ({ id: l.id, layout: JSON.parse(l.data) as Layout }));
  }

  async summaries(r: { from: number; to: number; after: string; limit: number }): Promise<SummaryRow[]> {
    const { results } = await this.q(
      `SELECT ${FIELDS},summary FROM insight_sessions WHERE started>=? AND started<? AND sid>? ORDER BY sid LIMIT ?`,
      r.from, r.to, r.after, r.limit,
    ).all<SessionRow & { summary: string | null }>();
    return results.map(({ summary, ...session }) => ({
      session, summary: summary ? (JSON.parse(summary) as Summary) : null,
    }));
  }
  async unsummarized(idleSince: number, limit: number): Promise<string[]> {
    const { results } = await this.q(
      "SELECT sid FROM insight_sessions WHERE summary IS NULL AND raw=1 AND last<? ORDER BY started LIMIT ?", idleSince, limit,
    ).all<{ sid: string }>();
    return results.map((r) => r.sid);
  }
  async saveSummary(sid: string, last: number, summary: Summary) {
    // Skipped if the session received more data while it was being summarized.
    await this.q("UPDATE insight_sessions SET summary=? WHERE sid=? AND last=?", JSON.stringify(summary), sid, last).run();
  }

  async expire(now: number, { rawDays, summaryDays }: Retention) {
    const raw = now - rawDays * DAY, all = now - Math.max(rawDays, summaryDays) * DAY;
    await this.db.batch([
      this.q("DELETE FROM insight_chunks WHERE sid IN (SELECT sid FROM insight_sessions WHERE started<? AND raw=1)", raw),
      this.q("UPDATE insight_sessions SET raw=0 WHERE started<? AND raw=1", raw),
      this.q("DELETE FROM insight_sessions WHERE started<?", all),
      this.q("DELETE FROM insight_layouts WHERE used<?", raw - DAY),
      this.q("DELETE FROM insight_deleted WHERE at<?", now - DAY),
    ]);
  }
}

function toChunk(b: Batch, events: AnalyticsEvent[]): Chunk {
  const t0 = Math.min(b.moves[0] ?? Infinity, events[0]?.t ?? Infinity, b.now);
  return { t0, t1: b.now, dict: b.dict, moves: b.moves, events };
}
