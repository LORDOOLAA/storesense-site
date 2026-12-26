'use strict';
/* StoreSense — the prototype in three dimensions.
   The overlay viewer. Every mesh comes from data/parts.js through js/parts-geometry.js, the same
   spec the .glb, .obj and still image are generated from. Labels are flat HTML laid over the
   canvas: two stacked columns beside the model on a wide screen, a grid under it on a narrow one,
   so no label can sit on top of another at any width.

   The render is a small studio: a gradient environment for reflections, a hemisphere fill, one
   shadow-casting key light, a shadow catcher and a soft contact shadow on the paper, ACES tone
   mapping and MSAA. Frames are drawn on demand — while the camera moves, while the model
   explodes, and while the pointer is down — so an idle viewer costs nothing. */
(() => {
const SPEC = window.STORESENSE_PARTS;
const G = window.PartsGeometry;
const THREE = window.THREE;
const TX = window.StoreSenseTextures;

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
const PAPER = 0xf1f4f3;

let built = null;
let gridFloor = null;   /* the studio floor grid, so layout() can keep its weight in frame */
let open = false, raf = 0, lastFocus = null;
let explodeTarget = 0, explodeValue = 0, tween = null;
/* a longer, flatter lens: the near parts stop swelling over the ones behind them,
   which is what made the fan read as if it sat in front of the front wall */
const FOV = 29;
let yaw = SPEC.camera.yaw * RAD, pitch = SPEC.camera.pitch * RAD;
let yawV = 0, pitchV = 0, zoom = 1, zoomTarget = 1;
let d0 = 100, d1 = 100, narrow = false;
let fps = 0, frames = 0, fpsT0 = 0;
let failed = false;
let needsRender = true;

const home = new THREE.Vector3().fromArray(SPEC.camera.target);
const target = home.clone();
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

/* ---------- textures ---------- */
function dataTexture(src, srgb) {
  const canvas = document.createElement('canvas');
  canvas.width = src.width; canvas.height = src.height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(src.width, src.height);
  img.data.set(src.data);
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/* ---------- materials ---------- */
function materialFor(spec, maps) {
  const m = spec || {};
  const common = {
    color: new THREE.Color(m.color || '#cccccc'),
    roughness: m.roughness == null ? 0.7 : m.roughness,
    metalness: m.metalness == null ? 0 : m.metalness,
    side: THREE.FrontSide
  };
  if (m.map && maps[m.map]) {
    common.map = maps[m.map];
    common.map.repeat.set(1, 1);
  }
  if (m.emissive) {
    common.emissive = new THREE.Color(m.emissive);
    common.emissiveIntensity = m.emissiveIntensity == null ? 0.4 : m.emissiveIntensity;
  }
  const needsPhysical = m.transmission > 0 || m.clearcoat > 0 || m.ior;
  let mat;
  if (needsPhysical) {
    mat = new THREE.MeshPhysicalMaterial(common);
    if (m.transmission) {
      mat.transmission = m.transmission;
      mat.thickness = m.thickness == null ? 0.4 : m.thickness;
      mat.ior = m.ior == null ? 1.5 : m.ior;
      mat.attenuationDistance = 60;
      mat.specularIntensity = 1;
    }
    if (m.clearcoat) {
      mat.clearcoat = m.clearcoat;
      mat.clearcoatRoughness = m.clearcoatRoughness == null ? 0.12 : m.clearcoatRoughness;
    }
  } else {
    mat = new THREE.MeshStandardMaterial(common);
  }
  if (m.transmission > 0) {
    mat.transmission = 0;
    mat.transparent = true;
    mat.opacity = m.opacity == null ? 0.2 : m.opacity;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
    mat.clearcoat = 1;
  } else if (m.opacity != null && m.opacity < 1) {
    mat.transparent = true;
    mat.opacity = m.opacity;
    /* a clear shell keeps its depth: without it the back faces of the box blend over the
       front ones in draw order and every moulded edge picks up a dotted seam */
    mat.depthWrite = !!m.fresnel;
    mat.side = THREE.DoubleSide;
  }
  if (m.fresnel && m.opacity != null && m.opacity < 1) {
    /* a clear moulded shell: the faces stay glassy and nearly invisible head-on, and the
       shader thickens the plastic towards the silhouette, the way a real wall catches light
       at a grazing angle. Base opacity stays low, so the tub never turns milky. */
    const amt = m.fresnel, pw = m.fresnelPow == null ? 2.2 : m.fresnelPow;
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\n\tfloat mvFres = 0.0;')
        .replace('#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\n\tmvFres = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), '
          + pw.toFixed(2) + ');')
        .replace('#include <dithering_fragment>',
          '#include <dithering_fragment>\n\tgl_FragColor.a = clamp(gl_FragColor.a + mvFres * '
          + amt.toFixed(2) + ', 0.0, 1.0);\n\tgl_FragColor.rgb += mvFres * 0.10;');
    };
    mat.customProgramCacheKey = () => 'mv-shell-' + amt + '-' + pw;
    mat.userData = { shell: true, baseOpacity: m.opacity };
  }
  mat.envMapIntensity = m.env == null ? 1 : m.env;
  mat.name = m.color;
  return mat;
}

/* ---------- build the scene ---------- */
function build() {
  if (!hasGL()) { fallback(); return; }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    if (!renderer.getContext()) throw new Error('no context');
  } catch (e) { fallback(); return; }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();

  /* a soft studio environment, generated here so nothing is fetched */
  if (TX && THREE.PMREMGenerator) {
    try {
      const src = TX.studio(256, 128);
      const tex = dataTexture(src, true);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromEquirectangular(tex);
      scene.environment = env.texture;
      pmrem.dispose();
      tex.dispose();
    } catch (e) { /* reflections are a bonus, not a requirement */ }
  }

  /* lights: a hemisphere fill, one key with shadows, a soft rim from behind */
  scene.add(new THREE.HemisphereLight(0xf8f9f7, 0xd5d1c7, 0.62));
  const key = new THREE.DirectionalLight(0xfffaf1, 3.1);
  key.position.set(40, 52, 44);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -34; key.shadow.camera.right = 34;
  key.shadow.camera.top = 34; key.shadow.camera.bottom = -34;
  key.shadow.camera.near = 1; key.shadow.camera.far = 190;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.05;
  key.shadow.radius = 3.5;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xeef3f4, 0.55);
  fill.position.set(-46, 22, 26);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.55);
  rim.position.set(-10, 26, -52);
  scene.add(rim);

  /* the paper: a shadow catcher plus a soft contact shadow, both on transparent canvas */
  const catcher = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.ShadowMaterial({ color: 0x2b2f2a, opacity: 0.16 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = -0.02;
  catcher.receiveShadow = true;
  scene.add(catcher);
  if (TX) {
    const tex = dataTexture(TX.contact(256), false);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 24),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.34, depthWrite: false })
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.set(0, -0.01, 0);
    scene.add(contact);
  }

  /* the Blender floor grid: a real plane in the scene, so it turns and tilts with the model
     the way a viewport floor does. Lines are drawn in the fragment shader with fwidth, so a
     line stays one pixel wide at any zoom, and the fine cells dissolve with distance instead
     of turning into moire. It is deliberately a shade off the backdrop, not a CAD grid. */
  const gridGeo = new THREE.PlaneGeometry(420, 420, 1, 1);
  const gridMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uLine: { value: new THREE.Color(0x3f6259) },
      uAxis: { value: new THREE.Color(0x2b4f46) },
      uCell: { value: 2.5 },
      uOpacity: { value: 0.115 },
      uFineStart: { value: 15.0 },
      uFineEnd: { value: 40.0 },
      uFadeStart: { value: 48.0 },
      uFadeEnd: { value: 112.0 }
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      uniform vec3 uLine;
      uniform vec3 uAxis;
      uniform float uCell, uOpacity, uFineStart, uFineEnd, uFadeStart, uFadeEnd;
      varying vec3 vWorld;
      float lines(vec2 p, float cell) {
        vec2 g = p / cell;
        vec2 w = max(fwidth(g), vec2(1e-5));
        vec2 f = abs(fract(g - 0.5) - 0.5) / w;
        return 1.0 - min(min(f.x, f.y), 1.0);
      }
      void main() {
        vec2 p = vWorld.xz;
        float d = length(p);
        float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, d);
        if (fade <= 0.001) discard;
        float fineFade = 1.0 - smoothstep(uFineStart, uFineEnd, d);
        float fine = lines(p, uCell) * fineFade;
        float major = lines(p, uCell * 5.0);
        vec2 w = max(fwidth(p), vec2(1e-5));
        vec2 a = abs(p) / w;
        float axis = 1.0 - min(min(a.x, a.y), 1.0);
        float alpha = (fine * 0.45 + major * 0.7 + axis * 0.95) * fade * uOpacity;
        if (alpha < 0.002) discard;
        vec3 col = mix(uLine, uAxis, clamp(axis, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
  gridFloor = new THREE.Mesh(gridGeo, gridMat);
  gridFloor.rotation.x = -Math.PI / 2;
  gridFloor.position.y = -0.05;
  gridFloor.renderOrder = -1;
  scene.add(gridFloor);

  const group = new THREE.Group();
  scene.add(group);

  const maps = {};
  if (TX) {
    maps.wood = dataTexture(TX.wood(512), true);
    maps.wood.anisotropy = renderer.capabilities.getMaxAnisotropy ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  }

  let triangles = 0;
  const shells = new Set();
  const parts = SPEC.parts.map(part => {
    const geo = G.build(part);
    const node = new THREE.Group();
    node.name = part.name;
    const meshes = geo.primitives.map(prim => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(prim.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(prim.normals, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(prim.uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(prim.indices, 1));
      geometry.computeBoundingSphere();
      const material = materialFor(prim.material, maps);
      if (prim.material && prim.material.uv) {
        /* wood grain scaled to the panel, not to the box */
        const s = 1 / prim.material.uv;
        const uv = geometry.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * s, uv.getY(i) * s);
        uv.needsUpdate = true;
      }
      if (material.userData && material.userData.shell) shells.add(material);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = !(material.transparent || (prim.material && prim.material.transmission > 0));
      /* a clear shell catches no shadow of its own: the shadow map on a thin transparent
         surface reads as a field of acne dots, and a glassy wall does not need it */
      mesh.receiveShadow = !material.transparent;
      triangles += prim.triangleCount;
      node.add(mesh);
      return mesh;
    });
    node.rotation.set((part.rot[0] || 0) * RAD, (part.rot[1] || 0) * RAD, (part.rot[2] || 0) * RAD);
    group.add(node);

    const dir = new THREE.Vector3().fromArray(part.explode || [0, 0, 0]);
    if (dir.lengthSq() > 0) dir.normalize();
    const at = new THREE.Vector3().fromArray(part.at);
    const centre = new THREE.Vector3().fromArray(geo.center).applyEuler(node.rotation);

    const corners = [];
    for (let i = 0; i < 8; i++) {
      corners.push(new THREE.Vector3(
        i & 1 ? geo.max[0] : geo.min[0],
        i & 2 ? geo.max[1] : geo.min[1],
        i & 4 ? geo.max[2] : geo.min[2]
      ).applyEuler(node.rotation));
    }
    let radius = 0;
    corners.forEach(c => { radius = Math.max(radius, c.distanceTo(centre)); });
    return { part, node, meshes, geo, dir, home: at, centre, corners, radius, dist: part.dist || 20 };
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

  built = { renderer, scene, camera: new THREE.PerspectiveCamera(FOV, 1, 0.5, 400), group, parts, triangles, maps, shells: [...shells] };
  applyExplode(0);
  layout();
}

/* ---------- explode ---------- */
function applyExplode(p) {
  explodeValue = p;
  if (!built) return;
  if (built.shells) {
    built.shells.forEach(m => {
      const b = m.userData.baseOpacity == null ? 0.12 : m.userData.baseOpacity;
      m.opacity = Math.min(0.34, b * (1 + 1.7 * p));
    });
  }
  built.parts.forEach(o => {
    o.node.position.copy(o.home).addScaledVector(o.dir, o.dist * p);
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
  tween = { from: explodeValue, to: explodeTarget, start: performance.now(), ms: 1100 };
  dirty();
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
  const camera = built.camera;
  const dir = direction();
  const points = [];
  built.parts.forEach(o => {
    const base = o.home.clone().addScaledVector(o.dir, o.dist * p);
    o.corners.forEach(c => points.push(c.clone().add(base)));
  });
  const mxm = narrow ? 0.975 : 0.86, mym = narrow ? 0.94 : 0.82;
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
    return Math.max(mx / mxm, my / mym);
  };
  let lo = 4, hi = 400;
  for (let i = 0; i < 26; i++) {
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
  d0 = fitDistance(0, w / h) * (narrow ? 1.06 : 1.10);
  /* the floor grid keeps the same weight in frame at any width: the cell size and the
     distance fade are tied to how far the camera had to pull back, so a narrow screen
     does not turn the floor into a denser, darker grid than a wide one */
  if (gridFloor) {
    const u = gridFloor.material.uniforms, k = d0 / 58;
    u.uCell.value = 2.5 * k;
    u.uFineStart.value = 15 * k;
    u.uFineEnd.value = 40 * k;
    u.uFadeStart.value = 48 * k;
    u.uFadeEnd.value = 112 * k;
    u.uOpacity.value = narrow ? 0.10 : 0.115;
  }
  d1 = fitDistance(1, w / h);
  assignSides();
  dirty();
}

/* Which column a label lives in, chosen from where its part sits in the opening view. */
function assignSides() {
  if (!built) return;
  const w = el.view.clientWidth, h = el.view.clientHeight;
  const camera = new THREE.PerspectiveCamera(FOV, w / h, 0.5, 400);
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
  if (narrow) {
    /* two columns below the model: keep each column on its own side of the build, so the
       leaders run up their own side instead of crossing the whole frame */
    const inter = [];
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      if (left[i]) inter.push(left[i]);
      if (right[i]) inter.push(right[i]);
    }
    inter.forEach(r => el.labels.append(r.o.label));
  } else {
    colA.textContent = ''; colB.textContent = '';
    left.forEach(r => colA.append(r.o.label));
    right.forEach(r => colB.append(r.o.label));
  }
}

/* ---------- labels and leaders ---------- */
function dirty() {
  needsRender = true;
  if (open && !raf) loop();
}

function paint() {
  if (!built || failed) return;
  const sr = el.stage.getBoundingClientRect();
  const cr = el.canvas.getBoundingClientRect();
  const ox = cr.left - sr.left, oy = cr.top - sr.top;
  const w = cr.width, h = cr.height;
  el.leaders.setAttribute('viewBox', `0 0 ${Math.max(1, sr.width)} ${Math.max(1, sr.height)}`);

  built.parts.forEach(o => {
    const world = o.node.position.clone().add(o.centre);
    const s = project(world, built.camera, w, h);
    const ax = ox + s.x, ay = oy + s.y;
    const lab = o.label;
    if (!lab.offsetParent) { o.line.setAttribute('d', ''); o.dot.setAttribute('r', '0'); return; }
    const lr = lab.getBoundingClientRect();
    let sx, sy;
    if (narrow) {
      /* leave the label straight above its own part, clamped inside the chip, so the leader
         is short and steep instead of swinging across the frame from the column centre */
      const ax0 = ax - sr.left;
      sx = Math.min(lr.right - sr.left - 9, Math.max(lr.left - sr.left + 9, ax0));
      sy = lr.top - sr.top - 4;
    } else if (colA.contains(lab)) {
      sx = lr.right - sr.left + 7;
      sy = lr.top - sr.top + lr.height / 2;
    } else {
      sx = lr.left - sr.left - 7;
      sy = lr.top - sr.top + lr.height / 2;
    }
    const mx = narrow ? sx : sx + (ax - sx) * .55;
    const my = narrow ? sy + (ay - sy) * .42 : sy;
    o.line.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ax.toFixed(1)} ${ay.toFixed(1)}`);
    o.dot.setAttribute('cx', ax.toFixed(1));
    o.dot.setAttribute('cy', ay.toFixed(1));
    o.dot.setAttribute('r', narrow ? '1.9' : '2.2');
    o.line.style.strokeWidth = narrow ? '0.85px' : '';
    o.line.style.opacity = narrow ? '.8' : '';
  });
}

/* ---------- frame loop ---------- */
function loop() {
  raf = 0;
  if (!built || !open || document.hidden) return;
  const now = performance.now();
  const soft = !reduce();
  let moving = false;

  if (tween) {
    const t = Math.min(1, (now - tween.start) / tween.ms);
    const e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    applyExplode(tween.from + (tween.to - tween.from) * e);
    if (t >= 1) { applyExplode(tween.to); tween = null; }
    moving = true;
  }

  /* orbit damping, and a smoothed zoom */
  if (soft && (Math.abs(yawV) > 1e-4 || Math.abs(pitchV) > 1e-4)) {
    yaw += yawV; pitch += pitchV;
    yawV *= 0.90; pitchV *= 0.90;
    pitch = Math.min(1.28, Math.max(-0.12, pitch));
    moving = true;
  } else if (!soft) { yawV = pitchV = 0; }
  if (Math.abs(zoom - zoomTarget) > 1e-4) {
    zoom += (zoomTarget - zoom) * (soft ? 0.18 : 1);
    if (Math.abs(zoom - zoomTarget) < 1e-4) zoom = zoomTarget;
    moving = true;
  }

  if (!needsRender && !moving) { raf = 0; return; }
  needsRender = false;

  const cam = built.camera;
  const dist = (d0 + (d1 - d0) * explodeValue) * zoom;
  cam.position.copy(target).addScaledVector(direction(), dist);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  built.renderer.render(built.scene, cam);
  paint();

  frames++;
  if (now - fpsT0 > 400) { fps = frames * 1000 / (now - fpsT0); frames = 0; fpsT0 = now; }
  raf = requestAnimationFrame(loop);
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
    if (built) { fpsT0 = performance.now(); frames = 0; dirty(); }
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
  dragged = 0; yawV = pitchV = 0;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
    zoomStart = zoomTarget;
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
    if (pinchStart > 0) zoomTarget = Math.min(3.2, Math.max(.45, zoomStart * (pinchStart / Math.max(1, d))));
  } else {
    yaw -= dx * 0.0055;
    pitch = Math.min(1.28, Math.max(-0.12, pitch + dy * 0.0055));
    yawV = -dx * 0.0016; pitchV = dy * 0.0012;
    assignSides();
  }
  dirty();
}
function onUp(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStart = 0;
}
function onWheel(e) {
  e.preventDefault();
  zoomTarget = Math.min(3.2, Math.max(.45, zoomTarget * Math.exp(-e.deltaY * 0.0011)));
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
  if (e.key === 'ArrowLeft') { yaw += 0.07; assignSides(); dirty(); e.preventDefault(); }
  if (e.key === 'ArrowRight') { yaw -= 0.07; assignSides(); dirty(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { pitch = Math.min(1.28, pitch + 0.05); dirty(); e.preventDefault(); }
  if (e.key === 'ArrowDown') { pitch = Math.max(-0.12, pitch - 0.05); dirty(); e.preventDefault(); }
  if (e.key === '+' || e.key === '=') { zoomTarget = Math.min(3.2, zoomTarget * 1.12); dirty(); e.preventDefault(); }
  if (e.key === '-' || e.key === '_') { zoomTarget = Math.max(.45, zoomTarget / 1.12); dirty(); e.preventDefault(); }
  if (e.key === ' ' || e.key === 'Enter') {
    if (document.activeElement === el.explodeBtn) return;
    e.preventDefault(); setExplode(explodeTarget < 0.5);
  }
}, true);

new ResizeObserver(() => { if (open) layout(); }).observe(el.stage);

/* ---------- a framed close-up, used by the build's own verification ---------- */
function focus(partId, opts) {
  if (!built) return false;
  const o = partId ? built.parts.find(p => p.part.id === partId) : null;
  if (!o) {
    target.copy(home);
    zoomTarget = 1;
    zoom = reduce() ? 1 : zoom;
    assignSides();
    dirty();
    return true;
  }
  target.copy(o.home).add(o.centre);
  const d = (o.radius * 1.9) / Math.tan((built.camera.fov * RAD) / 2);
  zoomTarget = Math.min(3.2, Math.max(.45, d / d0));
  if (opts && opts.zoom) zoomTarget = Math.min(3.2, Math.max(.45, zoomTarget * opts.zoom));
  if (reduce()) zoom = zoomTarget;
  assignSides();
  dirty();
  return true;
}

/* used by the stills and the verification step: centre the camera on the exploded spread
   and fit it, so the parts fill the frame instead of drifting into one corner */
function frameExploded() {
  if (!built) return false;
  const c = new THREE.Vector3();
  built.parts.forEach(o => c.add(o.node.position.clone().add(o.centre)));
  c.divideScalar(Math.max(1, built.parts.length));
  target.copy(c);
  d0 = fitDistance(explodeValue, built.camera.aspect);
  d1 = d0;
  zoomTarget = 1; zoom = reduce() ? 1 : zoom;
  assignSides();
  dirty();
  return true;
}

function view(opts) {
  if (!built) return false;
  if (opts && opts.yaw != null) yaw = opts.yaw * RAD;
  if (opts && opts.pitch != null) pitch = Math.min(1.28, Math.max(-0.12, opts.pitch * RAD));
  if (opts && opts.zoom != null) { zoomTarget = opts.zoom; if (reduce()) zoom = zoomTarget; }
  yawV = pitchV = 0;
  assignSides();
  dirty();
  return true;
}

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
  focus: (id, opts) => focus(id, opts),
  view: opts => view(opts),
  frameExploded: () => frameExploded(),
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
    triangles: built ? built.triangles : 0,
    calls: built ? built.renderer.info.render.calls : 0,
    zoom: +zoom.toFixed(3),
    stage: [el.stage.clientWidth, el.stage.clientHeight],
    canvas: [el.canvas.clientWidth, el.canvas.clientHeight]
  })
};
})();
