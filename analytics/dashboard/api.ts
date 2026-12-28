import type { Chunk, Layout } from "../core/types.ts";
import type { SessionRow, StoredSession, SummaryRow } from "../server/store.ts";

const base = "/admin/insights/api/";
export class SignedOut extends Error {}
async function get<T>(path: string): Promise<T> {
  const res = await fetch(base + path, { cache: "no-store", redirect: "error" });
  if (res.status === 403) throw new SignedOut("Your sign-in has expired. Reload the page.");
  if (!res.ok) throw new Error(res.status === 404 ? "This session no longer exists." : "The analytics server did not answer.");
  return res.json() as Promise<T>;
}
export interface Range { from: number; to: number }
const span = (r: Range) => `from=${Math.round(r.from)}&to=${Math.round(r.to)}`;
export const api = {
  sessions: (r: Range) => get<SessionRow[]>(`sessions?${span(r)}`),
  live: () => get<SessionRow[]>("sessions?live=1"),
  session: (sid: string) => get<StoredSession>(`session/${sid}`),
  layout: (id: string) => get<Layout>(`layout/${id}`),
  layouts: () => get<Array<{ id: string; layout: Layout }>>("layouts"),
  async summaries(r: Range): Promise<SummaryRow[]> {
    const all: SummaryRow[] = [];
    for (let after = ""; ;) {
      const page = await get<SummaryRow[]>(`summaries?${span(r)}&after=${after}`);
      all.push(...page);
      if (page.length < 100) return all;
      after = page.at(-1)!.session.sid;
    }
  },
  async remove(sid: string) {
    const res = await fetch(`${base}session/${sid}`, { method: "DELETE" });
    if (!res.ok) throw new Error("The session could not be deleted.");
  },
};
export type LiveMessage =
  | { type: "chunk"; session: SessionRow; chunk: Chunk }
  | { type: "deleted"; sids: string[] };

/** Keeps a live connection open until the returned function is called. */
export function listen(onMessage: (m: LiveMessage) => void, onState: (connected: boolean) => void): () => void {
  let ws: WebSocket | undefined, timer: ReturnType<typeof setTimeout>, closed = false, attempt = 0;
  const connect = () => {
    const url = new URL(base + "live", location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(url);
    ws.onopen = () => {
      attempt = 0;
      onState(true);
    };
    ws.onmessage = (e) => onMessage(JSON.parse(String(e.data)) as LiveMessage);
    ws.onclose = () => {
      if (closed) return;
      onState(false);
      timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempt++));
    };
  };
  connect();
  return () => {
    closed = true;
    clearTimeout(timer);
    ws?.close();
  };
}
