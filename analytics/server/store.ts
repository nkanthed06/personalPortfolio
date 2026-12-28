import type { Batch, Chunk, Device, Layout } from "../core/types.ts";
import type { Summary } from "../core/summary.ts";

export interface SessionRow {
  sid: string;
  device: Device;
  started: number;
  last: number;
  ended: number | null;
  /** Session length in milliseconds. */
  clock: number;
  page: string;
  w: number;
  h: number;
  /** Identifier of the latest layout. */
  layout: string | null;
  /** 0 once the trajectory has expired and only the summary is left. */
  raw: number;
}
export interface StoredSession { session: SessionRow; chunks: Chunk[]; layouts: Record<string, Layout> }
export interface SummaryRow { session: SessionRow; summary: Summary | null }
export type Appended =
  | { ok: true; session: SessionRow; chunk: Chunk; layouts: Record<string, Layout> }
  | { ok: false; reason: "forbidden" | "deleted" | "full" | "clock" };

export interface Retention {
  /** Days raw trajectories are kept. */
  rawDays: number;
  /** Days sessions and their summaries are kept. */
  summaryDays: number;
}

/** Everything the engine needs from a database. Implement it to use another one. */
export interface Store {
  /** Resolves once the tables exist, and rejects otherwise. */
  ready(): Promise<void>;
  append(batch: Batch, now: number): Promise<Appended>;
  forget(sessions: ReadonlyArray<{ sid: string; key: string }>, now: number): Promise<string[]>;
  sessions(range: { from: number; to: number; activeSince?: number; limit: number }): Promise<SessionRow[]>;
  session(sid: string): Promise<StoredSession | null>;
  layout(id: string): Promise<Layout | null>;
  layoutsInUse(limit: number): Promise<Array<{ id: string; layout: Layout }>>;
  summaries(range: { from: number; to: number; after: string; limit: number }): Promise<SummaryRow[]>;
  remove(sid: string, now: number): Promise<void>;
  unsummarized(idleSince: number, limit: number): Promise<string[]>;
  saveSummary(sid: string, last: number, summary: Summary): Promise<void>;
  expire(now: number, retention: Retention): Promise<void>;
}
