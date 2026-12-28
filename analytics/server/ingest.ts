// Public endpoints. Framework-neutral: a Request goes in and a Response comes out.
import type { Batch } from "../core/types.ts";
import { LIMITS, UUID, parseBatch, type AnchorTest } from "../core/validate.ts";
import type { Appended, Store } from "./store.ts";

export interface IngestDeps {
  store: Store | null;
  sameOrigin(request: Request): boolean;
  /** Returns false when the sender should slow down. */
  allow(request: Request): Promise<boolean>;
  known: AnchorTest;
  /** Called after a batch is stored, outside the visitor's request. */
  publish(update: Extract<Appended, { ok: true }>): void;
  /** Called after sessions are deleted. */
  deleted(sids: string[]): void;
  now?: () => number;
}
const reply = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
const REFUSED = { forbidden: 403, deleted: 410, full: 413, clock: 400 } as const;

/** Reads a JSON body without ever buffering more than the limit. */
async function readJson(request: Request, max: number): Promise<{ value: unknown } | { status: number }> {
  if (Number(request.headers.get("Content-Length") ?? 0) > max) return { status: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { status: 400 };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "", size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += (value as Uint8Array).length) > max) {
        await reader.cancel();
        return { status: 413 };
      }
      text += decoder.decode(value as Uint8Array, { stream: true });
    }
    return { value: JSON.parse(text + decoder.decode()) };
  } catch {
    return { status: 400 };
  }
}

export async function ingest(request: Request, route: string, deps: IngestDeps): Promise<Response> {
  if (route === "status") {
    if (request.method !== "GET") return reply(405);
    return reply(await (deps.store?.ready().then(() => 204, () => 503) ?? 503));
  }
  if (route !== "batch" && route !== "forget") return reply(404);
  if (request.method !== "POST") return reply(405);
  if (!deps.sameOrigin(request)) return reply(403);
  if (!/^application\/json\b/i.test(request.headers.get("Content-Type") ?? "")) return reply(415);
  if (!deps.store) return reply(503);
  if (!(await deps.allow(request))) return reply(429);
  const body = await readJson(request, LIMITS.bytes);
  if ("status" in body) return reply(body.status);
  const now = (deps.now ?? Date.now)();
  try {
    if (route === "forget") {
      const sessions = tokens(body.value);
      if (!sessions) return reply(400);
      deps.deleted(await deps.store.forget(sessions, now));
      return reply(204);
    }
    const parsed = parseBatch(body.value, deps.known);
    if (!parsed.ok) return reply(400);
    const batch: Batch = parsed.batch, stored = await deps.store.append(batch, now);
    if (!stored.ok) return reply(REFUSED[stored.reason]);
    deps.publish(stored);
    return reply(204);
  } catch {
    return reply(503);
  }
}

function tokens(v: unknown): Array<{ sid: string; key: string }> | null {
  const list = (v as { sessions?: unknown } | null)?.sessions;
  if (!Array.isArray(list) || list.length > 200) return null;
  const ok = list.every((s) => typeof s?.sid === "string" && UUID.test(s.sid) && typeof s.key === "string" && UUID.test(s.key));
  return ok ? list.map(({ sid, key }) => ({ sid, key })) : null;
}
