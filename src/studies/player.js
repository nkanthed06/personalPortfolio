// One drawing in its box. Its clock runs only while it can be seen, so the tiger
// waits for the reader before it climbs.
const FRAME = 1000 / 30;

// Each drawn pixel covers whole device pixels, so the drawing stays sharp at any
// display scaling. coarse enlarges the pixels on slower computers.
export function fit(width, dpr = 1, coarse = 0) {
  const pixel = Math.max(1, Math.floor(dpr * (width < 360 ? 1.5 : 2))) + coarse;
  const w = Math.max(6, 6 * Math.floor((width * dpr + 0.01) / (6 * pixel)));
  return { w, h: (w * 5) / 6, size: pixel / dpr };
}

export function study(box, paint, still) {
  const canvas = box.querySelector("canvas");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let request = 0,
    last = null,
    seconds = 0,
    near = false,
    watching = false,
    coarse = 0,
    costs = [];

  const draw = () => paint(canvas, reduce.matches ? still : seconds);
  function pace(ms) {
    if (costs.push(ms) < 30) return;
    const typical = costs.sort((a, b) => a - b)[15];
    costs = [];
    if (typical > 22 && coarse < 2) {
      coarse++;
      measure();
    }
  }
  function next(now) {
    request = 0;
    if (last === null) last = now;
    else if (now - last >= FRAME - 2) {
      seconds += Math.min(0.09, (now - last) / 1000);
      last = now;
      const began = performance.now();
      draw();
      pace(performance.now() - began);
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
    const { w, h, size } = fit(box.clientWidth, devicePixelRatio || 1, coarse);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.width = w * size + "px";
    canvas.style.height = h * size + "px";
    if (near) draw();
  }
  new ResizeObserver(measure).observe(box);
  addEventListener("resize", measure); // Zooming changes the pixel ratio.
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
