/* StoreSense — geometry from the part spec.
   Turns one entry of data/parts.js into plain vertex arrays: no library, no DOM, no three.js.
   The viewer wraps these arrays in a BufferGeometry, js/export-model.mjs writes them into the
   .glb and .obj, and the still image is rendered from the same arrays, so all four agree. */
(function (global) {
  'use strict';

  const D2R = Math.PI / 180;

  function mul(a, b) {
    const o = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
    return o;
  }
  function euler(rx, ry, rz) {
    const cx = Math.cos(rx * D2R), sx = Math.sin(rx * D2R);
    const cy = Math.cos(ry * D2R), sy = Math.sin(ry * D2R);
    const cz = Math.cos(rz * D2R), sz = Math.sin(rz * D2R);
    const X = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
    const Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
    const Z = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
    return mul(Z, mul(Y, X));           /* x first, then y, then z */
  }
  const apply = (m, p) => [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2],
    m[3] * p[0] + m[4] * p[1] + m[5] * p[2],
    m[6] * p[0] + m[7] * p[1] + m[8] * p[2]
  ];

  function build(part) {
    const pos = [], nor = [], idx = [];
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];

    const push = (p, n) => {
      pos.push(p[0], p[1], p[2]);
      nor.push(n[0], n[1], n[2]);
      for (let k = 0; k < 3; k++) {
        if (p[k] < min[k]) min[k] = p[k];
        if (p[k] > max[k]) max[k] = p[k];
      }
      return pos.length / 3 - 1;
    };
    const quad = (a, b, c, d, n) => {
      const ia = push(a, n), ib = push(b, n), ic = push(c, n), id = push(d, n);
      idx.push(ia, ib, ic, ia, ic, id);
    };

    (part.pieces || []).forEach(piece => {
      const rot = euler.apply(null, piece.rot || [0, 0, 0]);

      if (piece.shape === 'box') {
        const [w, h, d] = piece.size, x = w / 2, y = h / 2, z = d / 2;
        const at = piece.at || [0, 0, 0];
        const P = p => apply(rot, p).map((v, i) => v + at[i]);
        const N = n => apply(rot, n);
        quad(P([-x, -y, z]), P([x, -y, z]), P([x, y, z]), P([-x, y, z]), N([0, 0, 1]));
        quad(P([x, -y, -z]), P([-x, -y, -z]), P([-x, y, -z]), P([x, y, -z]), N([0, 0, -1]));
        quad(P([x, -y, z]), P([x, -y, -z]), P([x, y, -z]), P([x, y, z]), N([1, 0, 0]));
        quad(P([-x, -y, -z]), P([-x, -y, z]), P([-x, y, z]), P([-x, y, -z]), N([-1, 0, 0]));
        quad(P([-x, y, z]), P([x, y, z]), P([x, y, -z]), P([-x, y, -z]), N([0, 1, 0]));
        quad(P([-x, -y, -z]), P([x, -y, -z]), P([x, -y, z]), P([-x, -y, z]), N([0, -1, 0]));
        return;
      }

      if (piece.shape === 'cyl') {
        const [r, h, seg] = piece.size, n = seg || 18;
        const at = piece.at || [0, 0, 0];
        const P = p => apply(rot, p).map((v, i) => v + at[i]);
        const N = v => apply(rot, v);
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const n0 = N([c0, 0, s0]), n1 = N([c1, 0, s1]);
          const b0 = P([r * c0, -h / 2, r * s0]), b1 = P([r * c1, -h / 2, r * s1]);
          const t0 = P([r * c0, h / 2, r * s0]), t1 = P([r * c1, h / 2, r * s1]);
          const i0 = push(b0, n0), i1 = push(b1, n1), i2 = push(t1, n1), i3 = push(t0, n0);
          idx.push(i0, i1, i2, i0, i2, i3);
        }
        const up = N([0, 1, 0]), dn = N([0, -1, 0]);
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
          const p0 = P([r * Math.cos(a0), h / 2, r * Math.sin(a0)]);
          const p1 = P([r * Math.cos(a1), h / 2, r * Math.sin(a1)]);
          const q0 = P([r * Math.cos(a0), -h / 2, r * Math.sin(a0)]);
          const q1 = P([r * Math.cos(a1), -h / 2, r * Math.sin(a1)]);
          let a = push(P([0, h / 2, 0]), up), b = push(p0, up), c = push(p1, up);
          idx.push(a, b, c);
          a = push(P([0, -h / 2, 0]), dn); b = push(q1, dn); c = push(q0, dn);
          idx.push(a, b, c);
        }
        return;
      }

      if (piece.shape === 'wire') {
        const r = piece.r || 0.1, n = 8;
        const from = piece.from, to = piece.to;
        const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
        const len = Math.hypot(d[0], d[1], d[2]) || 1;
        const w = [d[0] / len, d[1] / len, d[2] / len];
        /* two axes across the wire */
        const ref = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        const u = [w[1] * ref[2] - w[2] * ref[1], w[2] * ref[0] - w[0] * ref[2], w[0] * ref[1] - w[1] * ref[0]];
        const ul = Math.hypot(u[0], u[1], u[2]);
        for (let k = 0; k < 3; k++) u[k] /= ul;
        const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
        const ring = [];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          const nn = [u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa];
          ring.push({
            n: nn,
            a: [from[0] + nn[0] * r, from[1] + nn[1] * r, from[2] + nn[2] * r],
            b: [to[0] + nn[0] * r, to[1] + nn[1] * r, to[2] + nn[2] * r]
          });
        }
        for (let i = 0; i < n; i++) {
          const A = ring[i], B = ring[(i + 1) % n];
          const i0 = push(A.a, A.n), i1 = push(B.a, B.n), i2 = push(B.b, B.n), i3 = push(A.b, A.n);
          idx.push(i0, i1, i2, i0, i2, i3);
        }
        /* ends, so a cable is closed */
        for (let i = 0; i < n; i++) {
          const A = ring[i], B = ring[(i + 1) % n];
          let a = push(from, [-w[0], -w[1], -w[2]]), b = push(A.a, [-w[0], -w[1], -w[2]]), c = push(B.a, [-w[0], -w[1], -w[2]]);
          idx.push(a, b, c);
          a = push(to, w); b = push(B.b, w); c = push(A.b, w);
          idx.push(a, b, c);
        }
        return;
      }

      throw new Error('unknown shape in part ' + part.id + ': ' + piece.shape);
    });

    return {
      positions: new Float32Array(pos),
      normals: new Float32Array(nor),
      indices: new Uint32Array(idx),
      vertexCount: pos.length / 3,
      triangleCount: idx.length / 3,
      min, max,
      center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
    };
  }

  function buildAll(spec) {
    return spec.parts.map(part => ({ part, geometry: build(part) }));
  }

  /* The same rotation the geometry uses, as a quaternion, for the glTF node. */
  function quaternion(rot) {
    const m = euler.apply(null, rot || [0, 0, 0]);
    const t = m[0] + m[4] + m[8];
    let x, y, z, w;
    if (t > 0) {
      const s = Math.sqrt(t + 1) * 2;
      w = 0.25 * s; x = (m[7] - m[5]) / s; y = (m[2] - m[6]) / s; z = (m[3] - m[1]) / s;
    } else if (m[0] > m[4] && m[0] > m[8]) {
      const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2;
      w = (m[7] - m[5]) / s; x = 0.25 * s; y = (m[1] + m[3]) / s; z = (m[2] + m[6]) / s;
    } else if (m[4] > m[8]) {
      const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2;
      w = (m[2] - m[6]) / s; x = (m[1] + m[3]) / s; y = 0.25 * s; z = (m[5] + m[7]) / s;
    } else {
      const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
      w = (m[3] - m[1]) / s; x = (m[2] + m[6]) / s; y = (m[5] + m[7]) / s; z = 0.25 * s;
    }
    return [x, y, z, w];
  }

  function rotatePoint(rot, p) {
    return apply(euler.apply(null, rot || [0, 0, 0]), p);
  }

  const API = { build, buildAll, quaternion, rotatePoint, euler };
  global.PartsGeometry = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
