import { site } from "../site.config.ts";
import type { ViewMount } from "./data.ts";
import { heatmaps } from "./heat.ts";
import { live } from "./live.ts";
import { overview } from "./overview.ts";
import { paths } from "./paths.ts";
import { replay } from "./replay.ts";
import { h, select } from "./ui.ts";

const VIEWS: ReadonlyArray<readonly [string, string, ViewMount]> = [
  ["analytics", "Analytics", overview], ["live", "Live", live], ["replay", "Replay", replay], ["paths", "Paths", paths], ["heatmaps", "Heatmaps", heatmaps],
];
const DAY = 86_400_000;
let days = 7, cleanup: (() => void) | undefined, current = VIEWS[0]!;
const alert = h("p", { class: "alert", role: "alert", hidden: true });
const panel = h("main", { id: "panel", role: "tabpanel", tabIndex: -1 });
const tabs = VIEWS.map((v) =>
  h("button", { type: "button", role: "tab", id: "tab-" + v[0], "aria-controls": "panel", onclick: () => (location.hash = v[0]) }, v[1]));
const range = select("Period", [["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]] as const, "7", (v) => {
  days = Number(v);
  open(current);
});

function open(view: (typeof VIEWS)[number]) {
  cleanup?.();
  current = view;
  alert.hidden = true;
  tabs.forEach((t, i) => {
    const on = VIEWS[i] === view;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
  });
  panel.setAttribute("aria-labelledby", "tab-" + view[0]);
  range.hidden = view[0] === "live";
  panel.className = view[0];
  const root = h("div");
  panel.replaceChildren(root);
  cleanup = view[2](root, {
    range: () => ({ from: Date.now() - days * DAY, to: Date.now() + 60_000 }),
    fail: (e) => {
      console.error(e);
      alert.textContent = e instanceof Error ? e.message : "Something went wrong.";
      alert.hidden = false;
    },
  });
}
const route = () => open(VIEWS.find((v) => "#" + v[0] === location.hash) ?? VIEWS[0]!);
const bar = h("div", { class: "tabs", role: "tablist", "aria-label": "Views", onkeydown: (e: Event) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[(e as KeyboardEvent).key];
  if (!step) return;
  const i = (VIEWS.indexOf(current) + step + VIEWS.length) % VIEWS.length;
  location.hash = VIEWS[i]![0];
  tabs[i]!.focus();
} }, ...tabs);
document.body.append(h("header", {}, h("h1", {}, h("a", { href: "/" }, site.name), " analytics"), bar, range), alert, panel);
addEventListener("hashchange", route);
route();
