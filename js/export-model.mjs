/* StoreSense — model exporter.
   Reads data/parts.js, js/parts-geometry.js and js/textures.js and writes the downloadable
   model files:

     media/model/storesense-prototype.glb   glTF 2.0 binary, one named node per part
     media/model/storesense-prototype.obj   SketchUp-friendly, world coordinates
     media/model/storesense-prototype.mtl   materials for the .obj
     media/model/wood.png                   the grain map the .mtl points at

   Run from the repository root:  node js/export-model.mjs */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { window: {}, console };
vm.createContext(sandbox);
for (const file of ['data/parts.js', 'js/parts-geometry.js', 'js/textures.js']) {
  vm.runInContext(readFileSync(join(root, file), 'utf8'), sandbox, { filename: file });
}
const spec = sandbox.window.STORESENSE_PARTS;
const G = sandbox.window.PartsGeometry;
const TX = sandbox.window.StoreSenseTextures;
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

/* ---------- a minimal PNG writer, for the wood map ---------- */
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function png(src) {
  const { width, height, data } = src;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const built = G.buildAll(spec);
let tris = 0, verts = 0;
built.forEach(b => { tris += b.geometry.triangleCount; verts += b.geometry.vertexCount; });

/* ---------- glTF 2.0 binary ---------- */
const chunks = [];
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

/* one image, the wood grain, embedded as a PNG */
const images = [], textures = [], samplers = [];
let woodTextureIndex = -1;
if (TX) {
  const wood = TX.wood(512);
  writeFileSync(join(outDir, 'wood.png'), png(wood));
  const view = addBufferView(png(wood));
  images.push({ name: 'wood', mimeType: 'image/png', bufferView: view });
  samplers.push({ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 });
  textures.push({ sampler: 0, source: 0 });
  woodTextureIndex = 0;
}

const meshes = [], nodes = [], materials = [];
const materialIndex = new Map();

built.forEach(({ part, geometry }) => {
  const primitives = [];
  geometry.primitives.forEach(prim => {
    const m = prim.material || {};
    let matIndex = materialIndex.get(m);
    if (matIndex == null) {
      const opacity = m.opacity == null ? 1 : m.opacity;
      /* a clear shell gets its sheen from a shader in the viewer, which a plain glTF material
         cannot carry; the export lifts its alpha so the tub still reads in Blender or SketchUp */
      const alpha = m.fresnel && m.shellOpacity != null ? m.shellOpacity : opacity;
      const base = rgba(m.color || '#cccccc');
      const material = {
        name: `m_${materials.length}_${(m.color || 'cccccc').replace('#', '')}`,
        pbrMetallicRoughness: {
          baseColorFactor: [base[0], base[1], base[2], alpha],
          metallicFactor: m.metalness == null ? 0 : m.metalness,
          roughnessFactor: m.roughness == null ? 0.8 : m.roughness
        }
      };
      if (m.map === 'wood' && woodTextureIndex >= 0) {
        material.pbrMetallicRoughness.baseColorTexture = { index: woodTextureIndex };
        /* the texture carries the grain; the factor keeps the tint the panel had in the viewer */
        material.pbrMetallicRoughness.baseColorFactor = [base[0], base[1], base[2], alpha];
      }
      if (m.emissive) {
        const e = rgba(m.emissive);
        material.emissiveFactor = [e[0], e[1], e[2]];
      }
      if (alpha < 1) { material.alphaMode = 'BLEND'; material.doubleSided = true; }
      if (m.transmission > 0) { material.alphaMode = 'BLEND'; material.doubleSided = true; }
      materials.push(material);
      matIndex = materials.length - 1;
      materialIndex.set(m, matIndex);
    }

    const pos = Buffer.from(prim.positions.buffer, prim.positions.byteOffset, prim.positions.byteLength);
    const nor = Buffer.from(prim.normals.buffer, prim.normals.byteOffset, prim.normals.byteLength);
    const uvs = Buffer.from(prim.uvs.buffer, prim.uvs.byteOffset, prim.uvs.byteLength);
    const ind = Buffer.from(prim.indices.buffer, prim.indices.byteOffset, prim.indices.byteLength);
    const scale = m.uv ? 1 / m.uv : 1;
    if (scale !== 1) {
      for (let i = 0; i + 8 <= uvs.length; i += 8) {
        uvs.writeFloatLE(uvs.readFloatLE(i) * scale, i);
        uvs.writeFloatLE(uvs.readFloatLE(i + 4) * scale, i + 4);
      }
    }

    const pv = addBufferView(pos, 34962);
    const nv = addBufferView(nor, 34962);
    const hasMap = m.map === 'wood' && woodTextureIndex >= 0;
    const uvView = hasMap ? addBufferView(uvs, 34962) : -1;
    const iv = addBufferView(ind, 34963);

    const pmin = [Infinity, Infinity, Infinity], pmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < prim.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = prim.positions[i + k];
        if (v < pmin[k]) pmin[k] = v;
        if (v > pmax[k]) pmax[k] = v;
      }
    }
    const posAcc = addAccessor(pv, 5126, prim.vertexCount, 'VEC3', { min: pmin, max: pmax });
    const norAcc = addAccessor(nv, 5126, prim.vertexCount, 'VEC3');
    const uvAcc = hasMap ? addAccessor(uvView, 5126, prim.vertexCount, 'VEC2') : -1;
    const indAcc = addAccessor(iv, 5125, prim.indices.length, 'SCALAR');
    const attributes = { POSITION: posAcc, NORMAL: norAcc };
    if (hasMap) attributes.TEXCOORD_0 = uvAcc;

    primitives.push({ attributes, indices: indAcc, material: matIndex, mode: 4 });
  });

  meshes.push({ name: part.name, primitives });
  const node = { name: part.name, mesh: meshes.length - 1 };
  if (part.at.some(v => v !== 0)) node.translation = part.at.slice();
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
if (images.length) { gltf.images = images; gltf.textures = textures; gltf.samplers = samplers; }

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

/* ---------- OBJ + MTL, world coordinates ---------- */
const obj = ['# StoreSense prototype, generated from data/parts.js', '# units: centimetres',
  'mtllib storesense-prototype.mtl'];
const mtl = ['# StoreSense prototype materials, generated from data/parts.js'];
const named = new Map();
let base = 1;

built.forEach(({ part, geometry }) => {
  const rot = part.rot || [0, 0, 0];
  obj.push(`o ${part.name.replace(/\s+/g, '_')}`);
  geometry.primitives.forEach((prim, pi) => {
    const m = prim.material || {};
    let name = named.get(m);
    if (!name) {
      name = `m_${named.size}_${(m.color || 'cccccc').replace('#', '')}`;
      named.set(m, name);
      const col = rgba(m.color || '#cccccc');
      const lines = ['', `newmtl ${name}`, `Kd ${col[0].toFixed(4)} ${col[1].toFixed(4)} ${col[2].toFixed(4)}`,
        'Ka 0.0000 0.0000 0.0000', 'Ks 0.1200 0.1200 0.1200',
        `Ns ${Math.round((1 - (m.roughness == null ? 0.8 : m.roughness)) * 400)}`,
        `d ${(m.fresnel && m.shellOpacity != null ? m.shellOpacity : (m.opacity == null ? 1 : m.opacity)).toFixed(3)}`, 'illum 2'];
      if (m.map === 'wood') lines.push('map_Kd wood.png');
      mtl.push(...lines);
    }
    obj.push(`g ${part.id}${geometry.primitives.length > 1 ? '_' + pi : ''}`, `usemtl ${name}`);
    const p = prim.positions;
    for (let i = 0; i < p.length; i += 3) {
      const v = G.rotatePoint(rot, [p[i], p[i + 1], p[i + 2]]);
      obj.push(`v ${(v[0] + part.at[0]).toFixed(4)} ${(v[1] + part.at[1]).toFixed(4)} ${(v[2] + part.at[2]).toFixed(4)}`);
    }
    const n = prim.normals;
    for (let i = 0; i < n.length; i += 3) {
      const v = G.rotatePoint(rot, [n[i], n[i + 1], n[i + 2]]);
      obj.push(`vn ${v[0].toFixed(4)} ${v[1].toFixed(4)} ${v[2].toFixed(4)}`);
    }
    const ind = prim.indices;
    for (let i = 0; i < ind.length; i += 3) {
      const a = ind[i] + base, b = ind[i + 1] + base, c = ind[i + 2] + base;
      obj.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
    }
    base += prim.vertexCount;
  });
});
writeFileSync(join(outDir, 'storesense-prototype.obj'), obj.join('\n') + '\n');
writeFileSync(join(outDir, 'storesense-prototype.mtl'), mtl.join('\n') + '\n');

console.log(`parts ${built.length}`);
console.log(`triangles ${tris}`);
console.log(`vertices ${verts}`);
console.log(`glb ${glb.length} bytes`);
console.log(`obj ${obj.length} lines`);
