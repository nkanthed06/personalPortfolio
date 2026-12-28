// Sequential blue for magnitude, blue and red around gray for sign.
export const SPEED = [
  { from: 0, color: "#84b9f3" }, { from: 150, color: "#519ced" }, { from: 400, color: "#257de0" },
  { from: 900, color: "#1757ac" }, { from: 1800, color: "#0e3d7e" },
] as const;
export const ACCELERATION = [
  { from: -Infinity, color: "#dc3c3d", name: "Braking hard" }, { from: -8000, color: "#eb8a8a", name: "Braking" },
  { from: -1500, color: "#9aa5aa", name: "Steady" }, { from: 1500, color: "#6aabf1", name: "Speeding up" },
  { from: 8000, color: "#1b64be", name: "Speeding up hard" },
] as const;
export const bucket = (scale: ReadonlyArray<{ from: number }>, v: number) => {
  let i = scale.length - 1;
  while (i > 0 && v < scale[i]!.from) i--;
  return i;
};
const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"].map((c) =>
  [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number]);
/** Continuous version of the blue ramp, v from 0 to 1. */
export function ramp(v: number): [number, number, number] {
  const p = Math.max(0, Math.min(1, v)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(p)), k = p - i;
  return [0, 1, 2].map((c) => Math.round(RAMP[i]![c]! + (RAMP[i + 1]![c]! - RAMP[i]![c]!) * k)) as [number, number, number];
}
export const css = (v: number, alpha = 1) => `rgba(${ramp(v).join(",")},${alpha})`;
export const INK = "#122733", ACCENT = "#c94a10", HALO = "#ffffff";
