'use strict';
(() => {
const THREE = window.THREE;

/* ================================================================
   StoreSense — the Fieldwork drum, reused: six plates on a silo, grains for air.
   Plain JS + Three.js. Everything is measured in CSS pixels: the
   camera sits so that 1 world unit == 1px on the z=0 plane.
   ================================================================ */

const N = SERIES.length;
const $ = (s, r = document) => r.querySelector(s);
const body = document.body;
const root = document.documentElement;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE = matchMedia('(pointer: fine)').matches;
const FROST = [0.945, 0.957, 0.953];

const pad = n => String(n).padStart(2, '0');
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const chars = t => [...t].map((c, i) => `<span class="ch" style="--i:${i}" aria-hidden="true">${c}</span>`).join('');

/* ---------- tiny tween engine ---------- */
const ease = {
  out: t => 1 - Math.pow(1 - t, 4),
  expo: t => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  io: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  lin: t => t,
};
const tweens = new Set();
function tween(dur, fn, e = ease.io, delay = 0) {
  const k = REDUCE ? 0.001 : 1;
  return new Promise(res => tweens.add({ t0: performance.now() + delay * 1000 * k, dur: Math.max(1, dur * 1000 * k), fn, e, res }));
}
function runTweens(now) {
  for (const tw of tweens) {
    if (now < tw.t0) continue;
    const p = Math.min(1, (now - tw.t0) / tw.dur);
    tw.fn(tw.e(p), p);
    if (p === 1) { tweens.delete(tw); tw.res(); }
  }
}
const wait = s => new Promise(r => setTimeout(r, REDUCE ? 0 : s * 1000));
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

/* ---------- DOM ---------- */
const el = {
  loaderBar: $('.loader-bar i'), loaderCount: $('.loader-count'),
  megaInner: $('.mega-inner'), mega: $('.mega'),
  homeIndex: $('.home-index'), tag: $('.tag'),
  series: $('.series'), space: $('.scroll-space'),
  lb: $('.lightbox'), lbImg: $('.lightbox-img'), lbCap: $('.lightbox-cap'), lbBg: $('.lightbox-bg'),
  shell: $('.dock-shell'), dockText: $('.dock-text'), dockSmall: $('.dock-text small'), dockBig: $('.dock-text b'),
  dockThumb: $('.dock-thumb img'), round: $('.dock-round'), roundLabel: $('.dock-round-label'),
  
};
el.megaInner.innerHTML = chars(el.megaInner.textContent);

/* ---------- state ---------- */
let view = 'loading';            // loading | home | series | lightbox
let busy = true;
let current = 0;                 // series index shown/open
let vw = innerWidth, vh = innerHeight;
function setView(v) { view = v; body.dataset.view = v; }
function setBusy(b) { busy = b; body.classList.toggle('busy', b); }
setBusy(true);

/* ================================================================
   Renderer
   ================================================================ */
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('.gl'), antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  root.classList.add('webgl');
} catch (e) { renderer = null; }

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 1, 10000);
const texLoader = new THREE.TextureLoader();
const MAX_ANISO = renderer ? renderer.capabilities.getMaxAnisotropy() : 1;

/* ================================================================
   Drum — one panel per section on one cylinder; uCurve morphs it into a flat strip
   ================================================================ */
const drumVS = /* glsl */`
  uniform float uW, uH, uR, uGap, uCurve, uOffset, uStep, uMirror, uY, uReflGap;
  varying vec2 vUv;
  varying float vFace;
  void main() {
    vUv = uv;
    float x = position.x * uW;
    float y = position.y * uH;
    float a = uOffset * uStep + x / uR;
    vec3 onArc  = vec3(uR * sin(a), y, uR * cos(a) - uR);
    vec3 onLine = vec3(uOffset * (uW + uGap) + x, y, 0.0);
    vec3 p = mix(onLine, onArc, uCurve);
    if (uMirror > 0.5) p.y = -uH - uReflGap - p.y;
    p.y += uY;
    vFace = mix(1.0, cos(a), uCurve);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;
const drumFS = /* glsl */`
  uniform sampler2D uTex;
  uniform float uAlpha, uMirror, uHide;
  varying vec2 vUv;
  varying float vFace;
  const vec3 FROST = vec3(${FROST.join(',')});
  void main() {
    vec4 c = texture2D(uTex, vUv);
    c.rgb = mix(FROST, c.rgb, clamp(0.4 + 0.6 * vFace, 0.0, 1.0));
    float a = uAlpha * (1.0 - uHide) * smoothstep(-0.1, 0.6, vFace);
    if (uMirror > 0.5) {
      a *= 0.34 * (1.0 - smoothstep(0.0, 0.55, vUv.y));
      c.rgb = mix(c.rgb, FROST, 0.3);
    }
    if (a < 0.004) discard;
    gl_FragColor = vec4(c.rgb, a);
  }`;

const drum = { W: 0, H: 0, R: 0, gap: 0, y: 0, progress: 0, target: 0, lift: 0 };
const common = {
  uW: { value: 1 }, uH: { value: 1 }, uR: { value: 1 }, uGap: { value: 0 }, uCurve: { value: 1 },
  uStep: { value: (Math.PI * 2) / N }, uY: { value: 0 }, uReflGap: { value: 0 }, uAlpha: { value: 0 },
};
const drumGeo = new THREE.PlaneGeometry(1, 1, 72, 1);
const panels = SERIES.map(() => {
  const make = mirror => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...common, uTex: { value: null }, uOffset: { value: 0 }, uMirror: { value: mirror }, uHide: { value: 0 } },
      vertexShader: drumVS, fragmentShader: drumFS, transparent: true, side: THREE.DoubleSide, depthWrite: !mirror,
    });
    const m = new THREE.Mesh(drumGeo, mat);
    m.frustumCulled = false;
    m.renderOrder = mirror ? 0 : 1;
    m.visible = false;
    scene.add(m);
    return m;
  };
  return { front: make(0), refl: make(1), tex: null };
});
const setHidden = (i, h) => { panels[i].front.material.uniforms.uHide.value = h; panels[i].refl.material.uniforms.uHide.value = h; };

function layoutDrum() {
  const small = vw < 720;
  drum.W = small ? vw * 0.8 : clamp(vw * 0.44, 320, 780);
  drum.H = drum.W * 0.55;
  drum.gap = drum.W * 0.04;
  drum.R = (N * (drum.W + drum.gap)) / (Math.PI * 2);
  drum.y = small ? vh * 0.03 : -vh * 0.045;
  common.uW.value = drum.W; common.uH.value = drum.H; common.uR.value = drum.R;
  common.uGap.value = drum.gap; common.uReflGap.value = drum.H * 0.05;
}

// Panel artwork: drawn in code, one motif per section.
const thumbs = [];
function paintPanel(s, i) {
  const cw = 1600, ch = 880, c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, cw, ch);
  bg.addColorStop(0, ['#35604f', '#1d4a3f', '#3d5b52', '#163a32', '#4a6258', '#24503f', '#2d5a4a', '#1f4038', '#3a5a4e'][i]); bg.addColorStop(1, '#10312a');
  g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
  g.strokeStyle = 'rgba(194,212,67,.5)'; g.fillStyle = 'rgba(194,212,67,.16)'; g.lineWidth = 5; g.lineJoin = 'round';
  const path = d => { const p = new Path2D(d); g.fill(p); g.stroke(p); };
  const line = d => g.stroke(new Path2D(d));
  if (s.key === 'idea') for (const x of [120, 340, 1090, 1310]) path(`M${x} 790c-30-110 0-230 70-260l-35-55q65 30 130 0l-35 55c80 40 110 160 70 260z`);
  if (s.key === 'materials') { path('M640 600h320v200H640z'); for (let y = 630; y < 790; y += 40) line(`M640 ${y}H300M960 ${y}h340`); }
  if (s.key === 'methods') for (const x of [260, 660, 1060]) { path(`M${x} 640h280v140h-280z`); }
  if (s.key === 'model') { line('M800 560L560 700M800 560L1040 700M560 700L440 800M560 700L680 800M1040 700L920 800M1040 700L1160 800'); }
  if (s.key === 'results') [520, 660, 800, 940, 1080].forEach((x, k) => { const h = [180, 260, 220, 320, 290][k]; g.fillRect(x - 40, 800 - h, 80, h); g.strokeRect(x - 40, 800 - h, 80, h); });
  if (s.key === 'analysis') { line('M80 700L250 680L380 720L520 600L680 640L820 540L960 620L1120 480L1260 590L1520 560'); g.setLineDash([16, 18]); line('M80 560H1520'); g.setLineDash([]); }
  if (s.key === 'conclusion') for (const x of [350, 800, 1250]) { g.beginPath(); g.arc(x, 700, 80, 0, 7); g.fill(); g.stroke(); line(`M${x - 35} 700l25 28 45-55`); }
  if (s.key === 'live') line('M80 650H420L480 560L560 740L620 650H1000L1060 580L1130 720L1190 650H1520');
  if (s.key === 'references') for (let y = 570; y < 800; y += 55) line(`M420 ${y}h20M480 ${y}h700`);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(241,244,243,0.94)';
  g.font = `italic 400 ${Math.round(ch * 0.33)}px "Bodoni Moda"`;
  g.fillText(s.title, cw / 2, ch * 0.42, cw * 0.86);
  g.font = `600 ${Math.round(ch * 0.04)}px "Hanken Grotesk"`;
  if ('letterSpacing' in g) g.letterSpacing = '7px';
  g.fillText(`${pad(i + 1)}  ·  ${s.place.toUpperCase()}`, cw / 2, ch * 0.13);
  const th = document.createElement('canvas'); th.width = th.height = 84;
  th.getContext('2d').drawImage(c, 360, 0, 880, 880, 0, 0, 84, 84); thumbs[i] = th.toDataURL();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = MAX_ANISO;
  return t;
}

/* ================================================================
   Glass — Voronoi shards cut from the clicked panel
   ================================================================ */
const shardVS = /* glsl */`
  varying vec2 vUv;
  varying float vTilt;
  void main() {
    vUv = uv;
    vec3 n = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
    vTilt = 1.0 - abs(n.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const shardFS = /* glsl */`
  uniform sampler2D uTex;
  uniform float uAlpha;
  varying vec2 vUv;
  varying float vTilt;
  const vec3 FROST = vec3(${FROST.join(',')});
  void main() {
    vec3 c = texture2D(uTex, vUv).rgb;
    c = mix(c, FROST, 0.1 + vTilt * 0.5);
    gl_FragColor = vec4(c, uAlpha);
  }`;
const shardMat = new THREE.ShaderMaterial({
  uniforms: { uTex: { value: null }, uAlpha: { value: 1 } },
  vertexShader: shardVS, fragmentShader: shardFS, side: THREE.DoubleSide, transparent: true,
});
const glass = { list: [], mode: 'none', t: 0, crack: 0 };

function clipPoly(poly, a, b, c) {
  const out = [];
  for (let k = 0; k < poly.length; k++) {
    const P = poly[k], Q = poly[(k + 1) % poly.length];
    const dp = a * P[0] + b * P[1] - c, dq = a * Q[0] + b * Q[1] - c;
    if (dp <= 0) out.push(P);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const t = dp / (dp - dq);
      out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
    }
  }
  return out;
}
function voronoiCells(W, H, cx, cy) {
  const seeds = [];
  for (let i = 0; i < 20; i++) seeds.push([rand(-W / 2, W / 2), rand(-H / 2, H / 2)]);
  for (let i = 0; i < 16; i++) {
    const a = rand(0, Math.PI * 2), r = Math.pow(Math.random(), 1.4) * W * 0.17;
    seeds.push([clamp(cx + Math.cos(a) * r, -W / 2 + 1, W / 2 - 1), clamp(cy + Math.sin(a) * r, -H / 2 + 1, H / 2 - 1)]);
  }
  const rect = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]];
  return seeds.map((s, i) => {
    let poly = rect;
    for (let j = 0; j < seeds.length && poly.length >= 3; j++) {
      if (i === j) continue;
      const t = seeds[j];
      poly = clipPoly(poly, t[0] - s[0], t[1] - s[1], (t[0] ** 2 + t[1] ** 2 - s[0] ** 2 - s[1] ** 2) / 2);
    }
    return poly;
  }).filter(p => p.length >= 3);
}

// Maps a flat point on the front panel to its place on the (possibly curved) drum.
function onDrum(x, y) {
  const c = common.uCurve.value, a = x / drum.R;
  return new THREE.Vector3(lerp(x, drum.R * Math.sin(a), c), y + drum.y, lerp(0, drum.R * Math.cos(a) - drum.R, c));
}

function colHalf() { return Math.min(640, vw * 0.86) / 2; }

function buildGlass(i, clickX, clickY) {
  clearGlass();
  shardMat.uniforms.uTex.value = panels[i].tex;
  const { W, H } = drum;
  const cells = voronoiCells(W, H, clickX, clickY);
  const half = colHalf();
  const roomy = vw / 2 - half > 110;
  const span = vh + 300;
  const sides = { '-1': [], '1': [] };

  cells.forEach(poly => {
    let gx = 0, gy = 0;
    poly.forEach(p => { gx += p[0]; gy += p[1]; });
    gx /= poly.length; gy /= poly.length;
    const C = onDrum(gx, gy);
    const pos = [], uv = [];
    for (let k = 0; k < poly.length; k++) {
      const tri = [[gx, gy], poly[k], poly[(k + 1) % poly.length]];
      for (const [x, y] of tri) {
        const m = onDrum(x, y);
        pos.push(m.x - C.x, m.y - C.y, m.z - C.z);
        uv.push(x / W + 0.5, y / H + 0.5);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geo, shardMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);

    const dx = gx - clickX, dy = gy - clickY, dist = Math.hypot(dx, dy) || 1;
    const dir = [dx / dist, dy / dist];
    const side = gx < 0 ? -1 : 1;
    const s = {
      mesh, A: C, dir, side,
      delay: clamp(dist / W, 0, 1) * 0.3,
      mid: new THREE.Vector3(C.x + dir[0] * (dist * 0.6 + W * 0.3), C.y + dir[1] * (dist * 0.6 + H * 0.4), rand(240, 520)),
      crack: rand(4, 11),
      rot: [rand(-1.1, 1.1), rand(-1.2, 1.2), rand(-Math.PI, Math.PI)],
      sc: rand(0.45, 0.9),
      phase: rand(0, Math.PI * 2),
      k: 0, F: new THREE.Vector3(),
    };
    s.F.x = roomy ? side * rand(half + 40, vw / 2 + 20) : side * rand(vw * 0.34, vw * 0.62);
    if (!roomy) s.sc *= 0.6;
    s.F.z = roomy ? rand(-260, 140) : rand(-800, -350);
    s.k = 0.18 + (s.F.z + 800) / 1400 * 0.5;       // nearer shards drift faster with scroll
    sides[side].push(s);
    glass.list.push(s);
  });
  // spread each side evenly down the page so shards never clump
  for (const k in sides) {
    const arr = sides[k].sort(() => Math.random() - 0.5);
    arr.forEach((s, j) => { s.F.y = -span / 2 + ((j + 0.5) / arr.length) * span + rand(-30, 30); });
  }
}
function clearGlass() {
  glass.list.forEach(s => { scene.remove(s.mesh); s.mesh.geometry.dispose(); });
  glass.list = [];
  glass.mode = 'none';
}

const bez = (a, b, c, u) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;
const tmp = new THREE.Vector3();
function floatState(s, time) {
  const span = vh + 300;
  let y = s.F.y + scroll.smooth * s.k + Math.sin(time * 0.6 + s.phase) * 14;
  y = mod(y + span / 2, span) - span / 2;
  return {
    x: s.F.x + Math.sin(time * 0.4 + s.phase) * 10, y, z: s.F.z,
    rx: s.rot[0] + Math.sin(time * 0.35 + s.phase) * 0.25,
    ry: s.rot[1] + Math.cos(time * 0.3 + s.phase) * 0.3,
    rz: s.rot[2] + time * 0.05 * s.side,
  };
}
function updateGlass(time) {
  if (!glass.list.length) return;
  for (const s of glass.list) {
    const f = floatState(s, time);
    const m = s.mesh;
    const cx = s.A.x + s.dir[0] * s.crack * glass.crack;
    const cy = s.A.y + s.dir[1] * s.crack * glass.crack;
    const cz = s.A.z + s.crack * 2 * glass.crack;
    if (glass.mode === 'float') {
      m.position.set(f.x, f.y, f.z); m.rotation.set(f.rx, f.ry, f.rz); m.scale.setScalar(s.sc);
    } else if (glass.mode === 'hold') {
      m.position.set(cx, cy, cz); m.rotation.set(0, 0, s.dir[0] * 0.02 * glass.crack); m.scale.setScalar(1);
    } else {
      const lt = clamp((glass.t - (glass.mode === 'burst' ? s.delay : 0.3 - s.delay)) / 0.7, 0, 1);
      const u = glass.mode === 'burst' ? ease.out(lt) : 1 - ease.io(lt);
      tmp.set(bez(cx, s.mid.x, f.x, u), bez(cy, s.mid.y, f.y, u), bez(cz, s.mid.z, f.z, u));
      m.position.copy(tmp);
      m.rotation.set(f.rx * u, f.ry * u, f.rz * u);
      m.scale.setScalar(lerp(1, s.sc, u));
    }
  }
}

/* ================================================================
   Grains — the air of the store: a slow drift behind the drum
   ================================================================ */
const GRAINS = innerWidth < 720 ? 160 : 420;
const grainGeo = new THREE.BufferGeometry();
const gp = new Float32Array(GRAINS * 3), seeds = Array.from({ length: GRAINS }, () => [Math.random(), Math.random(), rand(-420, 160), rand(.4, 1.4)]);
grainGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3));
const grainMat = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(0x8a8f4a) }, uAlpha: { value: .5 }, uDpr: { value: Math.min(devicePixelRatio, 2) } },
  vertexShader: `uniform float uDpr; void main(){ gl_PointSize = 9.0 * uDpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform vec3 uColor; uniform float uAlpha; void main(){ vec2 p = gl_PointCoord - .5; p = mat2(.8,-.6,.6,.8) * p; if (length(p * vec2(1.0, 2.4)) > .5) discard; gl_FragColor = vec4(uColor, uAlpha); }`,
  transparent: true, depthWrite: false,
});
const grains = new THREE.Points(grainGeo, grainMat);
grains.frustumCulled = false; scene.add(grains);
let drift = 0;
function updateGrains(dt) {
  if (!REDUCE) drift += dt * 12;
  grainMat.uniforms.uAlpha.value += ((view === 'home' ? .55 : .18) - grainMat.uniforms.uAlpha.value) * .06;
  seeds.forEach((s, i) => {
    gp[i * 3] = (s[0] - .5) * vw * 1.15 + Math.sin(drift * .02 + i) * 8;
    gp[i * 3 + 1] = mod(s[1] * vh + drift * s[3], vh) - vh / 2;
    gp[i * 3 + 2] = s[2];
  });
  grainGeo.attributes.position.needsUpdate = true;
}

/* ---------- section content & scroll reveals ---------- */
let seriesIn = false;
let unmount = () => {};
function mountBody(i) {
  unmountBody();
  const root = el.series.querySelector('.section-body');
  unmount = mountSection(SERIES[i].key, root);
}
function unmountBody() { unmount(); unmount = () => {}; }
function measure() {
  if (view === 'series' || view === 'lightbox') el.space.style.height = `${el.series.offsetHeight}px`;
}
new ResizeObserver(measure).observe(el.series);
function updateReveals() {
  if (!seriesIn) return;
  el.series.querySelectorAll('.rv:not(.on)').forEach(n => { if (n.getBoundingClientRect().top < vh * .92) n.classList.add('on'); });
}
el.series.addEventListener('focusin', e => {
  const r = e.target.getBoundingClientRect();
  if (r.top < 80 || r.bottom > vh - 90) window.scrollTo(0, scrollY + r.top - vh * .3);
});

/* ---------- virtual smooth scroll (series view) ---------- */
const scroll = { smooth: 0, vel: 0, last: 0 };
function updateScroll(dt) {
  if (view !== 'series' && view !== 'lightbox') return;
  const k = 1 - Math.pow(1 - (FINE ? 0.1 : 0.3), dt * 60);
  const prev = scroll.smooth;
  scroll.smooth += (scrollY - scroll.smooth) * k;
  if (Math.abs(scrollY - scroll.smooth) < 0.05) scroll.smooth = scrollY;
  scroll.vel += ((scroll.smooth - prev) - scroll.vel) * 0.25;
  el.series.style.transform = `translate3d(0,${-scroll.smooth}px,0)`;
}
function resetScroll() {
  window.scrollTo(0, 0);
  scroll.smooth = 0; scroll.vel = 0;
  el.series.style.transform = 'translate3d(0,0,0)';
}

/* ================================================================
   Series DOM
   ================================================================ */
function renderSeries(i) {
  const s = SERIES[i], next = SERIES[(i + 1) % N];
  el.series.innerHTML = `
    <header class="series-head">
      <p class="eyebrow">${s.place}</p>
      <h2 class="series-title" aria-label="${s.title}">${chars(s.title)}</h2>
      <p class="series-blurb">${s.blurb}</p>
    </header>
    <div class="section-body"></div>
    <section class="next">
      <p class="eyebrow">Next section</p>
      <a class="next-link" href="#${next.key}" data-next="${(i + 1) % N}"><span>${next.title}</span><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
    </section>
    <footer class="series-foot"><span>StoreSense · course 13-309 capstone</span><span>Prototype thresholds, not a food-safety standard</span></footer>`;
  history.replaceState(null, '', '#' + s.key);
  document.querySelectorAll('.top-line button').forEach((b, k) => b.toggleAttribute('aria-current', k === i));
}

/* ================================================================
   Dock
   ================================================================ */
function dock(small, big, thumb) {
  if (el.dockBig.textContent !== big || el.dockSmall.textContent !== small) {
    el.dockSmall.textContent = small;
    el.dockBig.textContent = big;
    el.dockText.classList.remove('swap'); void el.dockText.offsetWidth; el.dockText.classList.add('swap');
  }
  if (thumb && el.dockThumb.src !== thumb) el.dockThumb.src = thumb;
  const label = view === 'home' ? (body.dataset.mode === 'arc' ? 'Unroll' : 'Curve') : view === 'series' ? 'Top' : 'Close';
  el.roundLabel.textContent = label;
  el.round.setAttribute('aria-label', view === 'home' ? label === 'Unroll' ? 'Unroll the strip' : 'Curve the strip' : label);
  requestAnimationFrame(() => {
    let w = 0;
    for (const c of el.shell.children) {
      if (getComputedStyle(c).display === 'none') continue;
      w += c.offsetWidth + parseFloat(getComputedStyle(c).marginLeft);
    }
    el.shell.style.width = `${w + 2}px`;
  });
}
function dockHome(i) {
  dock(`Section ${pad(i + 1)}`, SERIES[i].title, thumbs[i]);
  el.homeIndex.textContent = `${pad(i + 1)} / ${pad(N)}`;
}

/* ================================================================
   Home interaction
   ================================================================ */
let shownIndex = -1;
let snapTimer = 0;

const step = d => { drum.target = Math.round(drum.target) + d; };
const settled = () => Math.abs(drum.progress - Math.round(drum.progress)) < 0.35;
function frontHit(x, y) {
  const c = common.uCurve.value;
  const halfW = lerp(drum.W / 2, drum.R * Math.sin(drum.W / (2 * drum.R)) * 0.96, c);
  const cy = vh / 2 - drum.y;
  const lx = x - vw / 2, ly = cy - y;
  const inY = Math.abs(ly) < drum.H / 2;
  if (!inY) return 0;
  if (Math.abs(lx) < halfW) return 'front';
  return lx < 0 ? -1 : 1;
}
function toPanelLocal(x, y) {
  const c = common.uCurve.value;
  const sx = x - vw / 2;
  const onArc = drum.R * Math.asin(clamp(sx / drum.R, -1, 1));
  return [clamp(lerp(sx, onArc, c), -drum.W / 2, drum.W / 2), clamp((vh / 2 - y) - drum.y, -drum.H / 2, drum.H / 2)];
}

const ignore = t => t.closest('.dock, .top, .about, .lightbox');
let drag = null;
addEventListener('pointerdown', e => {
  if (view !== 'home' || busy || ignore(e.target) || body.classList.contains('about-open')) return;
  drag = { x: e.clientX, y: e.clientY, start: drum.target, moved: false, id: e.pointerId };
});
addEventListener('pointermove', e => {
  if (view !== 'home') return;
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) { drag.moved = true; body.classList.add('dragging'); }
    if (drag.moved) drum.target = drag.start - dx / (drum.W + drum.gap) * 1.1;
  }
  const hit = !drag?.moved && !busy && !ignore(e.target) && frontHit(e.clientX, e.clientY) === 'front';
  body.classList.toggle('over-panel', hit);
  el.tag.classList.toggle('on', hit && FINE);
  el.tag.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
});
addEventListener('pointerup', e => {
  if (!drag || drag.id !== e.pointerId) return;
  const d = drag; drag = null;
  body.classList.remove('dragging');
  if (d.moved) { drum.target = Math.round(drum.target); return; }
  if (view !== 'home' || busy) return;
  const hit = frontHit(e.clientX, e.clientY);
  if (hit === 'front' && settled()) openSeries(mod(Math.round(drum.progress), N), toPanelLocal(e.clientX, e.clientY));
  else if (hit === -1 || hit === 1) step(hit);
});
addEventListener('pointercancel', () => { drag = null; body.classList.remove('dragging'); });
addEventListener('wheel', e => {
  if (view === 'lightbox') { e.preventDefault(); return; }
  if (view !== 'home' || busy) return;
  e.preventDefault();
  // One notch or one flick = one panel; the drum leans a little while you scroll.
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  const now = performance.now();
  if (now - wheel.last > 420) wheel.base = Math.round(drum.target);
  wheel.acc += d;
  if (Math.abs(wheel.acc) > 40 && now - wheel.stepAt > 420) {
    wheel.base += Math.sign(wheel.acc);
    wheel.acc = 0;
    wheel.stepAt = now;
  }
  wheel.last = now;
  drum.target = wheel.base + clamp(wheel.acc / 200, -0.25, 0.25);
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => { wheel.acc = 0; drum.target = wheel.base; }, 160);
}, { passive: false });
const wheel = { acc: 0, last: 0, stepAt: 0, base: 0 };

function toggleMode() {
  const flat = body.dataset.mode === 'arc';
  body.dataset.mode = flat ? 'flat' : 'arc';
  const from = common.uCurve.value;
  tween(1.2, e => (common.uCurve.value = lerp(from, flat ? 0 : 1, e)), ease.io);
  dockHome(current);
}

/* ================================================================
   Transitions
   ================================================================ */
function resetMega() {
  el.mega.querySelectorAll('.ch').forEach(c => (c.style.transition = 'none'));
  body.classList.remove('leave-home', 'show-home');
  void el.mega.offsetWidth;
  el.mega.querySelectorAll('.ch').forEach(c => (c.style.transition = ''));
}

async function openSeries(i, local) {
  setBusy(true);
  current = i;
  el.tag.classList.remove('on');
  body.classList.remove('over-panel');
  drum.target = Math.round(drum.progress);
  await tween(0.25, e => (drum.progress = lerp(drum.progress, drum.target, e)), ease.out);

  body.classList.remove('show-home');
  body.classList.add('leave-home');
  tween(0.8, e => (common.uAlpha.value = 1 - e), ease.io, 0.15);

  setView('series');
  resetScroll();
  renderSeries(i);
  el.space.style.height = `${el.series.offsetHeight}px`;
  mountBody(i);
  dock('Section', SERIES[i].title, thumbs[i]);

  if (!REDUCE) {
    buildGlass(i, local[0], local[1]);
    setHidden(i, 1);
    glass.mode = 'hold';
    await tween(0.32, e => (glass.crack = e), ease.out);
    glass.t = 0; glass.mode = 'burst';
    tween(1.9, e => (glass.t = e), ease.lin).then(() => { if (glass.mode === 'burst') glass.mode = 'float'; });
    await wait(0.35);
  } else {
    setHidden(i, 1);
  }
  tween(1.6, e => (shardMat.uniforms.uAlpha.value = 1 - .86 * e), ease.io, .5);
  seriesIn = true;
  el.series.classList.add('in');
  await wait(0.6);
  setBusy(false);
}

async function backHome() {
  if (busy || view === 'home') return;
  setBusy(true);
  seriesIn = false;
  el.series.classList.remove('in');
  shardMat.uniforms.uAlpha.value = 1;
  history.replaceState(null, '', location.pathname);
  document.querySelectorAll('.top-line [aria-current]').forEach(b => b.removeAttribute('aria-current'));
  const hadGlass = glass.list.length > 0;
  if (hadGlass) {
    glass.crack = 0; glass.t = 0; glass.mode = 'gather';
  }
  await wait(0.55);
  resetMega();
  body.classList.add('show-home');
  if (hadGlass) await tween(1.4, e => (glass.t = e), ease.lin);
  setView('home');
  unmountBody();
  el.series.innerHTML = '';
  el.space.style.height = '0px';
  resetScroll();
  common.uAlpha.value = 0;
  tween(0.9, e => (common.uAlpha.value = e), ease.io);
  if (hadGlass) {
    // hand the glass back to the panel under it
    await wait(0.05);
    setHidden(current, 0);
    clearGlass();
  } else setHidden(current, 0);
  dockHome(current);
  setBusy(false);
}

async function switchSeries(j) {
  if (busy) return;
  setBusy(true);
  seriesIn = false;
  el.series.classList.remove('in');
  await tween(0.6, e => (shardMat.uniforms.uAlpha.value = 1 - e));
  clearGlass();
  setHidden(current, 0);

  const base = Math.round(drum.progress);
  drum.progress = drum.target = base + mod(j - base, N);
  current = j;
  resetScroll();
  renderSeries(j);
  el.space.style.height = `${el.series.offsetHeight}px`;
  mountBody(j);
  dock('Section', SERIES[j].title, thumbs[j]);
  setHidden(j, 1);
  if (!REDUCE) {
    buildGlass(j, rand(-drum.W * 0.2, drum.W * 0.2), rand(-drum.H * 0.2, drum.H * 0.2));
    glass.mode = 'float';
    shardMat.uniforms.uAlpha.value = 0;
    tween(0.9, e => (shardMat.uniforms.uAlpha.value = e * .14), ease.io, 0.2);
  }
  shardMat.uniforms.uAlpha.value = 0;
  await wait(0.05);
  seriesIn = true;
  el.series.classList.add('in');
  await wait(0.6);
  setBusy(false);
}

/* ---------- Lightbox: enlarged diagrams ---------- */
let lbFrom = null;
function openLightbox(btn) {
  if (busy) return;
  lbFrom = btn;
  const fig = $('.lightbox-fig');
  fig.innerHTML = btn.parentNode.querySelector('.figbox').innerHTML;
  el.lbCap.textContent = btn.closest('div').querySelector('h3').textContent;
  el.lb.classList.add('open');
  root.style.overflow = 'hidden';
  setView('lightbox');
  dock('Diagram', el.lbCap.textContent);
  $('.lightbox-close').focus({ preventScroll: true });
}
function closeLightbox() {
  if (view !== 'lightbox') return;
  el.lb.classList.remove('open');
  setView('series');
  root.style.overflow = '';
  dock('Section', SERIES[current].title, thumbs[current]);
  lbFrom?.focus({ preventScroll: true });
}

/* ---------- global clicks & keys ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const act = t.closest('[data-act]')?.dataset.act;
  if (act) {
    if (act === 'back') backHome();
    else if (act === 'prev' || act === 'next') {
      const d = act === 'prev' ? -1 : 1;
      if (view === 'home' && !busy) step(d);
    } else if (act === 'round') {
      if (view === 'home' && !busy) toggleMode();
      else if (view === 'series') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (view === 'lightbox') closeLightbox();
    }
    return;
  }
  if (t.closest('[data-about]')) { toggleAbout(); return; }
  if (t.closest('.about') && !t.closest('.about-card')) { toggleAbout(false); return; }
  if (t.closest('[data-home]')) { e.preventDefault(); if (view === 'lightbox') closeLightbox(); else if (view === 'series') backHome(); return; }
  const z = t.closest('.zoom');
  if (z && view === 'series') { openLightbox(z); return; }
  const go = t.closest('[data-go]');
  if (go) { const j = +go.dataset.go; if (view === 'home' && !busy) { drum.target = drum.progress = j; current = j; openSeries(j, [0, 0]); } else if (view === 'series' && j !== current) switchSeries(j); return; }
  const next = t.closest('[data-next]');
  if (next) { e.preventDefault(); switchSeries(+next.dataset.next); return; }
  if (t.closest('.lightbox-bg') || t.closest('.lightbox-close')) closeLightbox();
});

function toggleAbout(force) {
  const open = force ?? !body.classList.contains('about-open');
  body.classList.toggle('about-open', open);
  $('.about').setAttribute('aria-hidden', String(!open));
}

addEventListener('keydown', e => {
  if (e.key === 'Escape' && body.classList.contains('about-open')) { toggleAbout(false); return; }
  if (view === 'home' && !busy) {
    if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'Enter' && e.target === body && settled()) openSeries(mod(Math.round(drum.progress), N), [0, 0]);
  } else if (view === 'series') {
    if (e.key === 'Escape') backHome();
  } else if (view === 'lightbox') {
    if (e.key === 'Escape') closeLightbox();
  }
});

/* ================================================================
   Layout
   ================================================================ */
function fitMega() {
  el.mega.style.setProperty('--mega-size', '100px');
  const w = el.megaInner.getBoundingClientRect().width;
  // fit the width, and never let a short window make the letters taller than a third of it
  const size = Math.min((100 * vw * 0.94) / w, vh * 0.34);
  el.mega.style.setProperty('--mega-size', `${size}px`);
  const bar = document.querySelector('.top-link').getBoundingClientRect().bottom;
  const drumTop = vh / 2 - drum.y - drum.H / 2;
  el.mega.style.setProperty('--mega-top', `${Math.max(bar + 16, drumTop - size * 0.82 * (vw < 720 ? 1.05 : 0.6))}px`);
}
function resize() {
  vw = innerWidth; vh = innerHeight;
  if (renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(vw, vh, false);
  }
  camera.aspect = vw / vh;
  camera.position.z = vh / 2 / Math.tan(THREE.MathUtils.degToRad(15));
  camera.far = camera.position.z * 5;
  camera.updateProjectionMatrix();
  layoutDrum();
  fitMega();
  measure();
}
addEventListener('resize', resize);

/* ================================================================
   Frame loop
   ================================================================ */
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.25, (now - lastT) / 1000); /* speed: devices under 20 fps catch up in real time (was capped at 0.05) */
  lastT = now;
  runTweens(now);

  drum.progress += (drum.target - drum.progress) * (1 - Math.pow(1 - 0.085, dt * 60));
  const idx = mod(Math.round(drum.progress), N);
  if (view === 'home' && idx !== shownIndex) {
    shownIndex = idx; current = idx; dockHome(idx);
  }
  common.uY.value = drum.y + drum.lift;
  const vis = common.uAlpha.value > 0.002;
  panels.forEach((p, i) => {
    const o = mod(i - drum.progress + N / 2, N) - N / 2;
    p.front.material.uniforms.uOffset.value = o;
    p.refl.material.uniforms.uOffset.value = o;
    p.front.visible = p.refl.visible = vis;
  });

  updateScroll(dt);
  updateReveals();
  updateGrains(dt);
  updateGlass(now / 1000);
  if (sceneChanged()) renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/* speed: a frame identical to the one already on screen is not drawn again (values compared to 4 decimals, far below a
   pixel), so the idle carousel costs nothing; every change (turn, intro, tweens, resize, new texture) still draws. */
let lastSig = '';
function sceneChanged() {
  const a = [renderer.domElement.width, renderer.domElement.height];
  const add = v => a.push(Math.round(v * 1e4));
  scene.updateMatrixWorld(); camera.updateMatrixWorld();
  camera.matrixWorld.elements.forEach(add); camera.projectionMatrix.elements.forEach(add);
  scene.traverse(o => {
    a.push(o.visible ? 1 : 0); if (!o.visible) return;
    o.matrixWorld.elements.forEach(add);
    const m = o.material; if (!m) return;
    add(m.opacity); a.push(m.version);
    const u = m.uniforms; if (!u) return;
    for (const k in u) {
      const x = u[k].value;
      if (typeof x === 'number') add(x);
      else if (x && x.isTexture) a.push(x.id, x.version);
      else if (x && x.toArray) x.toArray().forEach(add);
      else a.push(x == null ? -1 : 0);
    }
  });
  const sig = a.join(',');
  if (sig === lastSig) return false;
  lastSig = sig; return true;
}

/* ================================================================
   Boot
   ================================================================ */
function fallback() {
  // No WebGL: a plain list of the sections.
  root.classList.remove('webgl');
  body.classList.add('no-gl', 'ready', 'show-home');
  setView('home');
  const list = document.createElement('div');
  list.className = 'fallback';
  list.innerHTML = SERIES.map((s, i) => `<button data-fb="${i}"><span>${s.title}</span></button>`).join('');
  body.appendChild(list);
  const show = i => { current = i; setView('series'); renderSeries(i); mountBody(i); seriesIn = true;
    el.series.classList.add('in'); el.series.style.position = 'static'; list.hidden = true; window.scrollTo(0, 0);
    el.series.querySelectorAll('.rv').forEach(n => n.classList.add('on')); };
  addEventListener('click', e => {
    const b = e.target.closest('[data-fb],[data-go],[data-next]');
    if (b) { e.preventDefault(); e.stopImmediatePropagation(); unmountBody(); show(+(b.dataset.fb ?? b.dataset.go ?? b.dataset.next)); return; }
    if (e.target.closest('[data-home],[data-act="back"]')) { e.preventDefault(); e.stopImmediatePropagation(); unmountBody(); el.series.innerHTML = ''; setView('home'); list.hidden = false; }
  }, true);
}

async function boot() {
  if (!renderer) { fallback(); return; }
  resize();

  let done = 0, shown = 0;
  const total = 1;
  const bump = () => done++;
  const fonts = Promise.all([
    document.fonts.load('italic 400 100px "Bodoni Moda"'),
    document.fonts.load('400 100px "Bodoni Moda"'),
    document.fonts.load('600 14px "Hanken Grotesk"'),
    document.fonts.load('400 14px "Hanken Grotesk"'),
  ]).catch(() => {}).then(bump);

  const t0 = performance.now();
  await new Promise(res => {
    const tick = () => {
      const target = done / total;
      const minT = clamp((performance.now() - t0) / 1400, 0, 1);  // never flash past
      shown += (Math.min(target, minT) - shown) * 0.12;
      if (Math.min(target, minT) - shown < 0.002 && target >= 1 && minT >= 1) shown = 1;
      el.loaderBar.style.transform = `scaleX(${shown})`;
      el.loaderCount.textContent = String(Math.round(shown * 100)).padStart(3, '0');
      if (shown >= 1) res(); else requestAnimationFrame(tick);
    };
    tick();
  });
  await fonts;

  fitMega();
  SERIES.forEach((s, i) => {
    const t = paintPanel(s, i);
    panels[i].tex = t;
    panels[i].front.material.uniforms.uTex.value = t;
    panels[i].refl.material.uniforms.uTex.value = t;
  });
  body.dataset.mode = 'arc';
  requestAnimationFrame(frame);

  await wait(0.15);
  setView('home');
  drum.progress = -2.6; drum.target = 0;
  drum.lift = -vh * 0.1;
  tween(1.6, e => (common.uAlpha.value = e), ease.io, 0.35);
  tween(2.2, e => (drum.lift = -vh * 0.1 * (1 - e)), ease.expo, 0.35);
  await wait(0.45);
  body.classList.add('show-home');
  await wait(0.5);
  body.classList.add('ready');
  dockHome(0);
  setBusy(false);
  const j = SERIES.findIndex(s => '#' + s.key === location.hash);
  if (j >= 0) { await wait(0.4); drum.progress = drum.target = j; current = j; openSeries(j, [0, 0]); }
}
boot();

})();
