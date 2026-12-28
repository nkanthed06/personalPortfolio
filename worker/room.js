import { DurableObject } from "cloudflare:workers";
import { validPoint, palette } from "../src/live/schema.js";

export const LIMIT = 32;
const HIDDEN_MS = 4500;
export function sameOrigin(req, env) {
  const url = new URL(req.url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const allowed = local || [env.SITE_ORIGIN, env.WWW_ORIGIN].includes(url.origin);
  return allowed && req.headers.get("Origin") === url.origin;
}
export const deny = (status) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });
export function upgrade(req, env) {
  // Visitors do not see each other. Set SHARE_CURSORS to "on" here and in
  // src/live/main.js to bring shared cursors back.
  if (env.SHARE_CURSORS !== "on") return deny(404);
  if (!sameOrigin(req, env)) return deny(403);
  if (req.method !== "GET" || req.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return deny(426);
  const room = env.ROOM.get(env.ROOM.idFromName("portfolio-v1"));
  // Never forward request metadata or analytics identifiers into the room.
  return room.fetch("https://room.local/", { headers: { Upgrade: "websocket" } });
}

export class PondRoom extends DurableObject {
  peers() {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === 1 && ws.deserializeAttachment()?.active);
  }
  send(ws, message) {
    try {
      ws.send(message);
    } catch {
      this.leave(ws, 1011);
    }
  }
  publish(obj, except) {
    const text = JSON.stringify(obj);
    for (const socket of this.peers()) if (socket !== except) this.send(socket, text);
  }
  fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") return deny(426);
    const peers = this.peers();
    if (peers.length >= LIMIT) return deny(503);
    const [client, ws] = Object.values(new WebSocketPair());
    const id = crypto.randomUUID(),
      color = palette[Math.floor(Math.random() * palette.length)];
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({ id, color, active: true, recent: [], until: 0, last: null });
    const roster = peers
      .map((p) => p.deserializeAttachment())
      .map(({ id, color, last }) => ({ id, color, point: last }));
    this.send(ws, JSON.stringify({ type: "welcome", id, color, peers: roster }));
    this.publish({ type: "join", id, color }, ws);
    return new Response(null, { status: 101, webSocket: client });
  }
  leave(ws, code = 1000) {
    const a = ws.deserializeAttachment();
    if (!a?.active) return;
    a.active = false;
    ws.serializeAttachment(a);
    this.publish({ type: "leave", id: a.id }, ws);
    try {
      ws.close(code, "Disconnected");
    } catch {}
  }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 384 || new TextEncoder().encode(raw).length > 384)
      return this.leave(ws, 1009);
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return this.leave(ws, 1007);
    }
    const a = ws.deserializeAttachment();
    if (!a?.active) return;
    const now = Date.now();
    a.recent = a.recent.filter((t) => now - t < 1000);
    // Allow a small amount of network jitter, drop surplus moves and close floods.
    if (a.recent.length >= 45) return this.leave(ws, 1008);
    a.recent.push(now);
    if (msg?.type === "hidden" || msg?.type === "visible") {
      a.until = msg.type === "hidden" ? now + HIDDEN_MS : 0;
      ws.serializeAttachment(a);
      if (a.until) {
        const scheduled = await this.ctx.storage.getAlarm();
        if (!scheduled || scheduled > a.until) await this.ctx.storage.setAlarm(a.until);
      }
      return;
    }
    const p = msg?.point;
    if (msg?.type !== "move" || !validPoint(p) || Math.abs(p.t - now) > 300000)
      return this.leave(ws, 1008);
    if (a.until || a.recent.length > 30 || p.t <= (a.last?.t || 0)) {
      ws.serializeAttachment(a);
      return;
    }
    // Rebuild an explicit wire object. Extra fields never reach other visitors.
    a.last = { anchor: p.anchor, x: p.x, y: p.y, t: p.t };
    ws.serializeAttachment(a);
    this.publish({ type: "move", id: a.id, point: a.last, reset: msg.reset === true }, ws);
  }
  async alarm() {
    let next = Infinity;
    for (const ws of this.peers()) {
      const { until } = ws.deserializeAttachment();
      if (!until) continue;
      if (until <= Date.now()) this.leave(ws);
      else next = Math.min(next, until);
    }
    if (next < Infinity) await this.ctx.storage.setAlarm(next);
  }
  webSocketClose(ws) {
    this.leave(ws);
  }
  webSocketError(ws) {
    this.leave(ws, 1011);
  }
}
