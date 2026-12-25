import { project, pointDot } from "./grid.js";
import { palette, validPoint } from "./schema.js";
import { Motion } from "./motion.js";

export function makeSender(
  send,
  clock = () => performance.now(),
  defer = setTimeout,
  cancel = clearTimeout,
) {
  let latest = null,
    timer = null,
    last = -Infinity;
  function flush() {
    timer = null;
    if (!latest) return;
    const delay = 34 - (clock() - last);
    if (delay > 0) {
      timer = defer(flush, Math.ceil(delay));
      return;
    }
    const message = latest;
    latest = null;
    last = clock();
    send(message);
  }
  return {
    offer(point, reset) {
      latest = { type: "move", point, reset: !!(reset || latest?.reset) };
      if (timer === null) flush();
    },
    clear() {
      cancel(timer);
      timer = null;
      latest = null;
    },
  };
}
export class Peer {
  constructor(id, color, el) {
    this.id = id;
    this.color = color;
    this.el = el;
    this.motion = new Motion();
    this.screen = null;
    this.dot = null;
    this.point = null;
    this.time = 0;
  }
  accept(point, map, now, reset) {
    if (!validPoint(point) || this.point?.t >= point.t) return;
    if (reset || !this.screen) this.motion.reset();
    this.motion.sample(
      point,
      (p) => {
        const v = project(map, p);
        return v && { x: v.x + scrollX, y: v.y + scrollY };
      },
      now,
    );
    this.point = point;
  }
  frame(map, now, instant) {
    if (!this.point) return false;
    const target = project(map, this.point);
    if (!target) {
      this.screen = null;
      this.el.hidden = true;
      this.motion.reset();
      this.dot = null;
      return false;
    }
    this.dot = pointDot(map, this.point, target);
    // Do the entire interpolation in viewport space, including anchor changes.
    if (!this.screen || instant) this.screen = { ...target };
    const f = 1 - Math.exp(-Math.max(1, Math.min(80, now - this.time)) / 36);
    this.time = now;
    const s = this.screen;
    s.x += (target.x - s.x) * f;
    s.y += (target.y - s.y) * f;
    const moving = Math.hypot(target.x - s.x, target.y - s.y) > 0.35;
    if (!moving) this.screen = target;
    this.el.hidden = false;
    this.el.style.transform = "translate3d(" + this.screen.x + "px," + this.screen.y + "px,0)";
    return moving;
  }
}

export function presence(map, wakes, invalidate, reduced) {
  let ws = null,
    attempt = 0,
    retry,
    hideTimer,
    paused = false,
    color = palette[1],
    reflow = false;
  const peers = new Map();
  function drop(id) {
    peers.get(id)?.el.remove();
    peers.delete(id);
    wakes.clear(id);
  }
  function clear() {
    for (const id of peers.keys()) drop(id);
    sender.clear();
    invalidate();
  }
  function join(item) {
    if (
      !palette.includes(item.color) ||
      typeof item.id !== "string" ||
      peers.has(item.id) ||
      peers.size >= 32
    )
      return;
    const el = document.createElement("span");
    el.className = "live-peer";
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    el.style.color = item.color;
    el.innerHTML =
      '<svg width="21" height="24" viewBox="-2 -2 23 26"><path d="M0 0 17 12 9 13 5 21Z" fill="currentColor" stroke="white" stroke-linejoin="round" stroke-width="1.5"/></svg>';
    document.body.appendChild(el);
    const peer = new Peer(item.id, item.color, el);
    peers.set(item.id, peer);
    if (item.point) peer.accept(item.point, map, performance.now(), true);
  }
  function receive(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg?.type === "welcome") {
      attempt = 0;
      if (palette.includes(msg.color)) color = msg.color;
      msg.peers?.forEach(join);
    } else if (msg?.type === "join") join(msg);
    else if (msg?.type === "leave") drop(msg.id);
    else if (msg?.type === "move")
      peers.get(msg.id)?.accept(msg.point, map, performance.now(), msg.reset);
    invalidate();
  }
  function send(obj) {
    try {
      if (ws?.readyState === 1 && ws.bufferedAmount < 2048) ws.send(JSON.stringify(obj));
    } catch {}
  }
  const sender = makeSender(send);
  function reconnect() {
    clearTimeout(retry);
    if (paused || document.hidden) return;
    const ms = Math.min(30000, 500 * 2 ** Math.min(6, attempt++));
    retry = setTimeout(connect, ms * (0.8 + Math.random() * 0.4));
  }
  function close() {
    clearTimeout(retry);
    clearTimeout(hideTimer);
    const old = ws;
    ws = null;
    try {
      old?.close(1000, "Away");
    } catch {}
    clear();
  }
  function connect() {
    if (paused || document.hidden || ws || !window.WebSocket || !/^https?:$/.test(location.protocol))
      return;
    const url = new URL("/api/live", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    try {
      ws = new WebSocket(url);
    } catch {
      reconnect();
      return;
    }
    const socket = ws;
    socket.onopen = () => {
      if (ws === socket && document.hidden) send({ type: "hidden" });
    };
    socket.onmessage = (e) => {
      if (ws === socket) receive(e.data);
    };
    socket.onerror = () => {
      try {
        socket.close();
      } catch {}
    };
    socket.onclose = () => {
      if (socket !== ws) return;
      ws = null;
      clear();
      reconnect();
    };
  }
  document.addEventListener("visibilitychange", () => {
    clearTimeout(hideTimer);
    if (document.hidden) {
      sender.clear();
      send({ type: "hidden" });
      hideTimer = setTimeout(close, 4500);
    } else {
      send({ type: "visible" });
      connect();
      invalidate();
    }
  });
  addEventListener("pagehide", () => {
    paused = true;
    close();
  });
  addEventListener("pageshow", () => {
    paused = false;
    connect();
  });
  addEventListener("online", () => {
    clearTimeout(retry);
    connect();
  });
  connect();
  return {
    get color() {
      return color;
    },
    move(point, fresh) {
      if (ws?.readyState === 1 && !document.hidden) sender.offer(point, fresh);
    },
    rebase() {
      reflow = true;
      sender.clear();
      for (const peer of peers.values()) peer.motion.reset();
    },
    draw(now) {
      let active = false;
      for (const peer of peers.values()) {
        const moving = peer.frame(map, now, reflow || reduced.matches);
        if (moving) active = true;
        const v = peer.motion.at(now);
        if (peer.el.hidden) wakes.clear(peer.id);
        else if (!reduced.matches && v.heading !== null) {
          wakes.push(peer.id, peer.screen, v, peer.color, now);
          active = true;
        }
      }
      reflow = false;
      return active;
    },
  };
}
