// One Durable Object that relays stored batches to the owner's open dashboards and
// does the heavier background work, away from visitors' requests.
import { DurableObject } from "cloudflare:workers";
import type { Appended } from "./store.ts";
import { D1Store } from "./d1.ts";
import { processSessions } from "./process.ts";

/** An open dashboard must sign in again after this long. */
const SOCKET_MS = 3_600_000;

export class InsightsHub extends DurableObject<{ DB: D1Database }> {
  /** Reached only through the Worker, after it has verified the owner. */
  override fetch(request: Request): Response {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response(null, { status: 426 });
    if (this.ctx.getWebSockets().length >= 8) return new Response(null, { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment(Date.now() + SOCKET_MS);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  publish(update: Extract<Appended, { ok: true }>) {
    const { session, chunk } = update;
    this.send({ type: "chunk", session, chunk });
  }
  deleted(sids: string[]) {
    if (sids.length) this.send({ type: "deleted", sids });
  }
  process(): Promise<number> {
    return processSessions(new D1Store(this.env.DB), Date.now());
  }
  private send(message: unknown) {
    const text = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        if ((ws.deserializeAttachment() as number) < Date.now()) ws.close(4001, "Sign in again");
        else ws.send(text);
      } catch {}
    }
  }
  /** Dashboards only listen. */
  override webSocketMessage(ws: WebSocket) {
    ws.close(1008, "Read only");
  }
  override webSocketClose(ws: WebSocket) {
    try {
      ws.close();
    } catch {}
  }
}
