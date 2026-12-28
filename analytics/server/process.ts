import { assemble } from "../core/codec.ts";
import { summarize } from "../core/summary.ts";
import type { Store } from "./store.ts";

/** Summarizes sessions that have gone quiet. Returns how many it finished. */
export async function processSessions(store: Store, now: number, limit = 12): Promise<number> {
  const ids = await store.unsummarized(now - 5 * 60_000, limit);
  for (const sid of ids) {
    const s = await store.session(sid);
    if (!s) continue;
    const summary = summarize(assemble(s.chunks), s.session.clock, new Map(Object.entries(s.layouts)));
    await store.saveSummary(sid, s.session.last, summary);
  }
  return ids.length;
}
