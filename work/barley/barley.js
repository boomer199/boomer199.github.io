// Barley case study: density of kernel weight against steep time, with the lab's staircase,
// and a comparison of models on known and unseen crop years.

const ns = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

(async () => {
  const data = await (await fetch("data.json")).json();
  const box = document.getElementById("stairs-chart");
  const small = box.clientWidth < 560;
  const W = small ? 460 : 760, H = small ? 400 : 440;
  const m = small ? { l: 46, r: 44, t: 12, b: 50 } : { l: 52, r: 46, t: 14, b: 46 };
  const K0 = 24, K1 = 53, T0 = 18, T1 = 49;
  const X = (k) => m.l + ((k - K0) / (K1 - K0)) * (W - m.l - m.r);
  const Y = (t) => H - m.b - ((t - T0) / (T1 - T0)) * (H - m.t - m.b);

  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Heat map of kernel weight against steep time. Samples pile up on three horizontal treads at 24, 32 and 40 hours." });
  if (small) svg.classList.add("small");
  box.appendChild(svg);

  // Grid
  const axis = el("g", { class: "axis" }, svg);
  for (let k = 25; k <= K1; k += 5) {
    el("line", { x1: X(k), x2: X(k), y1: m.t, y2: H - m.b }, axis);
    el("text", { x: X(k), y: H - m.b + 18, "text-anchor": "middle" }, axis).textContent = k;
  }
  for (let t = 20; t <= 48; t += 4) {
    el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, axis);
    el("text", { x: m.l - 8, y: Y(t) + 4, "text-anchor": "end" }, axis).textContent = t;
  }
  el("text", { x: (W + m.l) / 2, y: H - 8, "text-anchor": "middle" }, axis).textContent = "Kernel weight (mg)";
  el("text", { transform: `translate(${small ? 12 : 14} ${(H - m.b) / 2}) rotate(-90)`, "text-anchor": "middle" }, axis).textContent = "Steep time (hours)";

  // Density cells: 0.5 mg by 1 hour, shaded on a log scale.
  const max = Math.max(...data.cells.map((c) => c[2]));
  const cw = X(K0 + 0.5) - X(K0);
  const ch = Y(T0) - Y(T0 + 1);
  const cells = el("g", { class: "cells" }, svg);
  for (const [k, t, n] of data.cells) {
    if (k < K0 || k > K1 || t < T0 || t > T1) continue;
    const a = 0.12 + 0.88 * (Math.log(n + 1) / Math.log(max + 1));
    el("rect", { x: X(k - 0.25).toFixed(1), y: Y(t + 0.5).toFixed(1), width: (cw + 0.4).toFixed(1), height: (ch + 0.4).toFixed(1), "fill-opacity": a.toFixed(2) }, cells);
  }

  // The staircase from the median steep time in each 1 mg bin, and the straight-line fit.
  const stairs = data.stairs; // [mg bin, median hours]
  const stairAt = (k) => {
    let best = stairs[0];
    for (const s of stairs) if (Math.abs(s[0] - k) < Math.abs(best[0] - k)) best = s;
    return best[1];
  };
  let d = "";
  stairs.forEach(([k, t], i) => {
    const x0 = X(k - 0.5), x1 = X(k + 0.5), y = Y(t);
    d += i === 0 ? `M${x0},${y}` : `L${x0},${y}`;
    d += ` L${x1},${y} `;
  });
  const stairPath = el("path", { d, class: "fit stairs" }, svg);
  const line = (k) => 0.975 * k - 4.95;
  const linePath = el("path", { d: `M${X(K0)},${Y(line(K0))} L${X(K1)},${Y(line(K1))}`, class: "fit line" }, svg);

  // Treads
  for (const t of [24, 32, 40]) {
    el("text", { x: W - m.r + 8, y: Y(t) + 4, class: "tread" }, svg).textContent = `${t} h`;
  }

  // Cursor
  const cursor = el("g", { class: "cursor" }, svg);
  const cLine = el("line", { y1: m.t, y2: H - m.b }, cursor);
  const cDot = el("circle", { r: 6 }, cursor);

  const byColumn = new Map();
  for (const [k, t, n] of data.cells) {
    const key = Math.round(k);
    const col = byColumn.get(key) || { total: 0, hours: new Map() };
    col.total += n;
    col.hours.set(t, (col.hours.get(t) || 0) + n);
    byColumn.set(key, col);
  }

  const kwEl = document.getElementById("kw");
  const psEl = document.getElementById("pred-stairs");
  const plEl = document.getElementById("pred-line");
  const noteEl = document.getElementById("col-note");
  let kw = 38;
  let fit = "stairs";

  function setK(k) {
    kw = Math.max(K0 + 1, Math.min(K1 - 1, Math.round(k * 2) / 2));
    const s = stairAt(kw);
    cLine.setAttribute("x1", X(kw));
    cLine.setAttribute("x2", X(kw));
    cDot.setAttribute("cx", X(kw));
    cDot.setAttribute("cy", Y(fit === "line" ? line(kw) : s));
    kwEl.textContent = kw.toFixed(1);
    psEl.textContent = Number.isInteger(s) ? s : s.toFixed(1);
    plEl.textContent = line(kw).toFixed(1);
    const col = byColumn.get(Math.round(kw));
    if (col && col.total >= 20) {
      const share = (col.hours.get(Math.round(s)) || 0) / col.total;
      noteEl.textContent = `${Math.round(share * 100)}% of the ${col.total.toLocaleString("en-US")} samples near this weight were steeped exactly ${Math.round(s)} hours.`;
    } else noteEl.textContent = "Few samples are this light or this heavy.";
  }

  const toK = (e) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    return K0 + ((x - m.l) / (W - m.l - m.r)) * (K1 - K0);
  };
  svg.addEventListener("pointermove", (e) => setK(toK(e)));
  svg.addEventListener("pointerdown", (e) => setK(toK(e)));
  box.tabIndex = 0;
  box.setAttribute("aria-label", "Kernel weight cursor. Use the left and right arrow keys to move it.");
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { setK(kw + 0.5); e.preventDefault(); }
    if (e.key === "ArrowLeft") { setK(kw - 0.5); e.preventDefault(); }
  });

  const demo = document.getElementById("stairs-demo");
  demo.querySelectorAll("[data-fit]").forEach((b) =>
    b.addEventListener("click", () => {
      demo.querySelectorAll("[data-fit]").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      stairPath.classList.toggle("off", b.dataset.fit !== "stairs");
      linePath.classList.toggle("off", b.dataset.fit !== "line");
      cursor.classList.toggle("off", b.dataset.fit === "none");
      fit = b.dataset.fit;
      setK(kw);
    })
  );
  linePath.classList.add("off");
  setK(kw);
})();

/* Known year vs new year, from the project's notebooks. */
(() => {
  const models = [
    ["The staircase, kernel weight only", 1.158, 1.251],
    ["Staircase corrected by XGBoost", 0.816, 1.465],
    ["XGBoost with site and variety, rounded", 0.781, 1.65],
    ["XGBoost with site and variety", 0.838, 1.689],
    ["Random forest, grain measurements", 1.133, 1.778],
  ];
  const box = document.getElementById("dumbbell");
  const W = 760, rowH = 46, m = { l: 290, r: 30, t: 30, b: 40 };
  const H = m.t + m.b + rowH * models.length;
  const V0 = 0.6, V1 = 1.9;
  const X = (v) => m.l + ((v - V0) / (V1 - V0)) * (W - m.l - m.r);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Average error for five models on seen years and on a new crop year. The staircase changes least and is best on a new year." });
  const axis = el("g", { class: "axis" }, svg);
  for (let v = 0.6; v <= 1.9001; v += 0.2) {
    el("line", { x1: X(v), x2: X(v), y1: m.t - 10, y2: H - m.b }, axis);
    el("text", { x: X(v), y: H - m.b + 18, "text-anchor": "middle" }, axis).textContent = v.toFixed(1);
  }
  el("text", { x: X(1.25), y: H - 6, "text-anchor": "middle" }, axis).textContent = "Average error (hours)";
  el("text", { x: X(0.78), y: 16, "text-anchor": "middle", class: "legend" }, svg).textContent = "Years it has seen";
  el("text", { x: X(1.72), y: 16, "text-anchor": "middle", class: "legend" }, svg).textContent = "A new crop year";
  models.forEach(([name, seen, unseen], i) => {
    const y = m.t + rowH * i + rowH / 2;
    const g = el("g", { class: i === 0 ? "row best" : "row" }, svg);
    el("text", { x: m.l - 16, y: y + 5, "text-anchor": "end", class: "name" }, g).textContent = name;
    el("line", { x1: X(seen), x2: X(unseen), y1: y, y2: y, class: "bar" }, g);
    el("circle", { cx: X(seen), cy: y, r: 7, class: "seen" }, g);
    el("circle", { cx: X(unseen), cy: y, r: 7, class: "unseen" }, g);
    el("text", { x: X(seen) - 13, y: y + 5, "text-anchor": "end", class: "val" }, g).textContent = seen.toFixed(2);
    el("text", { x: X(unseen) + 13, y: y + 5, class: "val" }, g).textContent = unseen.toFixed(2);
  });
  box.appendChild(svg);
})();
