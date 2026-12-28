// Every byte from a browser passes through here. The result is rebuilt field by
// field, so nothing unexpected is stored or reaches the dashboard.
import { STRIDE } from "./codec.ts";
import {
  DEVICES, GESTURES, NAVIGATION_KEYS, VERSION,
  type AnalyticsEvent, type Batch, type Box, type Layout,
} from "./types.ts";

export const LIMITS = {
  bytes: 48 * 1024,
  samples: 400,
  events: 200,
  layouts: 4,
  boxes: 400,
  /** Longest session clock accepted, in milliseconds. */
  session: 12 * 3_600_000,
  coordinate: 200_000,
} as const;

export type AnchorTest = (id: string) => boolean;
export const wellFormed: AnchorTest = (id) => id.length <= 64 && /^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/i.test(id);

class Invalid extends Error {}
const fail = (what: string): never => {
  throw new Invalid(what);
};
type Raw = Record<string, unknown>;
const object = (v: unknown, what: string): Raw =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : fail(what);
const list = (v: unknown, max: number, what: string): unknown[] =>
  Array.isArray(v) && v.length <= max ? v : fail(what);
const int = (v: unknown, min: number, max: number, what: string): number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : fail(what);
const unit = (v: unknown, what: string): number =>
  typeof v === "number" && v >= 0 && v <= 1 ? Math.round(v * 1000) / 1000 : fail(what);
const flag = (v: unknown, what: string): boolean => (typeof v === "boolean" ? v : fail(what));
const pick = <T extends string>(v: unknown, from: readonly T[], what: string): T =>
  from.includes(v as T) ? (v as T) : fail(what);
const match = (v: unknown, re: RegExp, what: string): string => (typeof v === "string" && re.test(v) ? v : fail(what));

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const XY = LIMITS.coordinate;

export type Parsed = { ok: true; batch: Batch } | { ok: false; error: string };

export function parseBatch(input: unknown, known: AnchorTest = wellFormed): Parsed {
  try {
    return { ok: true, batch: batch(input, known) };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}

function batch(input: unknown, known: AnchorTest): Batch {
  const b = object(input, "batch");
  if (b.v !== VERSION) fail("version");
  const now = int(b.now, 0, LIMITS.session, "now");
  const time = (v: unknown) => int(v, 0, now + 1000, "time");
  const anchor = (v: unknown, optional = false): string =>
    typeof v === "string" && ((optional && v === "") || (wellFormed(v) && known(v))) ? v : fail("anchor");
  const dict = list(b.dict, LIMITS.samples, "dict").map((a) => anchor(a, true));
  const moves = checkMoves(list(b.moves, LIMITS.samples * STRIDE, "moves"), dict.length, now + 1000);
  const layouts = list(b.layouts, LIMITS.layouts, "layouts").map((v) => {
    const l = object(v, "layout");
    return { t: time(l.t), layout: layout(object(l.layout, "layout"), anchor) };
  });
  const events = list(b.events, LIMITS.events, "events").map((v) => event(object(v, "event"), time, anchor));
  for (let i = 1; i < events.length; i++) if (events[i]!.t < events[i - 1]!.t) fail("event order");
  return {
    v: VERSION,
    sid: match(b.sid, UUID, "sid"),
    key: match(b.key, UUID, "key"),
    load: match(b.load, /^[0-9a-f]{8}$/, "load"),
    n: int(b.n, 0, 1e6, "n"),
    now,
    device: pick(b.device, DEVICES, "device"),
    dict,
    moves,
    events,
    layouts,
    ...(b.end === true ? { end: true } : {}),
  };
}

function checkMoves(raw: unknown[], names: number, latest: number): number[] {
  if (raw.length % STRIDE) fail("moves");
  let t = 0, x = 0, y = 0, sy = 0;
  for (let i = 0; i < raw.length; i += STRIDE) {
    t += int(raw[i], 0, latest, "moves");
    x += int(raw[i + 1], -XY, XY, "moves");
    y += int(raw[i + 2], -XY, XY, "moves");
    sy += int(raw[i + 3], -XY, XY, "moves");
    int(raw[i + 4], 0, names - 1, "moves");
    int(raw[i + 5], 0, 1000, "moves");
    int(raw[i + 6], 0, 1000, "moves");
    if (t > latest || Math.min(x, y, sy) < -XY || Math.max(x, y, sy) > XY) fail("moves");
  }
  return raw as number[];
}

function layout(l: Raw, anchor: (v: unknown) => string): Layout {
  const size = (v: unknown) => int(v, 1, XY, "layout");
  return {
    build: match(l.build, /^[\w.-]{1,40}$/, "build"),
    w: size(l.w),
    h: size(l.h),
    docW: size(l.docW),
    docH: size(l.docH),
    boxes: list(l.boxes, LIMITS.boxes, "boxes").map((v): Box => {
      const [a, ...n] = list(v, 5, "box");
      if (n.length !== 4) fail("box");
      return [anchor(a), ...(n.map((c) => int(c, -XY, XY, "box")) as [number, number, number, number])];
    }),
  };
}

function event(e: Raw, time: (v: unknown) => number, anchor: (v: unknown, optional?: boolean) => string): AnalyticsEvent {
  const t = time(e.t);
  const n = (v: unknown) => int(v, -XY, XY, "event");
  const ms = (v: unknown) => int(v, 0, LIMITS.session, "event");
  const placed = () => ({ x: n(e.x), y: n(e.y), a: anchor(e.a, true), u: unit(e.u, "event"), v: unit(e.v, "event") });
  switch (e.k) {
    case "page": return { k: "page", t, path: match(e.path, /^\/[\w./-]{0,120}$/, "path") };
    case "viewport": return { k: "viewport", t, w: int(e.w, 1, 20_000, "event"), h: int(e.h, 1, 20_000, "event"), dpr: int(e.dpr, 10, 1000, "event") };
    case "scroll": return { k: "scroll", t, y: n(e.y), vel: n(e.vel) };
    case "click": return { k: "click", t, ...placed(), dead: flag(e.dead, "event") };
    case "drag": return { k: "drag", t, ...placed(), x1: n(e.x1), y1: n(e.y1), ms: ms(e.ms) };
    case "hover": return { k: "hover", t, a: anchor(e.a), ms: ms(e.ms) };
    case "gesture": return { k: "gesture", t, ...placed(), g: pick(e.g, GESTURES, "event"), dx: n(e.dx), dy: n(e.dy), ms: ms(e.ms) };
    case "key": return { k: "key", t, key: pick(e.key, NAVIGATION_KEYS, "event") };
    case "visible": return { k: "visible", t, on: flag(e.on, "event") };
    case "active": return { k: "active", t, on: flag(e.on, "event") };
    case "section": return { k: "section", t, a: anchor(e.a) };
    case "toggle": return { k: "toggle", t, a: anchor(e.a), open: flag(e.open, "event") };
    // Layout references are created by the server only.
    default: return fail("event kind");
  }
}
