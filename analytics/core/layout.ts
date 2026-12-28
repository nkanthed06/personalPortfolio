// Moves positions between layouts. A sample remembers its element and where inside
// it the pointer was, so the same moment can be drawn on any screen size.
import type { Box, Layout, Sample } from "./types.ts";

const indexes = new WeakMap<Layout, Map<string, Box>>();
export function boxOf(layout: Layout, anchor: string): Box | null {
  let index = indexes.get(layout);
  if (!index) indexes.set(layout, (index = new Map(layout.boxes.map((b) => [b[0], b]))));
  return index.get(anchor) ?? null;
}

/** The anchor's box, or that of its nearest listed parent when it is hidden here. */
export function nearestBox(layout: Layout, anchor: string): Box | null {
  for (let id = anchor; id; id = id.slice(0, Math.max(0, id.lastIndexOf("."))))
    if (boxOf(layout, id)) return boxOf(layout, id);
  return null;
}

/** Document position as fractions of the page, independent of resolution. */
export const normalize = (layout: Layout, p: { x: number; y: number }) => ({
  x: p.x / Math.max(1, layout.docW),
  y: p.y / Math.max(1, layout.docH),
});

export function reproject(
  sample: Pick<Sample, "x" | "y" | "a" | "u" | "v">, from: Layout | null, to: Layout,
): { x: number; y: number } {
  const box = sample.a ? boxOf(to, sample.a) : null;
  if (box) return { x: box[1] + sample.u * box[3], y: box[2] + sample.v * box[4] };
  if (!from) return { x: sample.x, y: sample.y };
  const n = normalize(from, sample);
  return { x: n.x * to.docW, y: n.y * to.docH };
}
