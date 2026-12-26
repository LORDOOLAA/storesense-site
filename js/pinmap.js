'use strict';
/* StoreSense — the pin map, drawn with the real components.
   The STM32F411 is modelled in three dimensions; every peripheral is the actual component,
   photographed, cut out and stood in the scene as a card that turns to face the reader, with a
   soft contact shadow so it sits on the same ground as the board. Every label is flat HTML laid
   over the canvas, so it stays crisp at any width and is placed where it cannot overlap. */
(() => {
const THREE = window.THREE;
if (!THREE) { window.PinMap = { mount: () => () => {} }; return; }

/* ---------- the board ----------
   Header order from WeAct's own pinout diagram: USB-C at the left end, both rows start there. */
const HEADER_L = ['PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'PB8', 'PB9', '5V', 'G', '3V3'];
const HEADER_R = ['5V', 'G', '3V3', 'PB10', 'PB2', 'PB1', 'PB0', 'PA7', 'PA6', 'PA5', 'PA4', 'PA3', 'PA2', 'PA1', 'PA0', 'R', 'PC15', 'PC14', 'PC13', 'VB'];
const B = { L: 3.0, W: 1.16, T: 0.08 };
const HDR = { x0: -1.36, x1: 1.36, z: 0.54, base: 0.11, h: 0.28 };

const C = {
  pcb: 0x0f1517, pcbTop: 0x161e21, gold: 0xc9a94f, chip: 0x090b0c, metal: 0x9faeaa,
  frost: 0xf1f4f3, pine: 0x1d4a3f, lichen: 0xc2d443, mist: 0xdfe6e3, slate: 0x6b7a72,
};

/* Where each part sits around the board, in degrees: 0 is in front of the reader,
   90 is the right-hand side, 180 the far side. Each part sits on the side of the board its pin
   is on, so no line has to cross the board to reach it. */
const SPOT = { green: -78, yellow: -52, red: -26, buzzer: 2, fan: 30, esp: 60, dht11: 105, dht22: 180, button: 250 };
const RING = { rx: 3.75, rz: 3.9 };
const RING_N = { rx: 2.45, rz: 3.10 };

/* Two of the photographs are cut out of a white studio backdrop that is still partly in the
   file: the fan's open blade gaps and the soft fringe around the buzzer are opaque white, which
   reads as a plate under the part. Those two are cleaned at load: near-white becomes transparent
   and the card is rebuilt from the cleaned alpha, so the part stands on the page with nothing
   behind it but its own contact shadow. */
const CLEAN_WHITE = { 'media/parts/fan5v.png': true, 'media/parts/buzzer.png': true };

/* The real component for each part, from the cut-out photographs already in the repository.
   `box` is the space the card may fill, in board units (the board is 3 units long, 53 mm).
   Sizes keep the parts in proportion to each other: the fan and the sensors are large, the
   buzzer and the switch are small. */
const ART = {
  dht22: { file: 'media/parts/dht22.png', box: [0.80, 2.05] },
  dht11: { file: 'media/parts/dht11.png', box: [0.76, 1.90] },
  esp: { file: 'media/parts/esp01s.png', box: [1.10, 1.04] },
  fan: { file: 'media/parts/fan5v.png', box: [1.40, 1.26] },
  buzzer: { file: 'media/parts/buzzer.png', box: [0.76, 0.96] },
  button: { file: 'media/parts/switch.png', box: [0.96, 0.92] },
};
/* The fan is driven through a MOSFET module: the pin lands on the driver, so the driver stands
   beside the fan as a second, smaller card. */
const SECOND = {
  fan: { file: 'media/parts/mosfet.png', box: [1.30, 1.22], at: [0.56, 0.42], scale: 0.56 },
};

const LED_COLOR = { green: 0x2fbf5a, yellow: 0xf2c018, red: 0xe8402c };

const pinXYZ = name => {
  let i = HEADER_L.indexOf(name), front = true;
  if (i < 0) { i = HEADER_R.indexOf(name); front = false; }
  if (i < 0) return null;
  const x = HDR.x0 + (i / 19) * (HDR.x1 - HDR.x0);
  return new THREE.Vector3(x, B.T + HDR.h, front ? HDR.z : -HDR.z);
};

const mat = (color, opts) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .82, metalness: .08 }, opts || {}));
const basic = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacity == null ? 1 : opacity });

/* A soft elliptical patch used for contact shadows and for the halo behind a lit part. */
function radialTexture(stops) {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  stops.forEach(([at, col]) => rg.addColorStop(at, col));
  g.fillStyle = rg;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* Draw a photograph on a canvas, drop its near-white backdrop, and crop what is left to the
   pixels that are still there. Returns a texture, or null if the canvas cannot be read. */
function stripWhite(img) {
  try {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const id = g.getImageData(0, 0, w, h);
    const d = id.data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], a = d[i + 3];
      if (!a) continue;
      const lo = Math.min(r, gg, b);
      // the backdrop is white: kill it, and fade the near-white fringe out with it
      if (lo >= 246) { d[i + 3] = 0; continue; }
      if (lo >= 228) d[i + 3] = Math.round(a * (246 - lo) / 18);
      if (d[i + 3] < 8) { d[i + 3] = 0; continue; }
      const x = p % w, y = (p - x) / w;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX < 0) return null;
    const pad = 2;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
    g.putImageData(id, 0, 0);
    const out = document.createElement('canvas');
    out.width = maxX - minX + 1; out.height = maxY - minY + 1;
    out.getContext('2d').drawImage(cv, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return new THREE.CanvasTexture(out);
  } catch (e) {
    return null;
  }
}

/* ================================================================== */
function mount(stage, model) {
  const canvas = stage.querySelector('.pm-canvas');
  const svg = stage.querySelector('.pm-leaders');
  const box = stage.querySelector('.pm-labels');
  const flat = stage.querySelector('.pm-2d');
  const twoD = () => {
    stage.classList.remove('pm-wide', 'pm-narrow');
    stage.classList.add('pm-flat');
    if (canvas) canvas.remove();
    if (svg) svg.remove();
    if (box) box.remove();
    if (flat) flat.hidden = false;
    return () => {};
  };

  /* ---------- a context, or the flat map ---------- */
  const gl = (() => {
    try {
      const probe = document.createElement('canvas');
      const g = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!g) return false;
      const lose = g.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return true;
    } catch (e) { return false; }
  })();
  if (!gl) return twoD();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    if (!renderer.getContext()) throw new Error('no context');
  } catch (e) { return twoD(); }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  const group = new THREE.Group();
  scene.add(group);
  scene.add(new THREE.AmbientLight(0xffffff, 2.4));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(3.5, 7, 5.5); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, .9); fill.position.set(-5, 4, -5); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, .6); rim.position.set(0, -3, -4); scene.add(rim);

  /* ---------- board ---------- */
  const mPcb = mat(C.pcb, { roughness: .7, metalness: .2 });
  const mTop = mat(C.pcbTop, { roughness: .55, metalness: .25 });
  const mGold = mat(C.gold, { roughness: .34, metalness: .85 });
  const mGoldOff = mat(C.gold, { roughness: .34, metalness: .85 });
  const mChip = mat(0x1c2528, { roughness: .5, metalness: .35 });
  const mMetal = mat(C.metal, { roughness: .38, metalness: .8 });
  const mGoldHot = mat(C.lichen, { roughness: .45, metalness: .35 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(B.L, B.T, B.W), mPcb);
  body.position.y = B.T / 2;
  group.add(body);

  const topFace = new THREE.Mesh(new THREE.BoxGeometry(B.L - 0.06, 0.012, B.W - 0.06), mTop);
  topFace.position.y = B.T + 0.006;
  group.add(topFace);
  const boardEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(B.L, B.T, B.W)), new THREE.LineBasicMaterial({ color: 0x46524f }));
  boardEdge.position.y = B.T / 2;
  group.add(boardEdge);

  // USB-C socket at the left end
  const usb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.42), mMetal);
  usb.position.set(-B.L / 2 - 0.10, 0.15, 0);
  group.add(usb);
  const usbMouth = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.10, 0.22), mat(0x2b3438));
  usbMouth.position.set(-B.L / 2 - 0.255, 0.15, 0);
  group.add(usbMouth);

  // the chip, with its pin rows drawn as a lighter rim
  const chip = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.48), mChip);
  chip.position.set(0.18, B.T + 0.031, 0);
  group.add(chip);
  const rimMesh = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.014, 0.58), mat(0x3a4448, { metalness: .6, roughness: .5 }));
  rimMesh.position.set(0.18, B.T + 0.008, 0);
  group.add(rimMesh);
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.006, 12), mat(0x5c6a66));
  dot.position.set(0.02, B.T + 0.059, -0.17);
  group.add(dot);

  // crystal, reset key, regulator: enough to read as the real board
  const xtal = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.05, 0.11), mMetal);
  xtal.position.set(-0.42, B.T + 0.03, 0.24); group.add(xtal);
  const btn = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.14), mat(0x22292b));
  btn.position.set(0.62, B.T + 0.035, -0.30); group.add(btn);
  const reg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.12), mat(0x1b2225));
  reg.position.set(-0.86, B.T + 0.028, -0.24); group.add(reg);

  // header bases
  [HDR.z, -HDR.z].forEach(z => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.84, HDR.base, 0.12), mat(0x0a0d0e, { roughness: .9 }));
    base.position.set(0, B.T + HDR.base / 2, z);
    group.add(base);
  });

  // every pin of both rows, one mesh each
  const hits = [];
  const pinMesh = {};
  const pinGeo = new THREE.BoxGeometry(0.055, HDR.h, 0.055);
  // a pin is a few pixels wide on screen: each one carries a larger invisible box to aim at
  const hitGeo = new THREE.BoxGeometry(0.13, HDR.h + 0.18, 0.13);
  const mHit = new THREE.MeshBasicMaterial({ visible: false });
  [HEADER_L, HEADER_R].forEach((row, r) => {
    row.forEach((name, i) => {
      const x = HDR.x0 + (i / 19) * (HDR.x1 - HDR.x0);
      const m = new THREE.Mesh(pinGeo, mGoldOff);
      m.position.set(x, B.T + HDR.base + HDR.h / 2, r === 0 ? HDR.z : -HDR.z);
      m.userData.pin = name;
      group.add(m);
      const md = model.find(x2 => x2.rows.some(w => w.pin === name));
      if (md) {
        pinMesh[name] = m;
        const h = new THREE.Mesh(hitGeo, mHit);
        h.position.copy(m.position);
        h.userData.pin = name;
        h.userData.mod = md.id;
        group.add(h);
        hits.push(h);
      }
    });
  });

  /* ---------- the ground the whole thing sits on ---------- */
  const shadowTex = radialTexture([
    [0, 'rgba(12,26,22,.62)'], [.38, 'rgba(12,26,22,.34)'],
    [.7, 'rgba(12,26,22,.10)'], [1, 'rgba(12,26,22,0)']
  ]);
  const glowTex = radialTexture([
    [0, 'rgba(194,212,67,.55)'], [.45, 'rgba(194,212,67,.26)'],
    [.78, 'rgba(194,212,67,.07)'], [1, 'rgba(194,212,67,0)']
  ]);
  const shadowMat = (opacity, scale) => new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, opacity, depthWrite: false
  });
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  const addShadow = (x, z, w, d, opacity) => {
    const m = new THREE.Mesh(shadowGeo, shadowMat(opacity));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.004, z);
    m.scale.set(w, d, 1);
    m.renderOrder = -1;
    group.add(m);
    return m;
  };
  addShadow(0.1, -0.08, 4.6, 2.6, .8);          // the board, lifted a little off the ground
  addShadow(-0.02, 0.02, 3.2, 1.9, .55);        // its contact patch

  /* ---------- the parts around it ---------- */
  const nodes = {};
  const loaders = new THREE.TextureLoader();
  const model2 = model.map((md, k) => md);

  /* A card: the photograph, cropped to its own transparency, standing on the ground and turned
     to face the reader. It is sized inside `box` at the photograph's own aspect, so nothing is
     stretched. */
  function card(file, boxSize, parent) {
    const g = new THREE.Group();
    parent.add(g);
    const material = new THREE.MeshBasicMaterial({
      transparent: true, alphaTest: .06, depthWrite: true, side: THREE.DoubleSide, toneMapped: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    mesh.userData.part = true;
    g.add(mesh);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: glowTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false
    }));
    glow.position.z = -0.03;
    g.add(glow);
    const out = { group: g, mesh, material, glow, w: 1, h: 1, box: boxSize, ready: false };
    pending += 1;
    loaders.load(file, tex => {
      if (disposed) return;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      const cleaned = CLEAN_WHITE[file] ? stripWhite(tex.image) : null;
      const src = cleaned || tex;
      if (cleaned) { cleaned.colorSpace = THREE.SRGBColorSpace; cleaned.anisotropy = tex.anisotropy; }
      material.map = src;
      material.needsUpdate = true;
      const ar = (src.image.width || 1) / (src.image.height || 1);
      let w = boxSize[0], h = w / ar;
      if (h > boxSize[1]) { h = boxSize[1]; w = h * ar; }
      out.w = w; out.h = h;
      mesh.scale.set(w, h, 1);
      mesh.position.y = h / 2;
      g.position.y = 0;
      glow.scale.set(w * 1.7, h * 1.35, 1);
      glow.position.y = h / 2;
      out.ready = true;
      geomDirty = true;
      /* The frame that would pick this up may never run: the map can be off screen while its
         photographs are still arriving. Refit as soon as the last card has a real size, so the
         framing is never built from a placeholder. */
      pending -= 1;
      if (pending <= 0 && !disposed) refresh();
      if (disposed) return;
    }, undefined, () => { out.failed = true; });
    return out;
  }

  /* The three lamps are drawn as domes: one photograph of six LEDs would misrepresent three. */
  function led(color, parent) {
    const g = new THREE.Group();
    parent.add(g);
    const bodyMat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: .9, roughness: .22, metalness: .05,
      transparent: true, opacity: .95
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.165, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2), bodyMat);
    dome.position.y = 0.30;
    g.add(dome);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.15, 0.13, 22), bodyMat);
    base.position.y = 0.235;
    g.add(base);
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.028, 22), mat(0xd6dad6, { metalness: .45, roughness: .45 }));
    flange.position.y = 0.175;
    g.add(flange);
    const legMat = mat(0xb9c0bb, { metalness: .8, roughness: .35 });
    [-0.06, 0.06].forEach(x => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6), legMat);
      leg.position.set(x, 0.09, 0.02);
      g.add(leg);
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: glowTex, color, transparent: true, opacity: .0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    }));
    glow.position.set(0, 0.32, 0.12);
    glow.scale.set(1.05, 1.05, 1);
    g.add(glow);
    return { group: g, mat: bodyMat, glow, w: 0.37, h: 0.47, ready: true, led: true };
  }

  let disposed = false;
  let geomDirty = true;
  let pending = 0;

  model.forEach(md => {
    const deg = SPOT[md.id] != null ? SPOT[md.id] : -180 + (model.indexOf(md) / model.length) * 360;
    const a = deg * Math.PI / 180;
    const g = new THREE.Group();
    g.userData.mod = md.id;
    group.add(g);

    const pieces = [];
    let anchorY = 0.4;
    if (LED_COLOR[md.id] != null) {
      const l = led(LED_COLOR[md.id], g);
      l.group.userData.mod = md.id;
      pieces.push(l);
      anchorY = 0.3;
    } else {
      const art = ART[md.id];
      if (art) {
        const c = card(art.file, art.box, g);
        c.mesh.userData.mod = md.id;
        pieces.push(c);
        const sec = SECOND[md.id];
        if (sec) {
          const s = card(sec.file, sec.box, g);
          s.mesh.userData.mod = md.id;
          s.mesh.userData.second = true;
          pieces.push(s);
          s.at = sec.at;
          s.scale = sec.scale;
        }
      }
    }
    // the second card is placed and sized once its photograph is in
    const placeSecond = () => {
      const s = pieces[1];
      if (!s || !s.ready || s.placed) return;
      s.placed = true;
      const [dx, dz] = s.at;
      s.group.position.set(dx, 0, dz);
      s.group.scale.setScalar(s.scale);
      s.group.position.y = 0;
    };
    const origGeom = () => { pieces.forEach(p => { if (p.at) placeSecond(); }); };
    nodes[md.id] = {
      group: g, pieces, md, deg, anchor: new THREE.Vector3(), base: 1, origGeom,
      shadow: null
    };
    anchorY = anchorY;
  });

  /* ---------- one curved arrow per used pin ---------- */
  const arrows = {};
  const tipGeo = new THREE.ConeGeometry(0.075, 0.2, 10);

  const arrowPath = (pin, node) => {
    const from = pinXYZ(pin);
    if (!from) return null;
    const to = node.anchor.clone();
    const dir = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const start = from.clone().add(new THREE.Vector3(0, 0.02, 0));
    /* A card turns to face the reader, so the line has to meet its silhouette edge, not a face
       that happens to point at the board. Measure the approach in the camera's own axes and land
       the arrowhead on whichever edge it reaches first, so the head stays in sight. */
    const piece = node.pieces[0];
    const pw = piece ? piece.w : .7, ph = piece ? piece.h : .5;
    const R = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const U = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const approach = new THREE.Vector3(from.x - to.x, from.y - ph * 0.5, from.z - to.z);
    const ax = approach.dot(R), ay = approach.dot(U);
    const centre = new THREE.Vector3(to.x, ph * 0.5, to.z);
    let end;
    if (Math.abs(ax) * (ph * 0.5) > Math.abs(ay) * (pw * 0.5)) {
      end = centre.clone().addScaledVector(R, Math.sign(ax) * (pw * 0.5 + 0.08));
    } else {
      end = centre.clone().addScaledVector(U, Math.sign(ay) * (ph * 0.5 + 0.08));
    }
    end.y = Math.max(0.14, end.y);
    const mid = start.clone().lerp(end, 0.5);
    mid.y += 0.50 + start.distanceTo(end) * 0.10;
    return { curve: new THREE.QuadraticBezierCurve3(start, mid, end) };
  };

  model.forEach(md => {
    md.rows.forEach(w => {
      const node = nodes[md.id];
      const p = arrowPath(w.pin, node);
      if (!p) return;
      const geo = new THREE.TubeGeometry(p.curve, 26, 0.019, 6, false);
      const m = basic(C.pine, 0.85);
      const mesh = new THREE.Mesh(geo, m);
      mesh.userData.pin = w.pin;
      mesh.userData.mod = md.id;
      group.add(mesh);
      const tip = new THREE.Mesh(tipGeo, m);
      tip.position.copy(p.curve.v2);
      tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.curve.getTangent(1).normalize());
      tip.userData.pin = w.pin;
      tip.userData.mod = md.id;
      group.add(tip);
      arrows[w.pin] = { mesh, tip, mat: m, md: md.id, pin: w.pin };
      hits.push(mesh, tip);
    });
  });

  /* ---------- labels ---------- */
  const labs = {};
  model.forEach(md => {
    const el = document.createElement('div');
    el.className = 'pm-lab';
    el.dataset.mod = md.id;
    el.innerHTML = `<b class="pm-name">${md.name}</b>` + md.rows.map(w =>
      `<span class="pm-row" data-pin="${w.pin}"><em>${w.pin}</em><i>${w.carries}</i></span>`).join('');
    box.append(el);
    labs[md.id] = el;
  });
  const colL = document.createElement('div');
  const colR = document.createElement('div');
  colL.className = 'pm-col pm-col-a';
  colR.className = 'pm-col pm-col-b';
  box.append(colL, colR);

  /* ---------- hit testing ---------- */
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  model.forEach(md => {
    nodes[md.id].pieces.forEach(p => { if (p.mesh) hits.push(p.mesh); });
  });

  let active = null;     // {pin, mod} or null
  let picked = null;     // what a click keeps
  let hover = null;

  const setActive = next => {
    active = next;
    stage.dataset.active = next ? (next.pin ? 'pin:' + next.pin : 'mod:' + next.mod) : '';
    box.classList.toggle('has-active', !!next);
    Object.entries(arrows).forEach(([pin, a]) => {
      const on = !next || (next.pin ? next.pin === pin : next.mod === a.md);
      a.mat.color.setHex(on && next ? C.lichen : C.pine);
      a.mat.opacity = next ? (on ? 1 : 0.08) : 0.85;
      a.mesh.scale.setScalar(on && next ? 1.25 : 1);
      a.tip.scale.setScalar(on && next ? 1.25 : 1);
    });
    Object.entries(pinMesh).forEach(([pin, m]) => {
      const on = next && (next.pin ? next.pin === pin : nodes[next.mod].md.rows.some(w => w.pin === pin));
      m.material = on ? mGoldHot : mGoldOff;
      m.scale.setScalar(on ? 1.5 : 1);
    });
    Object.entries(labs).forEach(([id, el]) => {
      const on = !next || (next.mod ? next.mod === id : next.pin && nodes[id].md.rows.some(w => w.pin === next.pin));
      el.classList.toggle('on', !!next && on);
      el.querySelectorAll('.pm-row').forEach(r => {
        const rp = r.dataset.pin;
        r.classList.toggle('on', !!next && (next.pin ? next.pin === rp : on));
      });
    });
    Object.entries(nodes).forEach(([id, n]) => {
      const on = next && (next.mod ? next.mod === id : nodes[id].md.rows.some(w => w.pin === next.pin));
      const dim = next && !on;
      n.pieces.forEach(p => {
        if (p.led) {
          p.mat.emissiveIntensity = on ? 1.9 : (dim ? .35 : .9);
          p.glow.material.opacity = on ? .95 : .28;
        } else {
          p.material.opacity = dim ? .34 : 1;
          p.glow.material.opacity = on ? .95 : 0;
        }
      });
      n.group.scale.setScalar(on ? 1.06 : 1);
    });
    dirty = true;
  };
  const pick = (x, y) => {
    const r = canvas.getBoundingClientRect();
    ptr.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(hits, false)[0];
    if (!hit) return null;
    const u = hit.object.userData;
    return { pin: u.pin || null, mod: u.mod || null };
  };

  let down = null;
  const onMove = e => {
    if (e.pointerType === 'touch') return;
    hover = pick(e.clientX, e.clientY);
    setActive(hover || picked || null);
    canvas.style.cursor = hover ? 'pointer' : 'default';
  };
  const onDown = e => { down = { x: e.clientX, y: e.clientY }; };
  const onUp = e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 10) return;
    const hit = pick(e.clientX, e.clientY);
    if (hit && picked && hit.pin === picked.pin && hit.mod === picked.mod) picked = null;
    else picked = hit;
    setActive(hover || picked || null);
  };
  const onLeave = () => { hover = null; setActive(picked || null); };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onLeave);

  // label hover and tap do the same as the pin itself
  const labEnter = e => {
    const row = e.target.closest('.pm-row');
    const lab = e.target.closest('.pm-lab');
    if (!lab) return;
    setActive(row ? { pin: row.dataset.pin, mod: lab.dataset.mod } : { mod: lab.dataset.mod });
  };
  const labLeave = e => { if (!e.relatedTarget || !e.relatedTarget.closest('.pm-labels')) setActive(picked || null); };
  const labClick = e => {
    const row = e.target.closest('.pm-row');
    const lab = e.target.closest('.pm-lab');
    if (!lab) return;
    const next = row ? { pin: row.dataset.pin, mod: lab.dataset.mod } : { mod: lab.dataset.mod };
    picked = picked && picked.pin === next.pin && picked.mod === next.mod ? null : next;
    setActive(picked);
  };
  box.addEventListener('pointerover', labEnter);
  box.addEventListener('pointerout', labLeave);
  box.addEventListener('click', labClick);

  /* ---------- layout: columns at wide widths, a grid below the board at narrow ones ---------- */
  let dirty = true, ringUsed = null;
  const W2 = () => canvas.clientWidth || stage.clientWidth;
  const H2 = () => canvas.clientHeight || 1;
  const fitPoints = [];

  /* At the narrow width the ring closes up: the radio is pushed a little further out so its card
     never touches the fan's. */
  const NUDGE_N = { esp: 1.14 };
  const placeRing = (rg, narrow) => {
    model.forEach(md => {
      const a = (SPOT[md.id] != null ? SPOT[md.id] : 0) * Math.PI / 180;
      const k = narrow && NUDGE_N[md.id] ? NUDGE_N[md.id] : 1;
      const x = rg.rx * k * Math.sin(a), z = rg.rz * k * Math.cos(a);
      nodes[md.id].group.position.set(x, 0, z);
      nodes[md.id].anchor.set(x, 0, z);
      if (!nodes[md.id].shadow) {
        const s = addShadow(x, z, 1, 1, .55);
        s.userData.part = md.id;
        nodes[md.id].shadow = s;
      }
      nodes[md.id].shadow.position.set(x, 0.005, z);
    });
  };

  /* Rebuild everything that depends on a card's size: the arrow ends, the shadows, the framing. */
  function refresh() {
    geomDirty = false;
    // if a card is still arriving, frame again on the next frame rather than never
    let allReady = true;
    model.forEach(md => nodes[md.id].pieces.forEach(pc => { if (!pc.ready) allReady = false; }));
    if (!allReady) geomDirty = true;
    model.forEach(md => {
      const n = nodes[md.id];
      const p = n.pieces[0];
      if (!p) return;
      if (n.origGeom) n.origGeom();
      const w = p.w * (n.pieces[1] && n.pieces[1].placed ? 1 : 1);
      if (n.shadow) {
        const sw = (n.pieces.length > 1 && n.pieces[1].placed ? Math.abs(n.pieces[1].group.position.x) + n.pieces[1].w * n.pieces[1].scale * .5 : w * .5) + w * .35;
        n.shadow.scale.set(sw * 1.5, Math.min(1.35, w * .95), 1);
      }
      n.anchor.y = Math.min(p.h * 0.55, 1.0);
    });
    lastW = -1;
    layout(true);
  }

  function rebuildArrows() {
    model.forEach(md => {
      md.rows.forEach(w => {
        const a = arrows[w.pin];
        if (!a) return;
        const path = arrowPath(w.pin, nodes[md.id]);
        if (!path) return;
        a.mesh.geometry.dispose();
        a.mesh.geometry = new THREE.TubeGeometry(path.curve, 26, 0.019, 6, false);
        a.tip.position.copy(path.curve.v2);
        a.tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), path.curve.getTangent(1).normalize());
      });
    });
  }

  let lastW = -1;
  function layout(force) {
    const sw = stage.clientWidth;
    if (!force && Math.abs(sw - lastW) < 2) return;
    lastW = sw;
    const narrow = sw < 940;
    const rg = narrow ? RING_N : RING;
    if (rg !== ringUsed) {
      ringUsed = rg;
      placeRing(rg, narrow);
      geomDirty = true;
    }
    stage.classList.toggle('pm-narrow', narrow);
    stage.classList.toggle('pm-wide', !narrow);
    box.classList.toggle('pm-labels-narrow', narrow);

    // framing: every card's own footprint, plus the board's ends
    const cw = W2(), ch = H2();
    camera.fov = narrow ? 26 : 32;
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    const el = narrow ? 0.52 : 0.52;
    const dirY = Math.tan(el);
    const colW = narrow ? 0 : Math.max(colL.getBoundingClientRect().width, colR.getBoundingClientRect().width);
    const fillX = narrow ? 0.95 : Math.max(0.34, (cw - 2 * colW) / cw) * 0.99;
    const fillY = narrow ? 0.86 : 0.94;
    const target = new THREE.Vector3(0, 0.42, 0);
    const dir = new THREE.Vector3(0, dirY, 1).normalize();

    fitPoints.length = 0;
    model.forEach(md => {
      const n = nodes[md.id];
      const p = n.pieces[0];
      const w = p ? p.w : .8, h = p ? p.h : .5;
      const gx = n.group.position.x, gz = n.group.position.z;
      [[-w / 2, 0], [w / 2, 0], [0, h]].forEach(([dx, y]) => {
        fitPoints.push(new THREE.Vector3(gx + dx, y, gz + 0.16));
        fitPoints.push(new THREE.Vector3(gx + dx, y, gz - 0.16));
      });
    });
    fitPoints.push(new THREE.Vector3(-B.L / 2 - 0.3, 0.1, 0.5), new THREE.Vector3(B.L / 2 + 0.2, 0.1, -0.5));

    const at = d => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      let mx = 0, my = 0;
      for (const p of fitPoints) {
        const v = p.clone().project(camera);
        mx = Math.max(mx, Math.abs(v.x));
        my = Math.max(my, Math.abs(v.y));
      }
      return Math.max(mx / fillX, my / fillY);
    };
    const fit = () => {
      let lo = 2.5, hi = 90;
      for (let i = 0; i < 26; i++) {
        const mid = (lo + hi) / 2;
        if (at(mid) > 1) lo = mid; else hi = mid;
      }
      at(hi);
      return hi;
    };
    /* The scene stands taller above the board than below it, so framing on a fixed point wastes
       half the height. Fit, measure what the frame actually holds, lift the target to the middle
       of that, and fit again. */
    let dist = fit();
    for (let pass = 0; pass < 3; pass++) {
      let mn = 1e9, mx = -1e9;
      for (const p of fitPoints) {
        const v = p.clone().project(camera);
        if (v.y < mn) mn = v.y;
        if (v.y > mx) mx = v.y;
      }
      const mid = (mn + mx) / 2;
      if (Math.abs(mid) < 0.004) break;
      target.y += mid * dist * Math.tan(camera.fov * Math.PI / 360);
      dist = fit();
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(cw, ch, false);

    // screen position of each part, used to order the columns
    const sc = {};
    Object.entries(nodes).forEach(([id, n]) => {
      const v = n.anchor.clone().setY(0.3).project(camera);
      sc[id] = { x: (v.x * .5 + .5) * cw, y: (-v.y * .5 + .5) * ch };
    });
    const left = [], right = [];
    Object.entries(sc).sort((a, b) => a[1].x - b[1].x).forEach(([id, p]) => {
      (p.x < cw / 2 ? left : right).push(id);
    });
    while (left.length - right.length > 1) right.push(left.pop());
    while (right.length - left.length > 1) left.push(right.shift());
    const byY = (a, b) => sc[a].y - sc[b].y, byX = (a, b) => sc[a].x - sc[b].x;
    left.sort(narrow ? byX : byY); right.sort(narrow ? byX : byY);
    colL.innerHTML = ''; colR.innerHTML = '';
    left.forEach(id => colL.append(labs[id]));
    right.forEach(id => colR.append(labs[id]));

    rebuildArrows();
    requestAnimationFrame(() => { leaders(); dirty = true; });
  }

  /* ---------- leader lines, from each label to its part ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const lines = {};
  const dots = {};
  model.forEach(md => {
    const p = document.createElementNS(NS, 'path');
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('r', '2.4');
    svg.append(p, c);
    lines[md.id] = p; dots[md.id] = c;
  });
  function leaders() {
    const sr = stage.getBoundingClientRect();
    const cw = W2(), ch = H2();
    svg.setAttribute('viewBox', `0 0 ${Math.max(1, sr.width)} ${Math.max(1, sr.height)}`);
    Object.entries(nodes).forEach(([id, n]) => {
      const el = labs[id];
      if (!el || !el.offsetParent) return;
      const lr = el.getBoundingClientRect();
      const a = n.anchor.clone();
      a.y = Math.min(n.pieces[0] ? n.pieces[0].h * 0.55 : 0.4, 1.0);
      const v = a.project(camera);
      const ax = (v.x * .5 + .5) * cw, ay = (-v.y * .5 + .5) * ch;
      const inA = colL.contains(el);
      let sx, sy;
      if (stage.classList.contains('pm-narrow')) { sx = lr.left - sr.left + lr.width / 2; sy = lr.top - sr.top - 3; }
      else if (inA) { sx = lr.right - sr.left + 5; sy = lr.top - sr.top + lr.height / 2; }
      else { sx = lr.left - sr.left - 5; sy = lr.top - sr.top + lr.height / 2; }
      const mx = sx + (ax - sx) * .45;
      const my = stage.classList.contains('pm-narrow') ? sy + (ay - sy) * .5 : sy;
      lines[id].setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ax.toFixed(1)} ${ay.toFixed(1)}`);
      dots[id].setAttribute('cx', ax.toFixed(1));
      dots[id].setAttribute('cy', ay.toFixed(1));
    });
  }

  /* ---------- frame loop ---------- */
  let raf = 0, live = true;
  const io = new IntersectionObserver(en => { live = en[0].isIntersecting; }, { rootMargin: '200px' });
  io.observe(stage);
  const ro = new ResizeObserver(() => { layout(false); });
  ro.observe(stage);
  const onLost = e => { e.preventDefault(); cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); twoD(); };
  canvas.addEventListener('webglcontextlost', onLost);

  const t0 = performance.now();
  const camDir = new THREE.Vector3();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!live || document.hidden) return;
    const t = (now - t0) / 1000;
    // the scene holds still while a path is picked out, so the part under the pointer stays there
    if (!reduce && !active) {
      group.rotation.y = Math.sin(t * 0.20) * 0.022;
      group.position.y = Math.sin(t * 0.44) * 0.008;
    }
    if (geomDirty) refresh();
    // each card stands upright and turns to face the reader
    camera.getWorldDirection(camDir);
    Object.values(nodes).forEach(n => {
      const g = n.group;
      const wx = g.position.x + group.position.x, wz = g.position.z + group.position.z;
      g.rotation.y = Math.atan2(camera.position.x - wx, camera.position.z - wz);
      if (n.shadow) n.shadow.position.set(g.position.x, 0.005, g.position.z);
    });
    renderer.render(scene, camera);
    if (!reduce || dirty) { leaders(); dirty = false; }
  }

  placeRing(RING, false);
  layout(true);
  setActive(null);
  raf = requestAnimationFrame(frame);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    io.disconnect(); ro.disconnect();
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('webglcontextlost', onLost);
    box.removeEventListener('pointerover', labEnter);
    box.removeEventListener('pointerout', labLeave);
    box.removeEventListener('click', labClick);
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    renderer.dispose();
  };
}

window.PinMap = { mount };
})();
