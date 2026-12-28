// One drawing in its box. Its clock runs only while it can be seen, so the tiger
// waits for the reader before it climbs.
const FRAME = 1000 / 30;

// Whole CSS pixels per drawn pixel keep the dither pattern even. Small boxes use
// single pixels to preserve detail.
export function fit(width) {
  const pixel = width < 200 ? 1 : width < 280 ? 2 : 3;
  const w = Math.max(6, 6 * Math.floor(width / (6 * pixel)));
  return { pixel, w, h: (w * 5) / 6 };
}

export function study(box, paint, still) {
  const canvas = box.querySelector("canvas");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let request = 0,
    last = null,
    seconds = 0,
    near = false,
    watching = false;

  const draw = () => paint(canvas, reduce.matches ? still : seconds);
  function next(now) {
    request = 0;
    if (last === null) last = now;
    else if (now - last >= FRAME - 2) {
      seconds += Math.min(0.09, (now - last) / 1000);
      last = now;
      draw();
    }
    request = requestAnimationFrame(next);
  }
  function update() {
    const run = watching && !document.hidden && !reduce.matches;
    if (run && !request) {
      last = null;
      request = requestAnimationFrame(next);
    }
    if (!run && request) {
      cancelAnimationFrame(request);
      request = 0;
    }
  }
  function measure() {
    const { pixel, w, h } = fit(box.clientWidth);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.width = w * pixel + "px";
    canvas.style.height = h * pixel + "px";
    if (near) draw();
  }
  new ResizeObserver(measure).observe(box);
  new IntersectionObserver(
    (entries) => {
      const { isIntersecting, intersectionRatio } = entries.at(-1);
      // Show the first frame as soon as an edge appears, then start moving.
      if (isIntersecting && !near) {
        near = true;
        draw();
      }
      near = isIntersecting;
      watching = isIntersecting && intersectionRatio >= (watching ? 0.05 : 0.4);
      update();
    },
    { threshold: [0, 0.05, 0.4] },
  ).observe(box);
  document.addEventListener("visibilitychange", update);
  reduce.addEventListener("change", () => {
    if (near) draw();
    update();
  });
}
