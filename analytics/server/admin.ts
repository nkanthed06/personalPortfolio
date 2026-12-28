// Private read API. The caller must have verified the owner before calling it.
import { UUID } from "../core/validate.ts";
import type { Store } from "./store.ts";

/** A session with no word for this long is no longer shown as live. */
export const LIVE_MS = 60_000;
export interface AdminDeps {
  store: Store;
  sameOrigin(request: Request): boolean;
  deleted(sids: string[]): void;
  now?: () => number;
}

export async function adminApi(request: Request, route: string, params: URLSearchParams, deps: AdminDeps): Promise<Response> {
  const now = (deps.now ?? Date.now)(), { store } = deps;
  const [name, id, extra] = route.split("/");
  const none = (status: number) => new Response(null, { status });
  if (extra !== undefined) return none(404);
  if (request.method === "DELETE") {
    if (name !== "session" || !id || !UUID.test(id)) return none(404);
    if (!deps.sameOrigin(request)) return none(403);
    await store.remove(id, now);
    deps.deleted([id]);
    return none(204);
  }
  if (request.method !== "GET") return none(405);
  const time = (key: string, otherwise: number) => {
    const raw = params.get(key);
    return raw === null ? otherwise : /^\d{1,15}$/.test(raw) ? Number(raw) : NaN;
  };
  const from = time("from", 0), to = time("to", now + 1000);
  if (!(from <= to)) return none(400);
  if (name === "sessions" && id === undefined) {
    const live = params.get("live") === "1";
    return Response.json(await store.sessions({ from, to, limit: 200, ...(live ? { activeSince: now - LIVE_MS } : {}) }));
  }
  if (name === "summaries" && id === undefined) {
    const after = params.get("after") ?? "";
    if (after && !UUID.test(after)) return none(400);
    return Response.json(await store.summaries({ from, to, after, limit: 100 }));
  }
  if (name === "layouts" && id === undefined) return Response.json(await store.layoutsInUse(30));
  if (name === "layout" && id && /^[0-9a-f]{32}$/.test(id)) {
    const layout = await store.layout(id);
    return layout ? Response.json(layout) : none(404);
  }
  if (name === "session" && id && UUID.test(id)) {
    const session = await store.session(id);
    return session ? Response.json(session) : none(404);
  }
  return none(404);
}
