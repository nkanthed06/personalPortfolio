// Pointer samples travel as one flat array of small integers. Each sample is the
// difference from the one before: [dt, dx, dy, dsy, anchor, u, v]. The anchor is an
// index into the batch's dictionary, and u and v are thousandths, sent whole.
import type { Chunk, Recording, Sample } from "./types.ts";

export const STRIDE = 7;

export function encode(samples: readonly Sample[]): { dict: string[]; moves: number[] } {
  const dict: string[] = [], index = new Map<string, number>(), moves: number[] = [];
  let t = 0, x = 0, y = 0, sy = 0;
  for (const s of samples) {
    let a = index.get(s.a);
    if (a === undefined) {
      index.set(s.a, (a = dict.length));
      dict.push(s.a);
    }
    moves.push(s.t - t, s.x - x, s.y - y, s.sy - sy, a, Math.round(s.u * 1000), Math.round(s.v * 1000));
    ({ t, x, y, sy } = s);
  }
  return { dict, moves };
}

export function decode({ dict, moves }: { dict: readonly string[]; moves: readonly number[] }): Sample[] {
  const samples: Sample[] = [];
  let t = 0, x = 0, y = 0, sy = 0;
  for (let i = 0; i + STRIDE <= moves.length; i += STRIDE) {
    t += moves[i]!;
    x += moves[i + 1]!;
    y += moves[i + 2]!;
    sy += moves[i + 3]!;
    samples.push({ t, x, y, sy, a: dict[moves[i + 4]!] ?? "", u: moves[i + 5]! / 1000, v: moves[i + 6]! / 1000 });
  }
  return samples;
}

/** Joins stored chunks into one recording. Chunks may arrive in any order. */
export function assemble(chunks: readonly Chunk[]): Recording {
  const samples: Sample[] = [], events: Recording["events"] = [];
  for (const c of chunks) {
    for (const s of decode(c)) samples.push(s);
    for (const e of c.events) events.push(e);
  }
  // Array.sort is stable, so simultaneous events keep the order they were recorded in.
  samples.sort((a, b) => a.t - b.t);
  events.sort((a, b) => a.t - b.t);
  return { samples, events };
}
