// Adds session summaries together for the analytics and heatmap views.
import type { AnchorUse, Cells, Summary } from "./summary.ts";

export interface ReportConfig {
  sections: readonly string[];
  /** Anchors whose opening counts as viewing a project. */
  projects: readonly string[];
  /** Link anchors behind each conversion. An empty list means the site has none. */
  conversions: Readonly<Record<string, readonly string[]>>;
}
export interface SectionReport {
  id: string;
  /** Measured: sessions that reached it, and active time while it was on screen. */
  sessions: number;
  meanMs: number;
  /** Measured: share of its sessions that ended there. */
  exitRate: number;
  /** Inferred: 0 to 1, see attention(). */
  attention: number;
}
export interface Report {
  sessions: number;
  meanDurationMs: number;
  meanActiveMs: number;
  meanSpeed: number;
  distance: number;
  meanScrollDepth: number;
  /** Share of sessions that saw each tenth of the page. */
  scrollReach: number[];
  clicks: number;
  deadClicks: number;
  repeatedClicks: number;
  hesitations: number;
  elements: Array<{ id: string } & AnchorUse>;
  projects: Array<{ id: string; opens: number; hoverMs: number }>;
  /** Null when the site has no such link. */
  conversions: Record<string, number | null>;
  sections: SectionReport[];
}

const ratio = (a: number, b: number) => (b ? a / b : 0);

/**
 * An inference, not a measurement: nobody can tell from a pointer where someone
 * looks. It blends active time, hovering and clicks, each relative to the section
 * with the most, and is meant only for comparing sections with each other.
 */
export function attention(share: { active: number; hover: number; clicks: number }): number {
  return 0.6 * share.active + 0.25 * share.hover + 0.15 * share.clicks;
}

export function mergeCells(summaries: readonly Summary[], kind: keyof Summary["heat"]): Cells {
  const total: Cells = {};
  for (const s of summaries) for (const [k, n] of Object.entries(s.heat[kind])) total[k] = (total[k] ?? 0) + n;
  return total;
}

export function report(all: readonly Summary[], config: ReportConfig): Report {
  const n = all.length, sum = (f: (s: Summary) => number) => all.reduce((t, s) => t + f(s), 0);
  const use = new Map<string, AnchorUse>();
  for (const s of all)
    for (const [id, u] of Object.entries(s.anchors)) {
      const t = use.get(id) ?? { clicks: 0, hoverMs: 0, opens: 0 };
      use.set(id, { clicks: t.clicks + u.clicks, hoverMs: t.hoverMs + u.hoverMs, opens: t.opens + u.opens });
    }
  const within = (section: string, f: (u: AnchorUse) => number) =>
    [...use].reduce((t, [id, u]) => (id === section || id.startsWith(section + ".") ? t + f(u) : t), 0);
  const raw = config.sections.map((id) => {
    const seen = all.filter((s) => id in s.sections);
    return {
      id,
      sessions: seen.length,
      active: seen.reduce((t, s) => t + s.sections[id]!, 0),
      exits: seen.filter((s) => s.lastSection === id).length,
      hover: within(id, (u) => u.hoverMs),
      clicks: within(id, (u) => u.clicks),
    };
  });
  const most = (f: (r: (typeof raw)[number]) => number) => Math.max(1, ...raw.map(f));
  const top = { active: most((r) => r.active), hover: most((r) => r.hover), clicks: most((r) => r.clicks) };
  return {
    sessions: n,
    meanDurationMs: ratio(sum((s) => s.durationMs), n),
    meanActiveMs: ratio(sum((s) => s.activeMs), n),
    // Weighted by time spent moving, so a short flick does not outweigh a long visit.
    meanSpeed: ratio(sum((s) => s.motion.distance), sum((s) => s.motion.movingMs) / 1000),
    distance: sum((s) => s.motion.distance),
    meanScrollDepth: ratio(sum((s) => s.scrollDepth), n),
    scrollReach: Array.from({ length: 10 }, (_, i) =>
      ratio(all.filter((s) => s.scrollDepth >= (i + 1) / 10 - 0.005).length, n)),
    clicks: sum((s) => s.clicks),
    deadClicks: sum((s) => s.deadClicks),
    repeatedClicks: sum((s) => s.repeatedClicks),
    hesitations: sum((s) => s.hesitations),
    elements: [...use]
      .map(([id, u]) => ({ id, ...u }))
      .sort((a, b) => b.clicks + b.opens - (a.clicks + a.opens) || b.hoverMs - a.hoverMs),
    projects: config.projects
      .map((id) => ({ id, opens: use.get(id)?.opens ?? 0, hoverMs: within(id, (u) => u.hoverMs) }))
      .sort((a, b) => b.opens - a.opens || b.hoverMs - a.hoverMs),
    conversions: Object.fromEntries(
      Object.entries(config.conversions).map(([name, ids]) => [
        name, ids.length ? ids.reduce((t, id) => t + (use.get(id)?.clicks ?? 0), 0) : null,
      ])),
    sections: raw.map((r) => ({
      id: r.id,
      sessions: r.sessions,
      meanMs: ratio(r.active, r.sessions),
      exitRate: ratio(r.exits, r.sessions),
      attention: attention({ active: r.active / top.active, hover: r.hover / top.hover, clicks: r.clicks / top.clicks }),
    })),
  };
}
