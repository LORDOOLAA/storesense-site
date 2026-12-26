'use strict';
/* StoreSense — the pin map in three dimensions.
   The board and the parts it talks to are modelled here. Every label is flat HTML laid over
   the canvas, so it stays crisp at any width and is placed where it cannot overlap or overflow. */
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

/* Where each part sits around the board, in degrees: 0 is in front of the viewer,
   90 is the right-hand side, 180 the far side. */
/* Each part sits on the side of the board its pin is on, so no line has to cross the board
   to reach it: the pins of the front row reach the front parts, the back row the back parts. */
const SPOT = { green: -78, yellow: -52, red: -26, buzzer: 2, fan: 30, esp: 60, dht11: 105, dht22: 180, button: 250 };
const RING = { rx: 3.0, rz: 2.32 };
const RING_N = { rx: 2.72, rz: 2.3 };

const pinXYZ = name => {
  let i = HEADER_L.indexOf(name), front = true;
  if (i < 0) { i = HEADER_R.indexOf(name); front = false; }
  if (i < 0) return null;
  const x = HDR.x0 + (i / 19) * (HDR.x1 - HDR.x0);
  return new THREE.Vector3(x, B.T + HDR.h, front ? HDR.z : -HDR.z);
};

const mat = (color, opts) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .82, metalness: .08 }, opts || {}));
const basic = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacity == null ? 1 : opacity });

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
  scene.add(new THREE.AmbientLight(0xffffff, 2.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(3.5, 7, 5.5); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 1.0); fill.position.set(-5, 4, -5); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, .7); rim.position.set(0, -3, -4); scene.add(rim);

  /* ---------- board ---------- */
  const mPcb = mat(C.pcb, { roughness: .7, metalness: .2 });
  const mTop = mat(C.pcbTop, { roughness: .55, metalness: .25 });
  const mGold = mat(C.gold, { roughness: .34, metalness: .85 });
  const mGoldOff = mat(C.gold, { roughness: .34, metalness: .85 });
  const mChip = mat(0x1c2528, { roughness: .5, metalness: .35 });
  const mMetal = mat(C.metal, { roughness: .38, metalness: .8 });
  const mGoldHot = mat(C.lichen, { roughness: .45, metalness: .35 });
  const mNodeHot = mat(0xffffff, { roughness: .95, metalness: 0 });
  const mEdge = new THREE.LineBasicMaterial({ color: C.pine, transparent: true, opacity: .85 });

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

  /* ---------- the parts around it ---------- */
  const mNode = mat(C.frost, { roughness: .95, metalness: 0 });
  const mNodeTop = mat(C.pine, { roughness: .8 });
  const nodes = {};
  const anchors = {};
  const order = Object.keys(SPOT);

  /* The nine parts come from data/parts.js through js/parts-geometry.js, the same spec the
     three-dimensional model and its .glb are built from, so the two views cannot diverge.
     Each one is scaled to sit inside the ring and centred on its own middle. */
  const SPEC = window.STORESENSE_PARTS, PG = window.PartsGeometry;
  const SPEC_ID = { green: 'led-green', yellow: 'led-yellow', red: 'led-red', buzzer: 'buzzer', fan: 'fan', esp: 'esp01s', dht11: 'dht11', dht22: 'dht22', button: 'button' };

  function partObject(id, target) {
    const part = SPEC && SPEC.parts.find(p => p.id === SPEC_ID[id]);
    if (!part || !PG) return null;
    const geo = PG.build(part);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(geo.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(geo.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(geo.indices, 1));
    geometry.translate(-geo.center[0], -geo.center[1], -geo.center[2]);
    const opacity = part.opacity == null ? 1 : part.opacity;
    const material = mat(part.color, {
      roughness: part.roughness == null ? .8 : part.roughness,
      metalness: part.metalness == null ? 0 : part.metalness,
      transparent: opacity < 1,
      opacity
    });
    const mesh = new THREE.Mesh(geometry, material);
    const size = Math.max(geo.max[0] - geo.min[0], geo.max[1] - geo.min[1], geo.max[2] - geo.min[2]) || 1;
    const s = target / size;
    mesh.scale.setScalar(s);
    return { mesh, height: (geo.max[1] - geo.min[1]) * s, base: s };
  }

  model.forEach((md, k) => {
    const deg = SPOT[md.id] != null ? SPOT[md.id] : -180 + (k / model.length) * 360;
    const a = deg * Math.PI / 180;
    const x = RING.rx * Math.sin(a), z = RING.rz * Math.cos(a);
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(-x, -z) * 0.55;

    const target = md.rows.length > 1 ? 0.8 : 0.7;
    const obj = partObject(md.id, target);
    const shell = obj ? obj.mesh : new THREE.Mesh(new THREE.BoxGeometry(target, 0.34, 0.46), mNode);
    shell.position.y = obj ? obj.height / 2 : 0.17;
    shell.userData.mod = md.id;
    g.add(shell);

    group.add(g);
    nodes[md.id] = { group: g, shell, md, deg, base: obj ? obj.base : 1 };
    anchors[md.id] = new THREE.Vector3(x, obj ? Math.min(0.6, obj.height) : 0.4, z);
  });

  /* ---------- one curved arrow per used pin ---------- */
  const arrows = {};
  const tipGeo = new THREE.ConeGeometry(0.075, 0.2, 10);
  model.forEach(md => {
    md.rows.forEach(w => {
      const from = pinXYZ(w.pin);
      if (!from) return;
      const node = nodes[md.id];
      const to = anchors[md.id].clone();
      // start just above the pin, end on the near face of the part
      const start = from.clone().add(new THREE.Vector3(0, 0.02, 0));
      const flat = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize();
      const end = to.clone().addScaledVector(flat, -0.42).setY(0.44);
      const mid = start.clone().lerp(end, 0.5);
      mid.y += 0.9 + start.distanceTo(end) * 0.14;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const geo = new THREE.TubeGeometry(curve, 26, 0.019, 6, false);
      const m = basic(C.pine, 0.9);
      const mesh = new THREE.Mesh(geo, m);
      mesh.userData.pin = w.pin;
      mesh.userData.mod = md.id;
      group.add(mesh);

      const tan = curve.getTangent(1).normalize();
      const tip = new THREE.Mesh(tipGeo, m);
      tip.position.copy(end);
      tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      tip.userData.pin = w.pin;
      tip.userData.mod = md.id;
      group.add(tip);

      arrows[w.pin] = { mesh, tip, mat: m, md: md.id };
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
  model.forEach(md => { hits.push(nodes[md.id].shell); });
  Object.values(arrows).forEach(a => { hits.push(a.mesh, a.tip); });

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
      a.mat.opacity = next ? (on ? 1 : 0.09) : 0.9;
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
      const m = n.shell.material;
      if (m && m.emissive) {
        m.emissive.setHex(on ? C.lichen : 0x000000);
        m.emissiveIntensity = on ? .5 : 0;
      }
      n.shell.scale.setScalar(n.base * (on ? 1.12 : 1));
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
  let down = null;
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
  Object.values(anchors).forEach(a => {
    fitPoints.push(a.clone());
    fitPoints.push(new THREE.Vector3(a.x * 1.19, 0.6, a.z * 1.2));
  });
  fitPoints.push(new THREE.Vector3(-B.L / 2 - 0.3, 0.1, 0.5), new THREE.Vector3(B.L / 2 + 0.2, 0.1, -0.5));

  let lastW = -1;
  function layout(force) {
    const sw = stage.clientWidth;
    if (!force && Math.abs(sw - lastW) < 2) return;
    lastW = sw;
    const narrow = sw < 940;
    const rg = narrow ? RING_N : RING;
    if (rg !== ringUsed) {
      ringUsed = rg;
      model.forEach(md => {
        const a = (SPOT[md.id] != null ? SPOT[md.id] : 0) * Math.PI / 180;
        const x = rg.rx * Math.sin(a), z = rg.rz * Math.cos(a);
        nodes[md.id].group.position.set(x, 0, z);
        anchors[md.id].set(x, 0.4, z);
      });
      Object.entries(arrows).forEach(([pin, a]) => {
        const from = pinXYZ(pin); if (!from) return;
        const to = anchors[a.md].clone();
        const start = from.clone().add(new THREE.Vector3(0, 0.02, 0));
        const flat = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize();
        const end = to.clone().addScaledVector(flat, -0.42).setY(0.44);
        const mid = start.clone().lerp(end, 0.5);
        mid.y += 0.9 + start.distanceTo(end) * 0.14;
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        a.mesh.geometry.dispose();
        a.mesh.geometry = new THREE.TubeGeometry(curve, 26, 0.019, 6, false);
        const tan = curve.getTangent(1).normalize();
        a.tip.position.copy(end);
        a.tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      });
      fitPoints.length = 0;
      Object.values(anchors).forEach(an => {
        fitPoints.push(an.clone());
        fitPoints.push(new THREE.Vector3(an.x * 1.19, 0.6, an.z * 1.2));
      });
      fitPoints.push(new THREE.Vector3(-B.L / 2 - 0.3, 0.1, 0.5), new THREE.Vector3(B.L / 2 + 0.2, 0.1, -0.5));
    }
    stage.classList.toggle('pm-narrow', narrow);
    stage.classList.toggle('pm-wide', !narrow);
    box.classList.toggle('pm-labels-narrow', narrow);

    // columns, ordered by where each part lands on screen
    const cw = W2(), ch = H2();
    camera.aspect = cw / ch;
    // the camera leans over just enough for the ring to fill the frame it is given
    const rg2 = narrow ? RING_N : RING;
    const el = Math.asin(Math.min(0.9, Math.max(0.5, (ch / cw) * (rg2.rx / rg2.rz))));
    const dirY = Math.tan(el);
    const colW = narrow ? 0 : Math.max(colL.getBoundingClientRect().width, colR.getBoundingClientRect().width);
    const fillX = narrow ? 0.9 : Math.max(0.34, (cw - 2 * colW) / cw) * 0.94;
    const fillY = narrow ? 0.86 : 0.9;
    const target = new THREE.Vector3(0, 0.3, 0);
    const dir = new THREE.Vector3(0, dirY, 1).normalize();
    // closest camera that still holds the whole ring inside the frame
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
    let lo = 2.5, hi = 60;
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid) > 1) lo = mid; else hi = mid;
    }
    at(hi);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(cw, ch, false);

    // screen position of each part, used to order and to anchor the leader lines
    const sc = {};
    Object.entries(anchors).forEach(([id, a]) => {
      const v = a.clone().project(camera);
      sc[id] = { x: (v.x * .5 + .5) * cw, y: (-v.y * .5 + .5) * ch };
    });
    const left = [], right = [];
    Object.entries(sc).sort((a, b) => a[1].x - b[1].x).forEach(([id, p], i, arr) => {
      // the two parts nearest the middle go to whichever column has room
      (p.x < cw / 2 ? left : right).push(id);
    });
    while (left.length - right.length > 1) right.push(left.pop());
    while (right.length - left.length > 1) left.push(right.shift());
    const byY = (a, b) => sc[a].y - sc[b].y, byX = (a, b) => sc[a].x - sc[b].x;
    left.sort(narrow ? byX : byY); right.sort(narrow ? byX : byY);
    colL.innerHTML = ''; colR.innerHTML = '';
    left.forEach(id => colL.append(labs[id]));
    right.forEach(id => colR.append(labs[id]));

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
    Object.entries(anchors).forEach(([id, a]) => {
      const el = labs[id];
      if (!el || !el.offsetParent) return;
      const lr = el.getBoundingClientRect();
      const v = a.clone().project(camera);
      const ax = (v.x * .5 + .5) * cw, ay = (-v.y * .5 + .5) * ch;
      const inA = colL.contains(el);
      let sx, sy;
      if (stage.classList.contains('pm-narrow')) { sx = lr.left - sr.left + lr.width / 2; sy = lr.top - sr.top - 3; }
      else if (inA) { sx = lr.right - sr.left + 5; sy = lr.top - sr.top + lr.height / 2; }
      else { sx = lr.left - sr.left - 5; sy = lr.top - sr.top + lr.height / 2; }
      const mx = inA ? sx + (ax - sx) * .45 : sx + (ax - sx) * .45;
      const my = stage.classList.contains('pm-narrow') ? sy + (ay - sy) * .5 : sy;
      lines[id].setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ax.toFixed(1)} ${ay.toFixed(1)}`);
      dots[id].setAttribute('cx', ax.toFixed(1));
      dots[id].setAttribute('cy', ay.toFixed(1));
    });
  }

  /* ---------- frame loop ---------- */
  let raf = 0, last = 0, live = true;
  const io = new IntersectionObserver(en => { live = en[0].isIntersecting; }, { rootMargin: '200px' });
  io.observe(stage);
  const ro = new ResizeObserver(() => { layout(false); });
  ro.observe(stage);
  const onLost = e => { e.preventDefault(); cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); twoD(); };
  canvas.addEventListener('webglcontextlost', onLost);

  const t0 = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!live || document.hidden) { last = now; return; }
    const t = (now - t0) / 1000;
    // the scene holds still while a path is picked out, so the part under the pointer stays there
    if (!reduce && !active) {
      group.rotation.y = Math.sin(t * 0.24) * 0.038;
      group.position.y = Math.sin(t * 0.44) * 0.01;
    }
    renderer.render(scene, camera);
    if (!reduce || dirty) { leaders(); dirty = false; }
  }

  layout(true);
  setActive(null);
  raf = requestAnimationFrame(frame);

  return () => {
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
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    renderer.dispose();
  };
}

window.PinMap = { mount };
})();
