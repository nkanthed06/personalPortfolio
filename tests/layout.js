import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { bindAnchors } from "../src/live/grid.js";
export function layout() {
  const html = readFileSync("index.html", "utf8");
  const dom = new JSDOM(html, { runScripts: "outside-only", url: "https://nkanthed.com/" });
  const doc = dom.window.document,
    scripts = [...doc.querySelectorAll("script:not([src])")];
  dom.window.eval(scripts[0].textContent + "\n" + scripts[2].textContent.split("const navigation=")[0]);
  const map = bindAnchors(doc);
  function place(id, left, top, width, height) {
    const el = map.get(id);
    el.getBoundingClientRect = () => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
    });
  }
  return { doc, map, place, dom };
}
