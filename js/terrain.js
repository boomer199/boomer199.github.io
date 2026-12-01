// Hero: the San Juan Mountains around Telluride as stacked ridgelines, from USGS elevation data
// (data/telluride.json). Each line runs north to south. The hero is pinned while you scroll, and scrolling
// flies the camera west from above the town, down the valley and out to Wilson Peak.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

const hero = document.querySelector(".hero");
const stage = document.getElementById("stage");
const heroText = document.querySelector(".hero-text");
const caption = document.getElementById("hero-caption");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const PAPER = new THREE.Color("#e8edef");
const INK = new THREE.Color("#17232b");
const COBALT = new THREE.Color("#2340c8");
const EXAGGERATION = 1.35;   // vertical stretch, so the relief reads at this distance

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
} catch {
  hero.classList.add("hero--flat");
  throw new Error("WebGL is not available");
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
stage.appendChild(renderer.domElement);
renderer.domElement.setAttribute("aria-hidden", "true");

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PAPER, 3, 24);   // distant ridges fade into the paper
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);

const res = await fetch(new URL("../data/telluride.json", import.meta.url));
const dem = await res.json();
const raw = Uint8Array.from(atob(dem.data), (c) => c.charCodeAt(0));
const { cols, rows } = dem;
const width = dem.widthM / 1000;      // 1 unit is 1 km
const depth = dem.depthM / 1000;
const span = ((dem.maxM - dem.minM) / 1000) * EXAGGERATION;
const X = (c) => (c / (cols - 1) - 0.5) * width;
const Z = (r) => -(r / (rows - 1)) * depth;                 // row 0 is the east edge, nearest the camera
const Y = (r, c) => (raw[r * cols + c] / 255) * span;

// Paper-coloured surface that hides the lines behind each ridge.
const surfaceGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(rows * cols * 3);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 3;
      pos[i] = X(c); pos[i + 1] = Y(r, c); pos[i + 2] = Z(r);
    }
  const idx = [];
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  surfaceGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  surfaceGeo.setIndex(idx);
}
const surfaceMat = new THREE.MeshBasicMaterial({
  color: PAPER, fog: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
});
const terrain = new THREE.Group();
terrain.add(new THREE.Mesh(surfaceGeo, surfaceMat));

// One ridgeline per row, running north to south. Lines fade into the paper with distance, and the
// highest ground is picked out in cobalt.
const segPos = [];
const segCol = [];
const tmp = new THREE.Color();
const shade = (r, c) => {
  const h = raw[r * cols + c] / 255;
  return tmp.copy(INK).lerp(COBALT, THREE.MathUtils.smoothstep(h, 0.72, 0.97));
};
for (let r = 0; r < rows; r += 1) {
  for (let c = 0; c < cols - 1; c++) {
    segPos.push(X(c), Y(r, c), Z(r), X(c + 1), Y(r, c + 1), Z(r));
    const a = shade(r, c);
    segCol.push(a.r, a.g, a.b);
    const b = shade(r, c + 1);
    segCol.push(b.r, b.g, b.b);
  }
}
const lineGeo = new LineSegmentsGeometry();
lineGeo.setPositions(segPos);
lineGeo.setColors(segCol);
const lineMat = new LineMaterial({ vertexColors: true, linewidth: 1.2, worldUnits: false, fog: true });
terrain.add(new LineSegments2(lineGeo, lineMat));
terrain.position.x = 0;
scene.add(terrain);

// Labels pinned to real places, positioned in HTML so the text stays sharp.
const pin = hero.querySelector(".hero-pin");
const labels = dem.labels.map((l) => {
  const c = Math.round(l.u * (cols - 1)), r = Math.round(l.v * (rows - 1));
  const el = document.createElement("p");
  el.className = "place";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<b>${l.name}</b> ${l.note}`;
  pin.appendChild(el);
  return { el, r, c, world: new THREE.Vector3() };
});
const v = new THREE.Vector3();
function placeLabels(w, h) {
  for (const l of labels) {
    l.world.set(X(l.c) + terrain.position.x, Y(l.r, l.c) * rise, Z(l.r));
    v.copy(l.world).project(camera);
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    const behind = v.z > 1;
    // fade out where the stage mask fades the lines, and near the edges
    const narrow = w <= 720;   // phones fade the top of the stage instead of the left side
    const side = narrow ? THREE.MathUtils.smoothstep(y / h, 0.5, 0.6) : THREE.MathUtils.smoothstep(x / w, 0.42, 0.55);
    const fade = Math.min(side, THREE.MathUtils.smoothstep(1 - x / w, 0.02, 0.1), THREE.MathUtils.smoothstep(y / h, 0.12, 0.2), THREE.MathUtils.smoothstep(1 - y / h, 0.08, 0.16));
    l.el.style.opacity = behind ? "0" : String(fade * Math.min(1, rise * 1.4 - 0.4));
    l.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }
}

// ---------- Camera path ----------
// Scroll progress 0 looks west down the valley at Telluride; 1 arrives at Wilson Peak.
// Wide screens keep both places right of the text column; tall phone screens aim straight at them.
const paths = {
  wide: {
    from: { pos: new THREE.Vector3(1.6, 3.6, 1.5), look: new THREE.Vector3(2.6, 0.75, -8) },
    to: { pos: new THREE.Vector3(0.6, 4.6, -8.5), look: new THREE.Vector3(-7.8, 1.2, -21) },
  },
  narrow: {
    from: { pos: new THREE.Vector3(3.4, 4.4, 1.5), look: new THREE.Vector3(3.9, 1.9, -6.5) },
    to: { pos: new THREE.Vector3(-1.6, 5.2, -8.5), look: new THREE.Vector3(-4.9, 3.5, -21) },
  },
};
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
let progress = 0;
let shown = 0;          // progress after easing
let rise = reduceMotion ? 1 : 0;
const t0 = performance.now();

const ease = (t) => t * t * (3 - 2 * t);

function scrollProgress() {
  const r = hero.getBoundingClientRect();
  const room = hero.offsetHeight - innerHeight;
  return room > 0 ? THREE.MathUtils.clamp(-r.top / room, 0, 1) : 0;
}

function place() {
  const p = ease(shown);
  const path = stage.clientWidth <= 720 ? paths.narrow : paths.wide;
  camPos.lerpVectors(path.from.pos, path.to.pos, p);
  camLook.lerpVectors(path.from.look, path.to.look, p);
  camPos.x += pointer.x * 0.6;
  camPos.y += pointer.y * 0.25;
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  terrain.scale.y = rise;

  // Text: the name lifts away and the caption comes in over the second half.
  if (reduceMotion) return;   // the hero isn't pinned then, and CSS shows the caption
  const out = THREE.MathUtils.clamp(shown / 0.45, 0, 1);
  heroText.style.transform = `translate3d(0, ${-out * 18}vh, 0)`;
  heroText.style.opacity = String(1 - out);
  const capIn = THREE.MathUtils.clamp((shown - 0.4) / 0.25, 0, 1);
  caption.style.opacity = String(capIn);
  caption.style.transform = `translate3d(0, ${(1 - capIn) * 2}rem, 0)`;
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 44 : 30;
  camera.updateProjectionMatrix();
  // Line widths are in CSS pixels: LineMaterial takes its resolution from the viewport each render.
}

addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  pointer.tx = (e.clientX / innerWidth - 0.5) * 2;
  pointer.ty = (e.clientY / innerHeight - 0.5) * 2;
});

let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(stage);

function frame(now) {
  requestAnimationFrame(frame);
  if (!visible) return;
  if (!reduceMotion) {
    rise = Math.min(1, (now - t0) / 1900);
    rise = 1 - (1 - rise) ** 3;
    pointer.x += (pointer.tx - pointer.x) * 0.04;
    pointer.y += (pointer.ty - pointer.y) * 0.04;
  }
  progress = scrollProgress();
  shown += (progress - shown) * (reduceMotion ? 1 : 0.12);
  place();
  renderer.render(scene, camera);
  placeLabels(stage.clientWidth, stage.clientHeight);
}

new ResizeObserver(resize).observe(stage);
resize();
requestAnimationFrame(frame);
