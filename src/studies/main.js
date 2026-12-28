// The three motion studies beside the section headings.
import { renderStudy } from "./halftone.js";
import { tiger } from "./tiger.js";
import { wave } from "./wave.js";
import { sakura } from "./sakura.js";
import { study } from "./player.js";

// still is the moment shown with reduced motion.
const drawings = {
  tiger: { draw: tiger, still: 6.5 },
  wave: { draw: wave, still: 5.72 },
  sakura: { draw: sakura, still: 1.68 },
};
for (const box of document.querySelectorAll("[data-study]")) {
  const { draw, still } = drawings[box.dataset.study];
  try {
    study(box, (canvas, seconds) => renderStudy(canvas, draw, seconds), still);
  } catch {} // The page reads the same without its drawings.
}
