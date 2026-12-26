'use strict';
/* StoreSense — the prototype in three dimensions.
   The overlay viewer. Every mesh comes from data/parts.js through js/parts-geometry.js, the same
   spec the .glb, .obj and still image are generated from. Labels are flat HTML laid over the
   canvas: two stacked columns beside the model on a wide screen, a grid under it on a narrow one,
   so no label can sit on top of another at any width. */
(() => {
const SPEC = window.STORESENSE_PARTS;
const G = window.PartsGeometry;
const THREE = window.THREE;

const el = {
  root: document.querySelector('.mv'),
  panel: document.querySelector('.mv-panel'),
  stage: document.querySelector('[data-mv-stage]'),
  view: document.querySelector('.mv-view'),
  canvas: document.querySelector('[data-mv-canvas]'),
  labels: document.querySelector('[data-mv-labels]'),
  leaders: document.querySelector('[data-mv-leaders]'),
  fallback: document.querySelector('[data-mv-fallback]'),
  explodeBtn: document.querySelector('[data-mv-explode]'),
  count: document.querySelector('[data-mv-count]'),
  closeBtn: document.querySelector('.mv-close')
};
if (!SPEC || !G || !THREE || !el.root) return;

const RAD = Math.PI / 180;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let built = null;              /* renderer, scene, camera, parts */
let open = false, raf = 0, lastFocus = null;
let explodeTarget = 0, explodeValue = 0, tween = null;
let yaw = SPEC.camera.yaw * RAD, pitch = SPEC.camera.pitch * RAD, zoom = 1;
let d0 = 100, d1 = 100, narrow = false;
let fps = 0, frames = 0, fpsT0 = 0;
let failed = false;

const target = new THREE.Vector3().fromArray(SPEC.camera.target);
const colA = document.createElement('div');
const colB = document.createElement('div');
colA.className = 'mv-col mv-col-a';
colB.className = 'mv-col mv-col-b';

/* ---------- a context, or the still image ---------- */
function hasGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch (e) { return false; }
}

function fallback() {
  failed = true;
  el.stage.classList.add('mv-static');
  el.fallback.hidden = false;
  el.explodeBtn.hidden = true;
  if (el.labels) el.labels.hidden = true;
  if (el.leaders) el.leaders.hidden = true;
}

/* ---------- build the scene ---------- */
function build() {
  if (!hasGL()) { fallback(); return; }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    if (!renderer.getContext()) throw new Error('no context');
  } catch (e) { fallback(); return; }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 900);
  scene.add(new THREE.AmbientLight(0xffffff, 2.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(38, 62, 48); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 1.1); fill.position.set(-52, 26, -34); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, .8); rim.position.set(-8, -40, 30); scene.add(rim);

  const group = new THREE.Group();
  scene.add(group);

  const parts = SPEC.parts.map(part => {
    const geo = G.build(part);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(geo.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(geo.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(geo.indices, 1));
    const opacity = part.opacity == null ? 1 : part.opacity;
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(part.color),
      roughness: part.roughness == null ? .8 : part.roughness,
      metalness: part.metalness == null ? 0 : part.metalness,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 1,
      side: opacity < 1 ? THREE.DoubleSide : THREE.FrontSide
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = part.name;
    mesh.rotation.set((part.rot[0] || 0) * RAD, (part.rot[1] || 0) * RAD, (part.rot[2] || 0) * RAD);
    group.add(mesh);

    const dir = new THREE.Vector3().fromArray(part.explode || [0, 0, 0]);
    if (dir.lengthSq() > 0) dir.normalize();
    const home = new THREE.Vector3().fromArray(part.at);
    const centre = new THREE.Vector3().fromArray(geo.center).applyEuler(mesh.rotation);

    /* the eight corners of the part, used to frame the camera and to anchor the label */
    const corners = [];
    for (let i = 0; i < 8; i++) {
      corners.push(new THREE.Vector3(
        i & 1 ? geo.max[0] : geo.min[0],
        i & 2 ? geo.max[1] : geo.min[1],
        i & 4 ? geo.max[2] : geo.min[2]
      ).applyEuler(mesh.rotation));
    }
    return { part, mesh, geo, dir, home, centre, corners, dist: part.dist || 20 };
  });

  /* labels */
  el.labels.textContent = '';
  el.labels.append(colA, colB);
  parts.forEach(p => {
    const lab = document.createElement('span');
    lab.className = 'mv-lab';
    lab.dataset.part = p.part.id;
    lab.textContent = p.part.name;
    p.label = lab;
  });
  el.count.textContent = `${parts.length} parts`;

  /* leader lines */
  const NS = 'http://www.w3.org/2000/svg';
  el.leaders.textContent = '';
  parts.forEach(p => {
    const line = document.createElementNS(NS, 'path');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '2.2');
    el.leaders.append(line, dot);
    p.line = line; p.dot = dot;
  });

  built = { renderer, scene, camera, group, parts };
  applyExplode(0);
  layout();
}

/* ---------- explode ---------- */
function applyExplode(p) {
  explodeValue = p;
  if (!built) return;
  built.parts.forEach(o => {
    o.mesh.position.copy(o.home).addScaledVector(o.dir, o.dist * p);
  });
  el.explodeBtn.setAttribute('aria-pressed', String(explodeTarget > 0.5));
  el.explodeBtn.textContent = explodeTarget > 0.5 ? 'Reassemble the model' : 'Explode the model';
}

function setExplode(on) {
  if (!built || failed) return;
  explodeTarget = on ? 1 : 0;
  el.explodeBtn.setAttribute('aria-pressed', String(!!on));
  el.explodeBtn.textContent = on ? 'Reassemble the model' : 'Explode the model';
  if (reduce()) { tween = null; applyExplode(explodeTarget); dirty(); return; }
  tween = { from: explodeValue, to: explodeTarget, start: performance.now(), ms: 900 };
  if (!raf) loop();
}

/* ---------- camera ---------- */
const direction = () => new THREE.Vector3(
  Math.sin(yaw) * Math.cos(pitch),
  Math.sin(pitch),
  Math.cos(yaw) * Math.cos(pitch)
);

function project(v, camera, w, h) {
  const p = v.clone().project(camera);
  return { x: (p.x * .5 + .5) * w, y: (-p.y * .5 + .5) * h };
}

/* The closest camera that still holds every part, at explode progress p. */
function fitDistance(p, aspect) {
  const camera = new THREE.PerspectiveCamera(32, aspect, 1, 900);
  const dir = direction();
  const points = [];
  built.parts.forEach(o => {
    const base = o.home.clone().addScaledVector(o.dir, o.dist * p);
    o.corners.forEach(c => points.push(c.clone().add(base)));
  });
  const at = d => {
    camera.position.copy(target).addScaledVector(dir, d);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    let mx = 0, my = 0;
    points.forEach(pt => {
      const v = pt.clone().project(camera);
      mx = Math.max(mx, Math.abs(v.x));
      my = Math.max(my, Math.abs(v.y));
    });
    return Math.max(mx / 0.94, my / 0.9);
  };
  let lo = 5, hi = 800;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) > 1) lo = mid; else hi = mid;
  }
  return hi;
}

/* ---------- layout ---------- */
function layout() {
  if (!built || failed) return;
  const w = el.view.clientWidth, h = el.view.clientHeight;
  if (!w || !h) return;
  built.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  built.renderer.setSize(w, h, false);
  built.camera.aspect = w / h;
  built.camera.updateProjectionMatrix();
  narrow = el.stage.clientWidth < 720;
  el.stage.classList.toggle('mv-narrow', narrow);
  d0 = fitDistance(0, w / h);
  d1 = fitDistance(1, w / h);
  assignSides();
  dirty();
}

/* Which column a label lives in, chosen from where its part sits in the opening view. */
function assignSides() {
  if (!built) return;
  const w = el.view.clientWidth, h = el.view.clientHeight;
  const camera = new THREE.PerspectiveCamera(32, w / h, 1, 900);
  camera.position.copy(target).addScaledVector(direction(), d0 * zoom);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const ranked = built.parts.map(o => {
    const pt = o.home.clone().add(o.centre);
    const s = project(pt, camera, w, h);
    return { o, x: s.x, y: s.y };
  });
  ranked.sort((a, b) => a.y - b.y);
  const left = [], right = [];
  ranked.forEach(r => (r.x < w / 2 ? left : right).push(r));
  while (left.length - right.length > 1) right.push(left.pop());
  while (right.length - left.length > 1) left.push(right.shift());
  const byY = (a, b) => a.y - b.y;
  left.sort(byY); right.sort(byY);
  const order = narrow ? ranked.sort(byY) : left.concat(right);
  if (narrow) {
    order.forEach((r, i) => el.labels.append(r.o.label));
  } else {
    colA.textContent = ''; colB.textContent = '';
    left.forEach(r => colA.append(r.o.label));
    right.forEach(r => colB.append(r.o.label));
  }
}

/* ---------- labels and leaders ---------- */
let dirty = () => {};
function paint() {
  if (!built || failed) return;
  const sr = el.stage.getBoundingClientRect();
  const cr = el.canvas.getBoundingClientRect();
  const ox = cr.left - sr.left, oy = cr.top - sr.top;
  const w = cr.width, h = cr.height;
  el.leaders.setAttribute('viewBox', `0 0 ${Math.max(1, sr.width)} ${Math.max(1, sr.height)}`);

  built.parts.forEach(o => {
    const world = o.mesh.position.clone().add(o.centre);
    const s = project(world, built.camera, w, h);
    const ax = ox + s.x, ay = oy + s.y;
    const lab = o.label;
    if (!lab.offsetParent) { o.line.setAttribute('d', ''); o.dot.setAttribute('r', '0'); return; }
    const lr = lab.getBoundingClientRect();
    let sx, sy;
    if (narrow) {
      sx = lr.left - sr.left + lr.width / 2;
      sy = lr.top - sr.top - 4;
    } else if (colA.contains(lab)) {
      sx = lr.right - sr.left + 7;
      sy = lr.top - sr.top + lr.height / 2;
    } else {
      sx = lr.left - sr.left - 7;
      sy = lr.top - sr.top + lr.height / 2;
    }
    const mx = narrow ? sx : sx + (ax - sx) * .55;
    const my = narrow ? sy + (ay - sy) * .5 : sy;
    o.line.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ax.toFixed(1)} ${ay.toFixed(1)}`);
    o.dot.setAttribute('cx', ax.toFixed(1));
    o.dot.setAttribute('cy', ay.toFixed(1));
    o.dot.setAttribute('r', '2.2');
  });
}

/* ---------- frame loop ---------- */
function loop() {
  raf = requestAnimationFrame(loop);
  if (!built || !open || document.hidden) return;
  const now = performance.now();

  if (tween) {
    const t = Math.min(1, (now - tween.start) / tween.ms);
    const e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    applyExplode(tween.from + (tween.to - tween.from) * e);
    if (t >= 1) { applyExplode(tween.to); tween = null; }
    dirty();
  }

  const cam = built.camera;
  const dist = (d0 + (d1 - d0) * explodeValue) * zoom;
  cam.position.copy(target).addScaledVector(direction(), dist);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  built.renderer.render(built.scene, cam);
  paint();

  frames++;
  if (now - fpsT0 > 400) { fps = frames * 1000 / (now - fpsT0); frames = 0; fpsT0 = now; }
}

/* ---------- open and close ---------- */
function openViewer() {
  if (!built && !failed) build();
  el.root.hidden = false;
  open = true;
  lastFocus = document.activeElement;
  document.body.classList.add('mv-open');
  requestAnimationFrame(() => {
    layout();
    if (built) { if (!raf) loop(); }
    el.closeBtn.focus({ preventScroll: true });
  });
}

function closeViewer() {
  open = false;
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  el.root.hidden = true;
  document.body.classList.remove('mv-open');
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}

/* ---------- input ---------- */
const pointers = new Map();
let pinchStart = 0, zoomStart = 1, dragged = 0;

function onDown(e) {
  el.canvas.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragged = 0;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
    zoomStart = zoom;
  }
}
function onMove(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  dragged += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchStart > 0) zoom = Math.min(2.6, Math.max(.5, zoomStart * (pinchStart / Math.max(1, d))));
  } else {
    yaw -= dx * 0.0062;
    pitch = Math.min(1.32, Math.max(-0.25, pitch + dy * 0.0062));
    assignSides();
  }
  dirty();
}
function onUp(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStart = 0;
  if (pointers.size === 0 && dragged < 6) { /* a tap does nothing yet */ }
}
function onWheel(e) {
  e.preventDefault();
  zoom = Math.min(2.6, Math.max(.5, zoom * Math.exp(-e.deltaY * 0.0012)));
  dirty();
}

el.canvas.addEventListener('pointerdown', onDown);
el.canvas.addEventListener('pointermove', onMove);
el.canvas.addEventListener('pointerup', onUp);
el.canvas.addEventListener('pointercancel', onUp);
el.canvas.addEventListener('wheel', onWheel, { passive: false });
el.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fallback(); });
el.explodeBtn.addEventListener('click', () => setExplode(explodeTarget < 0.5));
el.root.addEventListener('click', e => { if (e.target.closest('[data-mv-close]')) closeViewer(); });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-model-open]');
  if (!b) return;
  e.preventDefault();
  openViewer();
});

/* the page's own key handling must not fire behind the overlay */
addEventListener('keydown', e => {
  if (!open) return;
  if (e.key === 'Tab') return;
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); closeViewer(); return; }
  if (e.key === 'ArrowLeft') { yaw += 0.06; assignSides(); dirty(); e.preventDefault(); }
  if (e.key === 'ArrowRight') { yaw -= 0.06; assignSides(); dirty(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { pitch = Math.min(1.32, pitch + 0.04); dirty(); e.preventDefault(); }
  if (e.key === 'ArrowDown') { pitch = Math.max(-0.25, pitch - 0.04); dirty(); e.preventDefault(); }
  if (e.key === '+' || e.key === '=') { zoom = Math.min(2.6, zoom * 1.1); dirty(); e.preventDefault(); }
  if (e.key === '-' || e.key === '_') { zoom = Math.max(.5, zoom / 1.1); dirty(); e.preventDefault(); }
  if (e.key === ' ' || e.key === 'Enter') {
    if (document.activeElement === el.explodeBtn) return;
    e.preventDefault(); setExplode(explodeTarget < 0.5);
  }
}, true);

new ResizeObserver(() => { if (open) layout(); }).observe(el.stage);

/* ---------- what the verification step reads ---------- */
function overlaps() {
  const rects = [...el.labels.querySelectorAll('.mv-lab')]
    .filter(n => n.offsetParent)
    .map(n => n.getBoundingClientRect());
  let hits = 0;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) hits++;
    }
  }
  return hits;
}
window.ModelViewer = {
  open: openViewer,
  close: closeViewer,
  explode: on => setExplode(!!on),
  stats: () => ({
    parts: built ? built.parts.length : 0,
    webgl: !!built,
    failed,
    open,
    exploded: explodeTarget > 0.5,
    progress: +explodeValue.toFixed(3),
    fps: Math.round(fps),
    narrow,
    labels: [...el.labels.querySelectorAll('.mv-lab')].filter(n => n.offsetParent).length,
    overlaps: overlaps(),
    stage: [el.stage.clientWidth, el.stage.clientHeight],
    canvas: [el.canvas.clientWidth, el.canvas.clientHeight]
  })
};
})();
