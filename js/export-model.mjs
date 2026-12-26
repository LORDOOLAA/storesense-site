/* StoreSense — model exporter.
   Reads data/parts.js and js/parts-geometry.js and writes the downloadable model files:

     media/model/storesense-prototype.glb   glTF 2.0 binary, one named object per part
     media/model/storesense-prototype.obj   SketchUp-friendly, world coordinates
     media/model/storesense-prototype.mtl   materials for the .obj

   Run from the repository root:  node js/export-model.mjs
   Pass --dump <file> to also write the geometry as JSON, which the still-image renderer uses. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(root, 'data/parts.js'), 'utf8'), sandbox, { filename: 'data/parts.js' });
vm.runInContext(readFileSync(join(root, 'js/parts-geometry.js'), 'utf8'), sandbox, { filename: 'js/parts-geometry.js' });
const spec = sandbox.window.STORESENSE_PARTS;
const G = sandbox.window.PartsGeometry;
if (!spec || !G) throw new Error('the part spec or the geometry builder did not load');

const outDir = join(root, 'media/model');
mkdirSync(outDir, { recursive: true });

/* ---------- colour ---------- */
const srgbToLinear = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function rgba(hex) {
  const h = hex.replace('#', '');
  const v = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return [srgbToLinear(v[0]), srgbToLinear(v[1]), srgbToLinear(v[2]), 1];
}

const built = G.buildAll(spec);
let tris = 0;
built.forEach(b => { tris += b.geometry.triangleCount; });

/* ================================================================
   glTF 2.0 binary
   ================================================================ */
const chunks = [];         /* {bytes: Buffer} written into the single BIN chunk */
const bufferViews = [];
const accessors = [];
let binLength = 0;

function addBufferView(bytes, target) {
  const pad = (4 - (binLength % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); binLength += pad; }
  const view = { buffer: 0, byteOffset: binLength, byteLength: bytes.length };
  if (target) view.target = target;
  chunks.push(bytes);
  binLength += bytes.length;
  bufferViews.push(view);
  return bufferViews.length - 1;
}
function addAccessor(view, componentType, count, type, minMax) {
  const acc = { bufferView: view, componentType, count, type };
  if (minMax) { acc.min = minMax.min; acc.max = minMax.max; }
  accessors.push(acc);
  return accessors.length - 1;
}

const meshes = [], nodes = [], materials = [];

built.forEach(({ part, geometry }) => {
  const pos = Buffer.from(geometry.positions.buffer, geometry.positions.byteOffset, geometry.positions.byteLength);
  const nor = Buffer.from(geometry.normals.buffer, geometry.normals.byteOffset, geometry.normals.byteLength);
  const ind = Buffer.from(geometry.indices.buffer, geometry.indices.byteOffset, geometry.indices.byteLength);

  const pv = addBufferView(pos, 34962);
  const nv = addBufferView(nor, 34962);
  const iv = addBufferView(ind, 34963);

  const posAcc = addAccessor(pv, 5126, geometry.vertexCount, 'VEC3', { min: geometry.min, max: geometry.max });
  const norAcc = addAccessor(nv, 5126, geometry.vertexCount, 'VEC3');
  const indAcc = addAccessor(iv, 5125, geometry.indices.length, 'SCALAR');

  const opacity = part.opacity == null ? 1 : part.opacity;
  const material = {
    name: part.name,
    doubleSided: opacity < 1,
    pbrMetallicRoughness: {
      baseColorFactor: rgba(part.color).map((v, i) => (i === 3 ? opacity : v)),
      metallicFactor: part.metalness == null ? 0 : part.metalness,
      roughnessFactor: part.roughness == null ? 0.8 : part.roughness
    }
  };
  if (opacity < 1) material.alphaMode = 'BLEND';
  materials.push(material);
  const matIndex = materials.length - 1;

  meshes.push({ name: part.name, primitives: [{ attributes: { POSITION: posAcc, NORMAL: norAcc }, indices: indAcc, material: matIndex, mode: 4 }] });

  const node = { name: part.name, mesh: meshes.length - 1, translation: part.at.slice() };
  const q = G.quaternion(part.rot);
  if (q[0] || q[1] || q[2] || Math.abs(q[3] - 1) > 1e-9) node.rotation = q;
  nodes.push(node);
});

const binBuffer = Buffer.concat(chunks);
const gltf = {
  asset: { version: '2.0', generator: 'StoreSense parts export (data/parts.js)' },
  scene: 0,
  scenes: [{ name: spec.name, nodes: nodes.map((_, i) => i) }],
  nodes, meshes, materials, accessors, bufferViews,
  buffers: [{ byteLength: binBuffer.length }]
};

let json = Buffer.from(JSON.stringify(gltf), 'utf8');
if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - (json.length % 4), 0x20)]);
const total = 12 + 8 + json.length + 8 + binBuffer.length;
const glb = Buffer.alloc(total);
let o = 0;
glb.writeUInt32LE(0x46546c67, o); o += 4;      /* 'glTF' */
glb.writeUInt32LE(2, o); o += 4;
glb.writeUInt32LE(total, o); o += 4;
glb.writeUInt32LE(json.length, o); o += 4;
glb.writeUInt32LE(0x4e4f534a, o); o += 4;      /* 'JSON' */
json.copy(glb, o); o += json.length;
glb.writeUInt32LE(binBuffer.length, o); o += 4;
glb.writeUInt32LE(0x004e4942, o); o += 4;      /* 'BIN\0' */
binBuffer.copy(glb, o);
writeFileSync(join(outDir, 'storesense-prototype.glb'), glb);

/* ================================================================
   OBJ + MTL, world coordinates
   ================================================================ */
const obj = ['# StoreSense prototype, generated from data/parts.js', '# units: centimetres', 'mtllib storesense-prototype.mtl'];
const mtl = ['# StoreSense prototype materials, generated from data/parts.js'];
let base = 1;

built.forEach(({ part, geometry }) => {
  const rot = part.rot || [0, 0, 0];
  obj.push(`o ${part.name.replace(/\s+/g, '_')}`, `g ${part.id}`);
  const p = geometry.positions;
  for (let i = 0; i < p.length; i += 3) {
    const v = G.rotatePoint(rot, [p[i], p[i + 1], p[i + 2]]);
    obj.push(`v ${(v[0] + part.at[0]).toFixed(4)} ${(v[1] + part.at[1]).toFixed(4)} ${(v[2] + part.at[2]).toFixed(4)}`);
  }
  const n = geometry.normals;
  for (let i = 0; i < n.length; i += 3) {
    const v = G.rotatePoint(rot, [n[i], n[i + 1], n[i + 2]]);
    obj.push(`vn ${v[0].toFixed(4)} ${v[1].toFixed(4)} ${v[2].toFixed(4)}`);
  }
  obj.push(`usemtl m_${part.id}`);
  const ind = geometry.indices;
  for (let i = 0; i < ind.length; i += 3) {
    const a = ind[i] + base, b = ind[i + 1] + base, c = ind[i + 2] + base;
    obj.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
  }
  base += geometry.vertexCount;

  const col = rgba(part.color);
  mtl.push('', `newmtl m_${part.id}`, `Kd ${col[0].toFixed(4)} ${col[1].toFixed(4)} ${col[2].toFixed(4)}`,
    'Ka 0.0000 0.0000 0.0000', `Ks 0.1200 0.1200 0.1200`, `Ns ${Math.round((1 - (part.roughness == null ? 0.8 : part.roughness)) * 400)}`,
    `d ${(part.opacity == null ? 1 : part.opacity).toFixed(3)}`, 'illum 2');
});
writeFileSync(join(outDir, 'storesense-prototype.obj'), obj.join('\n') + '\n');
writeFileSync(join(outDir, 'storesense-prototype.mtl'), mtl.join('\n') + '\n');

/* ---------- optional geometry dump, for the still renderer ---------- */
const dumpAt = process.argv.indexOf('--dump');
if (dumpAt > 0 && process.argv[dumpAt + 1]) {
  const dump = built.map(({ part, geometry }) => {
    const rot = part.rot || [0, 0, 0];
    const world = new Array(geometry.positions.length);
    for (let i = 0; i < geometry.positions.length; i += 3) {
      const v = G.rotatePoint(rot, [geometry.positions[i], geometry.positions[i + 1], geometry.positions[i + 2]]);
      world[i] = +(v[0] + part.at[0]).toFixed(4);
      world[i + 1] = +(v[1] + part.at[1]).toFixed(4);
      world[i + 2] = +(v[2] + part.at[2]).toFixed(4);
    }
    return { id: part.id, name: part.name, color: part.color, opacity: part.opacity == null ? 1 : part.opacity, positions: world, indices: Array.from(geometry.indices) };
  });
  writeFileSync(process.argv[dumpAt + 1], JSON.stringify({ camera: spec.camera, parts: dump }));
}

console.log(`parts ${built.length}`);
console.log(`triangles ${tris}`);
console.log(`glb ${glb.length} bytes`);
console.log(`obj ${obj.length} lines`);
