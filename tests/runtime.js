import { base } from "../scripts/local-worker.js";
import { runtime as start } from "../scripts/local-worker.js";
export { base, database } from "../scripts/local-worker.js";
// Shared cursors are off on the site. These tests cover the code while it is kept.
export const runtime = (opts = {}) =>
  start({ ...opts, bindings: { SHARE_CURSORS: "on", ...opts.bindings } });
export const socket = (mf, origin = base) =>
  mf.dispatchFetch(base + "/api/live", { headers: { Upgrade: "websocket", Origin: origin } });
export function inbox(res) {
  const ws = res.webSocket;
  const buffer = [],
    callbacks = [];
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (callbacks.length) callbacks.shift()(msg);
    else buffer.push(msg);
  });
  ws.accept();
  return {
    ws,
    buffer,
    read: () =>
      buffer.length
        ? Promise.resolve(buffer.shift())
        : new Promise((resolve, reject) => {
            const end = setTimeout(() => reject(new Error("missing message")), 2500);
            callbacks.push((msg) => {
              clearTimeout(end);
              resolve(msg);
            });
          }),
  };
}
export const session = () => ({
  id: crypto.randomUUID(),
  writer: crypto.randomUUID(),
  seq: 1,
  choice: "pending",
  ref: "portfolio",
  referrer: "https://ref.example/start?secret=1",
  tracks: [],
  events: [],
});
export const submit = (mf, b) =>
  mf.dispatchFetch(base + "/api/analytics", {
    method: "POST",
    headers: {
      Origin: base,
      "CF-Connecting-IP": "192.0.2.13",
      "User-Agent": "Mozilla Mobile Safari/605.1",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(b),
    cf: { city: "San Diego", region: "California", country: "US", asOrganization: "Example ISP" },
  });
export const track = (t = Date.now()) => ({
  anchor: "projects.crime.type",
  x: 0.2,
  y: 0.4,
  t,
  region: "projects",
  col: 8,
  row: 18,
  vx: 0,
  vy: -1,
});
