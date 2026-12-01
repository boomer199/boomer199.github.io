// Hero: a chain of spinning circles (a Fourier series) redraws a closed shape.
// Visitors can draw their own shape and watch the circles learn it.

const N = 512;                    // points the shape is resampled to, and the most circles available
const PERIOD = 11000;             // ms for the pen to go once around
const CLIMB = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 19, 24, 30, 38, 50];
const DEFAULT_CIRCLES = 50;

const stage = document.getElementById("stage");
const readout = document.getElementById("readout");
const slider = document.getElementById("circles");
const sliderOut = document.getElementById("circles-out");
const rebuildBtn = document.getElementById("rebuild");
const resetBtn = document.getElementById("back-to-pi");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (reduceMotion) rebuildBtn.hidden = true;

const css = getComputedStyle(document.documentElement);
const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
const INK = color("--ink", "#17232b");
const COBALT = color("--cobalt", "#2340c8");
const BARLEY = color("--barley", "#c99a1e");
const RULE = color("--rule", "#c9d3d8");

const canvas = document.createElement("canvas");
canvas.setAttribute("aria-hidden", "true");
stage.appendChild(canvas);
const ctx = canvas.getContext("2d");

let W = 0, H = 0, dpr = 1;
let frame = { cx: 0, cy: 0, size: 1 };   // where the unit shape is drawn on screen

// State
let target = [];        // the resampled shape, N complex points in unit space [re, im]
let coeffs = [];        // [{ k, re, im, r }] sorted by size, k = 0 first
let count = DEFAULT_CIRCLES;
let curve = [];         // the approximation with `count` circles, sampled at N points
let error = 0;
let climbIndex = -1;    // >= 0 while the intro is adding circles
let climbAt = 0;
let isPi = true;
let drawing = null;     // screen points while the visitor draws
let start = performance.now();

// ---------- Math ----------

// Resample a closed polyline to n points spaced evenly by arc length.
function resample(points, n) {
  const pts = points.concat([points[0]]);
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = lens[lens.length - 1];
  const out = [];
  let j = 1;
  for (let i = 0; i < n; i++) {
    const d = (i / n) * total;
    while (lens[j] < d) j++;
    const t = (d - lens[j - 1]) / (lens[j] - lens[j - 1] || 1);
    out.push([pts[j - 1][0] + t * (pts[j][0] - pts[j - 1][0]), pts[j - 1][1] + t * (pts[j][1] - pts[j - 1][1])]);
  }
  return out;
}

// Discrete Fourier transform of the shape, as one coefficient per frequency.
function transform(z) {
  const n = z.length;
  const out = [];
  for (let k = -n / 2; k < n / 2; k++) {
    let re = 0, im = 0;
    for (let j = 0; j < n; j++) {
      const a = (-2 * Math.PI * k * j) / n;
      const c = Math.cos(a), s = Math.sin(a);
      re += z[j][0] * c - z[j][1] * s;
      im += z[j][0] * s + z[j][1] * c;
    }
    re /= n; im /= n;
    out.push({ k, re, im, r: Math.hypot(re, im) });
  }
  const zero = out.find((c) => c.k === 0);
  return [zero, ...out.filter((c) => c.k !== 0).sort((a, b) => b.r - a.r)];
}

// Where the pen is at time t in [0, 1) using the first m coefficients.
function penAt(t, m) {
  let x = 0, y = 0;
  for (let i = 0; i < m; i++) {
    const c = coeffs[i];
    const a = 2 * Math.PI * c.k * t;
    const cos = Math.cos(a), sin = Math.sin(a);
    x += c.re * cos - c.im * sin;
    y += c.re * sin + c.im * cos;
  }
  return [x, y];
}

function rebuildCurve() {
  curve = [];
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const p = penAt(i / N, count);
    curve.push(p);
    sum += Math.hypot(p[0] - target[i][0], p[1] - target[i][1]);
  }
  error = sum / N / 2;   // the unit shape spans about 2 units, so this is a fraction of its width
}

// Normalise a shape so it is centred and spans [-1, 1] on its longer side.
function normalise(points) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = 2 / Math.max(x1 - x0, y1 - y0, 1e-6);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return points.map(([x, y]) => [(x - mx) * s, (y - my) * s]);
}

function setShape(points, { climb = true } = {}) {
  target = resample(normalise(points), N);
  coeffs = transform(target);
  start = performance.now();
  if (climb && !reduceMotion) {
    climbIndex = 0;
    climbAt = start;
    count = CLIMB[0];
  } else {
    climbIndex = -1;
    count = Number(slider.value);
  }
  rebuildCurve();
  updateText();
}

// ---------- The π outline, traced from a serif italic π ----------

function glyphOutline(ch) {
  const S = 360;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `italic 400 ${S * 0.9}px Georgia, "Times New Roman", serif`;
  g.fillText(ch, S / 2, S / 2);
  const data = g.getImageData(0, 0, S, S).data;
  const on = (x, y) => x >= 0 && y >= 0 && x < S && y < S && data[(y * S + x) * 4 + 3] > 127;

  // Marching squares on the pixel grid, then chain the edge pieces into loops.
  const next = new Map();
  const key = (x, y) => `${x},${y}`;
  const link = (a, b) => {
    const ka = key(...a), kb = key(...b);
    if (!next.has(ka)) next.set(ka, []);
    if (!next.has(kb)) next.set(kb, []);
    next.get(ka).push(b);
    next.get(kb).push(a);
  };
  for (let y = -1; y < S; y++) {
    for (let x = -1; x < S; x++) {
      const tl = on(x, y), tr = on(x + 1, y), br = on(x + 1, y + 1), bl = on(x, y + 1);
      const T = [x + 0.5, y], R = [x + 1, y + 0.5], B = [x + 0.5, y + 1], L = [x, y + 0.5];
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      switch (code) {
        case 1: case 14: link(L, B); break;
        case 2: case 13: link(B, R); break;
        case 3: case 12: link(L, R); break;
        case 4: case 11: link(T, R); break;
        case 6: case 9: link(T, B); break;
        case 7: case 8: link(L, T); break;
        case 5: link(L, T); link(B, R); break;
        case 10: link(T, R); link(L, B); break;
      }
    }
  }
  const seen = new Set();
  let best = [];
  for (const [k0] of next) {
    if (seen.has(k0)) continue;
    const loop = [];
    let prev = null;
    let cur = k0.split(",").map(Number);
    while (true) {
      const k = key(...cur);
      if (seen.has(k)) break;
      seen.add(k);
      loop.push(cur);
      const options = next.get(k).filter((p) => key(...p) !== (prev && key(...prev)));
      const step = options.find((p) => !seen.has(key(...p)));
      if (!step) break;
      prev = cur;
      cur = step;
    }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

// A drawn π as a fallback if the font can't be read for some reason.
const PI_FALLBACK = [[10,34],[34,22],[88,22],[88,32],[68,32],[67,60],[72,75],[84,76],[84,84],[64,86],[58,72],[58,32],[40,32],[34,66],[22,86],[12,84],[26,60],[30,32],[12,38]];

async function loadPi() {
  let outline = [];
  try {
    outline = glyphOutline("π");
  } catch { /* fall through */ }
  isPi = true;
  resetBtn.hidden = true;
  setShape(outline.length > 200 ? outline : PI_FALLBACK);
}

// ---------- Text ----------

function updateText() {
  const pct = error * 100;
  const err = pct < 0.1 ? "less than 0.1%" : `${pct < 1 ? pct.toFixed(1) : Math.round(pct)}%`;
  const what = isPi ? "a π" : "your drawing";
  readout.innerHTML =
    `<span class="eq"><b>${count}</b> spinning ${count === 1 ? "circle" : "circles"}</span>` +
    `<span class="eq-note">Each circle turns at its own fixed speed, and their arms added end to end trace ${what}. ` +
    `On average the pen is ${err} of the shape's width away from the dotted outline.</span>`;
  slider.value = count;
  sliderOut.textContent = count;
}

// ---------- Drawing ----------

function resize() {
  const r = stage.getBoundingClientRect();
  W = r.width; H = r.height;
  dpr = Math.min(devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const wide = W > 900;
  if (wide) frame = { cx: W * 0.68, cy: H * 0.48, size: Math.min(W * 0.2, H * 0.33) };
  else frame = { cx: W / 2, cy: H / 2, size: Math.min(W, H) * 0.36 };
  if (reduceMotion) render(performance.now());
}

const toScreen = ([x, y]) => [frame.cx + x * frame.size, frame.cy + y * frame.size];

function path(points, from = 0, to = points.length, close = false) {
  ctx.beginPath();
  for (let i = from; i < to; i++) {
    const [x, y] = toScreen(points[i % points.length]);
    i === from ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  if (close) ctx.closePath();
}

function render(now) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.lineJoin = ctx.lineCap = "round";

  if (drawing) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    drawing.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    return;
  }
  if (!coeffs.length) return;

  // The intro adds circles one step at a time.
  if (climbIndex >= 0 && now - climbAt > (climbIndex < 6 ? 900 : 520)) {
    climbIndex++;
    climbAt = now;
    if (climbIndex >= CLIMB.length) { climbIndex = -1; count = DEFAULT_CIRCLES; }
    else count = CLIMB[climbIndex];
    rebuildCurve();
    updateText();
  }

  const t = reduceMotion ? 0.12 : ((now - start) % PERIOD) / PERIOD;

  // The real outline, faint.
  ctx.setLineDash([2, 5]);
  ctx.strokeStyle = "rgba(23,35,43,0.32)";
  ctx.lineWidth = 1.25;
  path(target, 0, N, true);
  ctx.stroke();
  ctx.setLineDash([]);

  // The circles' approximation.
  ctx.strokeStyle = COBALT;
  ctx.lineWidth = 2.25;
  path(curve, 0, N, true);
  ctx.stroke();

  // A bright stretch behind the pen.
  const head = Math.floor(t * N);
  const tail = Math.round(N * 0.07);
  ctx.strokeStyle = BARLEY;
  ctx.lineWidth = 4;
  path(curve, head - tail + N, head + N + 1);
  ctx.stroke();

  // The chain of circles and arms.
  let x = coeffs[0].re, y = coeffs[0].im;
  ctx.lineWidth = 1;
  for (let i = 1; i < count; i++) {
    const c = coeffs[i];
    const a = 2 * Math.PI * c.k * t;
    const nx = x + c.re * Math.cos(a) - c.im * Math.sin(a);
    const ny = y + c.re * Math.sin(a) + c.im * Math.cos(a);
    const rPx = c.r * frame.size;
    if (rPx > 0.75) {
      const [sx, sy] = toScreen([x, y]);
      ctx.strokeStyle = i < 6 ? "rgba(23,35,43,0.28)" : "rgba(23,35,43,0.14)";
      ctx.beginPath();
      ctx.arc(sx, sy, rPx, 0, Math.PI * 2);
      ctx.stroke();
      const [ex, ey] = toScreen([nx, ny]);
      ctx.strokeStyle = "rgba(23,35,43,0.75)";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    x = nx; y = ny;
  }
  const [px, py] = toScreen([x, y]);
  ctx.fillStyle = BARLEY;
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const [ox, oy] = toScreen([coeffs[0].re, coeffs[0].im]);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(ox, oy, 3, 0, Math.PI * 2);
  ctx.fill();
}

// ---------- Input ----------

canvas.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
  const r = canvas.getBoundingClientRect();
  drawing = [[e.clientX - r.left, e.clientY - r.top]];
  if (reduceMotion) render(performance.now());
});
canvas.addEventListener("pointermove", (e) => {
  if (!drawing) return;
  const r = canvas.getBoundingClientRect();
  const p = [e.clientX - r.left, e.clientY - r.top];
  const last = drawing[drawing.length - 1];
  if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 2) drawing.push(p);
  if (reduceMotion) render(performance.now());
});
const finish = () => {
  if (!drawing) return;
  const pts = drawing;
  drawing = null;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (pts.length >= 12 && len > 120) {
    isPi = false;
    resetBtn.hidden = false;
    setShape(pts);
  }
  if (reduceMotion) render(performance.now());
};
canvas.addEventListener("pointerup", finish);
canvas.addEventListener("pointercancel", finish);

slider.addEventListener("input", () => {
  climbIndex = -1;
  count = Number(slider.value);
  rebuildCurve();
  updateText();
  if (reduceMotion) render(performance.now());
});
rebuildBtn.addEventListener("click", () => {
  if (reduceMotion) return;
  climbIndex = 0;
  climbAt = performance.now();
  count = CLIMB[0];
  rebuildCurve();
  updateText();
});
resetBtn.addEventListener("click", loadPi);

// ---------- Loop ----------

let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(stage);
function loop(now) {
  if (visible) render(now);
  requestAnimationFrame(loop);
}

new ResizeObserver(resize).observe(stage);
resize();
loadPi().then(() => {
  if (reduceMotion) render(performance.now());
  else requestAnimationFrame(loop);
});
