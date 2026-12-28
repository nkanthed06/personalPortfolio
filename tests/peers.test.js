import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "./layout.js";
import { capture } from "../src/live/grid.js";
import { Peer, makeSender } from "../src/live/peers.js";
import { runtime, socket, inbox } from "./runtime.js";
globalThis.scrollY = globalThis.scrollX = 0;
test("different windows follow the same paragraph with asymmetric disclosures", async (t) => {
  const mf = await runtime();
  t.after(() => mf.dispose());
  const a = inbox(await socket(mf)),
    b = inbox(await socket(mf));
  const { id, color } = await a.read();
  await a.read();
  await b.read();
  const wide = layout(),
    narrow = layout(),
    indicator = narrow.doc.createElement("span");
  const remote = new Peer(id, color, indicator);
  wide.map.get("experience.amazon").open = true;
  const anchor = "projects.jobs.type",
    extra = "experience.amazon.place";
  wide.place(anchor, 652, 655, 460, 32);
  narrow.place(anchor, 10, 102, 320, 48);
  wide.place("projects", 120, 360, 1100, 900);
  narrow.place("projects", 10, 0, 320, 1200);
  const send = async (point) => {
    a.ws.send(JSON.stringify({ type: "move", point }));
    const msg = await b.read();
    assert.equal(msg.id, remote.id);
    remote.accept(msg.point, narrow.map, msg.point.t, false);
    remote.frame(narrow.map, msg.point.t, false);
  };
  const now = Date.now();
  await send(capture(wide.map.get(anchor), 882, 663, now));
  assert.deepEqual(remote.screen, { x: 170, y: 114 });
  assert.equal(remote.dot.region, "projects");
  wide.place("about.story", 60, 24, 500, 36);
  narrow.place("about.story", 22, 28, 250, 80);
  await send(capture(wide.map.get("about.story"), 185, 42, now + 34));
  assert.ok(remote.screen.x > 84.5 && remote.screen.x < 170);
  wide.place(extra, 12, 140, 300, 80);
  narrow.place(extra, 16, 90, 320, 140);
  await send(capture(wide.map.get(extra), 162, 180, now + 68));
  assert.equal(indicator.hidden, true);
  narrow.map.get("experience.amazon").open = true;
  remote.frame(narrow.map, now + 80, true);
  assert.equal(indicator.hidden, false);
  assert.deepEqual(remote.screen, { x: 176, y: 160 });
  b.ws.close(1000);
  a.ws.close(1000);
});
test("latest-only throttle transmits at most 30 movements/s, then goes silent", () => {
  let clock = 0,
    next;
  const messages = [];
  const sender = makeSender(
    (m) => messages.push(m),
    () => clock,
    (cb, delay) => {
      next = { cb, t: clock + delay };
      return 1;
    },
    () => {
      next = null;
    },
  );
  for (; clock < 2000; clock++) {
    if (next && next.t <= clock) {
      const { cb } = next;
      next = null;
      cb();
    }
    if (clock < 1000) sender.offer({ t: clock }, clock === 1);
  }
  assert.ok(messages.filter((m) => m.point.t < 999).length <= 30);
  assert.equal(messages.at(-1).point.t, 999);
  assert.equal(messages[1].reset, true);
  assert.equal(next, null);
});
