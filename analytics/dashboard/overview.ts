import { report, type Report } from "../core/report.ts";
import { label, site } from "../site.config.ts";
import { latest, loadSummaries, type ViewMount } from "./data.ts";
import { compact, count, duration, h, percent } from "./ui.ts";

const tile = (name: string, value: string, note?: string) =>
  h("div", { class: "tile" }, h("span", {}, name), h("strong", {}, value), note && h("small", {}, note));

/** Horizontal bars in one color, each with its value written beside it. */
function bars(items: Array<{ name: string; n: number; text: string }>, empty: string) {
  const top = Math.max(...items.map((i) => i.n), 0);
  if (!top) return h("p", { class: "dim" }, empty);
  return h("div", { class: "bars" }, ...items.map(({ name, n, text }) => {
    const bar = h("i");
    bar.style.width = `${(n / top) * 100}%`;
    return h("div", { title: `${name}: ${text}` }, h("span", {}, name), h("div", {}, bar), h("b", {}, text));
  }));
}
const table = (head: string[], rows: string[][]) =>
  h("table", {}, h("thead", {}, h("tr", {}, ...head.map((t) => h("th", {}, t)))),
    h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((t) => h("td", {}, t))))));
const card = (title: string, note: string | null, ...body: Node[]) =>
  h("section", { class: "card" }, h("h3", {}, title), note && h("p", { class: "dim small" }, note), ...body);

function render(r: Report): Node[] {
  return [
    h("h2", {}, "Measured"),
    h("div", { class: "tiles" },
      tile("Anonymous sessions", count(r.sessions)),
      tile("Average length", duration(r.meanDurationMs)),
      tile("Average active time", duration(r.meanActiveMs)),
      tile("Average cursor speed", `${count(r.meanSpeed)} px/s`, "While moving"),
      tile("Total cursor distance", `${compact(r.distance)} px`),
      ...Object.entries(r.conversions).map(([name, n]) => (n === null ? tile(name, "–", "No such link yet") : tile(name, count(n)))),
      tile("Clicks", count(r.clicks)),
      tile("Clicks with no effect", count(r.deadClicks)),
      tile("Repeated clicks", count(r.repeatedClicks)),
      tile("Pauses over 0.4s", count(r.hesitations))),
    h("div", { class: "cards three" },
      card("Time in each section", "Average active time per session that reached it.",
        bars(r.sections.map((s) => ({ name: label(s.id), n: s.meanMs, text: duration(s.meanMs) })), "No section was viewed.")),
      card("Where sessions end", "Share of a section's sessions that ended there. The last section is naturally high.",
        bars(r.sections.map((s) => ({ name: label(s.id), n: s.exitRate, text: percent(s.exitRate) })), "No section was viewed.")),
      card("Projects opened", "How often each entry was expanded.",
        bars(r.projects.map((p) => ({ name: label(p.id), n: p.opens, text: count(p.opens) })), "No project was opened."))),
    h("div", { class: "cards two" },
      card("How far people scroll", "Share of sessions that saw each depth of the page.",
        bars(r.scrollReach.map((v, i) => ({ name: `${(i + 1) * 10}%`, n: v, text: percent(v) })), "Nothing yet.")),
      card("Most used elements", null,
        table(["Element", "Clicks", "Opened", "Hovered"],
          r.elements.filter((e) => e.id !== "page").slice(0, 9).map((e) => [label(e.id), count(e.clicks), count(e.opens), duration(e.hoverMs)])))),
    h("h2", {}, "Inferred"),
    h("div", { class: "cards" },
      card("Attention score", "An estimate from active time, hovering and clicks, not a measurement. A cursor does not show where someone looks. Use it only to compare sections.",
        bars(r.sections.map((s) => ({ name: label(s.id), n: s.attention, text: String(Math.round(s.attention * 100)) })), "Nothing yet."))),
  ];
}
export const overview: ViewMount = (root, shell) => {
  const job = latest(), current = job.next();
  root.append(h("p", { class: "dim" }, "Loading…"));
  loadSummaries(shell.range()).then(({ summaries, pending }) => {
    if (!current()) return;
    if (!summaries.length) return root.replaceChildren(h("p", { class: "blank" }, "No sessions in this period."));
    root.replaceChildren(...(pending ? [h("p", { class: "dim" }, `${pending} recent sessions are still being processed and are not counted yet.`)] : []), ...render(report(summaries, site)));
  }).catch(shell.fail);
  return job.cancel;
};
