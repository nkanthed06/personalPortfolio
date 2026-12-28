// Shared vocabulary of the engine. Times are whole milliseconds since the session
// started. Positions are whole CSS pixels in document space.

export const VERSION = 1;

/** One pointer sample, P(t) = [x, y, t], with what is needed to rebuild it elsewhere. */
export interface Sample {
  t: number;
  /** Absolute document coordinates. */
  x: number;
  y: number;
  /** Vertical scroll offset at the time, so x and y - sy are the viewport position. */
  sy: number;
  /** Stable element identifier, or "" outside every anchor. */
  a: string;
  /** Position within the anchor, from 0 to 1. */
  u: number;
  v: number;
}

export type NavigationKey =
  | "Tab" | "Enter" | "Escape" | "Space" | "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"
  | "PageUp" | "PageDown" | "Home" | "End";
export const NAVIGATION_KEYS: readonly NavigationKey[] = [
  "Tab", "Enter", "Escape", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "PageUp", "PageDown", "Home", "End",
];
export type GestureKind = "tap" | "swipe" | "pinch" | "press";
export const GESTURES: readonly GestureKind[] = ["tap", "swipe", "pinch", "press"];

interface At { t: number }
interface Placed extends At { x: number; y: number; a: string; u: number; v: number }

export interface PageEvent extends At { k: "page"; path: string }
export interface ViewportEvent extends At { k: "viewport"; w: number; h: number; /** Device pixel ratio times 100. */ dpr: number }
export interface ScrollEvent extends At { k: "scroll"; y: number; /** Pixels per second. */ vel: number }
export interface ClickEvent extends Placed { k: "click"; /** The target does nothing when clicked. */ dead: boolean }
export interface DragEvent extends Placed { k: "drag"; x1: number; y1: number; ms: number }
export interface HoverEvent extends At { k: "hover"; a: string; ms: number }
export interface GestureEvent extends Placed { k: "gesture"; g: GestureKind; dx: number; dy: number; ms: number }
export interface KeyEvent extends At { k: "key"; key: NavigationKey }
export interface VisibilityEvent extends At { k: "visible"; on: boolean }
export interface ActivityEvent extends At { k: "active"; on: boolean }
export interface SectionEvent extends At { k: "section"; a: string }
export interface ToggleEvent extends At { k: "toggle"; a: string; open: boolean }
/** Points to the layout in force from this time on. */
export interface LayoutEvent extends At { k: "layout"; id: string }

export type AnalyticsEvent =
  | PageEvent | ViewportEvent | ScrollEvent | ClickEvent | DragEvent | HoverEvent | GestureEvent
  | KeyEvent | VisibilityEvent | ActivityEvent | SectionEvent | ToggleEvent | LayoutEvent;

export type Box = [anchor: string, x: number, y: number, w: number, h: number];
/** Geometry only: identifiers and rectangles, never text, attributes or markup. */
export interface Layout {
  /** Version of the website that produced it. */
  build: string;
  w: number;
  h: number;
  docW: number;
  docH: number;
  boxes: Box[];
}

export type Device = "desktop" | "tablet" | "mobile";
export const DEVICES: readonly Device[] = ["desktop", "tablet", "mobile"];

/** What the browser posts. */
export interface Batch {
  v: typeof VERSION;
  /** Random session identifier, and the secret that lets this browser extend or delete it. */
  sid: string;
  key: string;
  /** Page load and batch number. Together with sid they identify a batch once. */
  load: string;
  n: number;
  /** Session clock when the batch was sent. */
  now: number;
  device: Device;
  /** Names used by moves, in order of first use. */
  dict: string[];
  /** Delta-encoded samples, see codec.ts. */
  moves: number[];
  events: AnalyticsEvent[];
  layouts: Array<{ t: number; layout: Layout }>;
  end?: boolean;
}

/** What is stored for a batch and pushed to the live view. */
export interface Chunk {
  t0: number;
  t1: number;
  dict: string[];
  moves: number[];
  events: AnalyticsEvent[];
}

/** A whole session, decoded and in time order. */
export interface Recording {
  samples: Sample[];
  events: AnalyticsEvent[];
}
