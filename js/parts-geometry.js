/* StoreSense — geometry from the part spec.
   Turns one entry of data/parts.js into plain vertex arrays: no library, no DOM, no three.js.
   The viewer wraps these arrays in a BufferGeometry, js/export-model.mjs writes them into the
   .glb and .obj, and the still image is rendered from the same arrays, so all four agree.

   A part is built from pieces. Each piece names a material, and every piece that shares a
   material is merged into one primitive, so a part can be black plastic, brass and steel at
   once while still being a single named object in the viewer and in the .glb.

   Shapes:
     rbox    a box with rounded edges            size, r, seg
     lathe   a profile of revolution             profile [[r, y], ...]
     cyl     a cylinder or a cone                r, h, r2, seg
     tube    a hollow cylinder                   ro, ri, h
     sphere  a sphere                            r
     plate   a flat plate, round or with a bore  size, thick, hole, r
     sweep   a tube along a spline               path, r, seg
     blade   a fan blade, twisted and cambered   r0, r1, chord, pitch, sweep
   Every piece takes at:[x,y,z] and rot:[rx,ry,rz] (degrees, x then y then z). */
(function (global) {
  'use strict';

  const D2R = Math.PI / 180;
  const TAU = Math.PI * 2;

  /* ---------- small vector / matrix helpers ---------- */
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
  const norm = v => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  /* ---------- the vertex sink ---------- */
  function makeGroup(material) {
    return { material, pos: [], nor: [], uv: [], idx: [], count: 0 };
  }
  function vert(g, p, n, uv) {
    g.pos.push(p[0], p[1], p[2]);
    g.nor.push(n[0], n[1], n[2]);
    g.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
    return g.count++;
  }
  function tri(g, a, b, c) { g.idx.push(a, b, c); }
  function quad(g, a, b, c, d) { g.idx.push(a, b, c, a, c, d); }

  /* A piece's placement: local point and normal into part space. */
  function frame(piece) {
    const m = euler.apply(null, piece.rot || [0, 0, 0]);
    const at = piece.at || [0, 0, 0];
    return {
      p: v => {
        const q = apply(m, v);
        return [q[0] + at[0], q[1] + at[1], q[2] + at[2]];
      },
      n: v => apply(m, v)
    };
  }

  /* ---------- rbox: a box with rounded edges ---------- */
  function roundedBox(g, piece, xf) {
    const size = piece.size;
    const hw = size[0] / 2, hh = size[1] / 2, hd = size[2] / 2;
    let r = piece.r == null ? Math.min(hw, hh, hd) * 0.12 : piece.r;
    r = Math.max(0.0005, Math.min(r, Math.min(hw, hh, hd) * 0.999));
    const seg = Math.max(1, piece.seg == null ? 3 : piece.seg);
    const uvs = piece.uv || 1;
    const half = [hw, hh, hd];
    const inner = [hw - r, hh - r, hd - r];

    /* the six flat faces */
    for (let axis = 0; axis < 3; axis++) {
      const a = (axis + 1) % 3, b = (axis + 2) % 3;
      for (let s = -1; s <= 1; s += 2) {
        const n = [0, 0, 0]; n[axis] = s;
        const c = [0, 0, 0]; c[axis] = s * half[axis];
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        /* the grain runs along the longer edge of the panel */
        const ua = size[b] > size[a] ? b : a, ub = ua === a ? b : a;
        const idx = corners.map(([sa, sb]) => {
          const p = [0, 0, 0];
          p[axis] = c[axis]; p[a] = sa * inner[a]; p[b] = sb * inner[b];
          return vert(g, xf.p(p), xf.n(n), [p[ua] / uvs, p[ub] / uvs]);
        });
        if (s > 0) quad(g, idx[0], idx[1], idx[2], idx[3]);
        else quad(g, idx[3], idx[2], idx[1], idx[0]);
      }
    }

    /* the twelve edge fillets */
    for (let cAxis = 0; cAxis < 3; cAxis++) {
      const a = (cAxis + 1) % 3, b = (cAxis + 2) % 3;
      for (let sa = -1; sa <= 1; sa += 2) {
        for (let sb = -1; sb <= 1; sb += 2) {
          const rows = [];
          for (let e = 0; e <= seg; e++) {
            const phi = (e / seg) * Math.PI / 2;
            const da = sa * Math.cos(phi), db = sb * Math.sin(phi);
            const row = [];
            for (let k = -1; k <= 1; k += 2) {
              const p = [0, 0, 0];
              p[a] = sa * inner[a] + r * da;
              p[b] = sb * inner[b] + r * db;
              p[cAxis] = k * inner[cAxis];
              const n = [0, 0, 0]; n[a] = da; n[b] = db;
              row.push(vert(g, xf.p(p), xf.n(n), [(p[a] + p[b]) / uvs, p[cAxis] / uvs]));
            }
            rows.push(row);
          }
          const flip = sa * sb < 0;
          for (let e = 0; e < seg; e++) {
            const A = rows[e], B = rows[e + 1];
            /* the (a,b,c) triple is cyclic, so the winding only flips with the corner sign */
            if (flip) quad(g, A[1], B[1], B[0], A[0]);
            else quad(g, A[0], B[0], B[1], A[1]);
          }
        }
      }
    }

    /* the eight corner patches */
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          const centre = [sx * inner[0], sy * inner[1], sz * inner[2]];
          const rows = [];
          for (let u = 0; u <= seg; u++) {
            const th = (u / seg) * Math.PI / 2;
            const row = [];
            for (let v = 0; v <= seg; v++) {
              const ph = (v / seg) * Math.PI / 2;
              const d = [sx * Math.cos(th) * Math.cos(ph), sy * Math.sin(th) * Math.cos(ph), sz * Math.sin(ph)];
              const p = [centre[0] + r * d[0], centre[1] + r * d[1], centre[2] + r * d[2]];
              row.push(vert(g, xf.p(p), xf.n(d), [(p[0] + p[1]) / uvs, (p[1] + p[2]) / uvs]));
            }
            rows.push(row);
          }
          const flip = sx * sy * sz < 0;
          for (let u = 0; u < seg; u++) {
            for (let v = 0; v < seg; v++) {
              const A = rows[u][v], B = rows[u + 1][v], C = rows[u + 1][v + 1], D = rows[u][v + 1];
              if (flip) quad(g, A, D, C, B); else quad(g, A, B, C, D);
            }
          }
        }
      }
    }
  }

  /* ---------- lathe: a profile of revolution ---------- */
  /* profile points are [radius, height]; `sharp` on a point forces a crease there. */
  function lathe(g, piece, xf) {
    const prof = piece.profile;
    const seg = Math.max(3, piece.seg == null ? 24 : piece.seg);
    const a0 = (piece.a0 == null ? 0 : piece.a0) * D2R;
    const a1 = (piece.a1 == null ? 360 : piece.a1) * D2R;
    const closed = !!piece.closed;
    const uvs = piece.uv || 1;
    const full = Math.abs(a1 - a0 - TAU) < 1e-6;
    const steps = Math.max(2, Math.round(seg * Math.abs(a1 - a0) / TAU));

    /* segment normals in profile space */
    const n = prof.length;
    const segNorm = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = prof[i], p1 = prof[(i + 1) % n];
      const dr = p1[0] - p0[0], dy = p1[1] - p0[1];
      const l = Math.hypot(dr, dy) || 1;
      segNorm.push([dy / l, -dr / l]);
    }
    const pointNormals = [];
    for (let i = 0; i < n; i++) {
      const prev = closed ? segNorm[(i - 1 + segNorm.length) % segNorm.length] : (i > 0 ? segNorm[i - 1] : null);
      const next = closed ? segNorm[i % segNorm.length] : (i < segNorm.length ? segNorm[i] : null);
      let list;
      if (!prev) list = [next];
      else if (!next) list = [prev];
      else {
        const c = prev[0] * next[0] + prev[1] * next[1];
        list = (c > Math.cos(38 * D2R)) ? [[prev[0] + next[0], prev[1] + next[1]]] : [prev, next];
      }
      pointNormals.push(list.map(v => {
        const l = Math.hypot(v[0], v[1]) || 1;
        return [v[0] / l, v[1] / l];
      }));
    }

    const ringIndex = (i, side, k) => {
      const p = prof[i];
      const nrm = pointNormals[i][side == null ? 0 : side];
      const ang = a0 + (a1 - a0) * (k / steps);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const pos = [p[0] * ca, p[1], p[0] * sa];
      const nn = [nrm[0] * ca, nrm[1], nrm[0] * sa];
      return vert(g, xf.p(pos), xf.n(nn), [(k / steps) * (piece.uRepeat || 1), p[1] / uvs]);
    };

    const rows = [];
    for (let i = 0; i < n; i++) {
      const sides = pointNormals[i].length;
      const r = [];
      for (let s = 0; s < sides; s++) {
        const ring = [];
        for (let k = 0; k <= steps; k++) ring.push(ringIndex(i, sides === 1 ? null : s, k));
        r.push(ring);
      }
      rows.push(r);
    }

    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      const A = rows[i][rows[i].length - 1];   /* last normal at point i */
      const B = rows[j][0];                    /* first normal at point j */
      for (let k = 0; k < steps; k++) {
        const a0i = A[k], a1i = A[k + 1], b0i = B[k], b1i = B[k + 1];
        /* outward winding: profile runs bottom to top, angle runs anticlockwise */
        quad(g, a0i, b0i, b1i, a1i);
      }
    }

    /* end caps when the sweep is a partial arc */
    if (!full && piece.capEnds !== false) {
      for (const k of [0, steps]) {
        const ring = [];
        for (let i = 0; i < n; i++) {
          const p = prof[i];
          const ang = a0 + (a1 - a0) * (k / steps);
          const pos = [p[0] * Math.cos(ang), p[1], p[0] * Math.sin(ang)];
          const nn = [Math.sin(ang), 0, -Math.cos(ang)];
          ring.push(vert(g, xf.p(pos), xf.n(k === 0 ? nn.map(v => -v) : nn), [p[0] / uvs, p[1] / uvs]));
        }
        for (let i = 0; i < n - 1; i++) {
          if (k === 0) tri(g, ring[0], ring[i + 1], ring[i]);
          else tri(g, ring[0], ring[i], ring[i + 1]);
        }
      }
    }
  }

  function cylinder(g, piece, xf) {
    const r = piece.r, r2 = piece.r2 == null ? r : piece.r2;
    const h = piece.h;
    const bevel = piece.bevel == null ? Math.min(r, r2, h / 2) * 0.06 : piece.bevel;
    const prof = [];
    if (bevel > 0) {
      prof.push([Math.max(0, r - bevel), -h / 2]);
      prof.push([r, -h / 2 + bevel]);
      prof.push([r2, h / 2 - bevel]);
      prof.push([Math.max(0, r2 - bevel), h / 2]);
    } else {
      prof.push([r, -h / 2], [r2, h / 2]);
    }
    if (piece.capBottom !== false) {
      prof.unshift([0, -h / 2]);
    }
    if (piece.capTop !== false) {
      prof.push([0, h / 2]);
    }
    lathe(g, Object.assign({}, piece, { profile: prof }), xf);
  }

  function tube(g, piece, xf) {
    const ro = piece.ro, ri = piece.ri, h = piece.h;
    const prof = [[ri, -h / 2], [ro, -h / 2], [ro, h / 2], [ri, h / 2]];
    lathe(g, Object.assign({}, piece, { profile: prof, closed: true }), xf);
  }

  function sphere(g, piece, xf) {
    const r = piece.r;
    const seg = piece.seg == null ? 20 : piece.seg;
    const prof = [];
    const rows = Math.max(4, Math.round(seg / 2));
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const a = -Math.PI / 2 + t * Math.PI;
      prof.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    lathe(g, Object.assign({}, piece, { profile: prof, seg }), xf);
  }

  /* ---------- plate: a flat plate, optionally with a round bore ---------- */
  function roundedRectPoint(hw, hh, r, th) {
    /* where the ray from the centre at angle th leaves the rounded rectangle:
       bisect on the distance, testing the shape itself, so the corners stay true */
    const c = Math.cos(th), s = Math.sin(th);
    const inside = t => {
      const x = Math.abs(c * t), y = Math.abs(s * t);
      const dx = Math.max(0, x - (hw - r)), dy = Math.max(0, y - (hh - r));
      return x <= hw + 1e-9 && y <= hh + 1e-9 && dx * dx + dy * dy <= r * r + 1e-9;
    };
    let lo = 0, hi = Math.hypot(hw, hh) + 1e-6;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (inside(mid)) lo = mid; else hi = mid;
    }
    return [c * lo, s * lo];
  }

  function plate(g, piece, xf) {
    const w = piece.size[0], h = piece.size[1];
    const hw = w / 2, hh = h / 2;
    const thick = piece.thick == null ? 0.2 : piece.thick;
    const r = piece.r == null ? Math.min(hw, hh) * 0.05 : piece.r;
    const hole = piece.hole;
    const steps = Math.max(16, piece.seg == null ? 96 : piece.seg);
    const uvs = piece.uv || 1;
    const hx = hole ? (hole.cx || 0) : 0, hy = hole ? (hole.cy || 0) : 0;

    const outer = [], inner = [];
    for (let i = 0; i < steps; i++) {
      const th = (i / steps) * TAU;
      const o = roundedRectPoint(hw, hh, r, th);
      outer.push(o);
      if (hole) inner.push([hx + hole.r * Math.cos(th), hy + hole.r * Math.sin(th)]);
    }
    const z0 = -thick / 2, z1 = thick / 2;

    const front = [], back = [], outTop = [], outBot = [], inTop = [], inBot = [];
    for (let i = 0; i < steps; i++) {
      const [x, y] = outer[i];
      front.push(vert(g, xf.p([x, y, z1]), xf.n([0, 0, 1]), [x / uvs, y / uvs]));
      back.push(vert(g, xf.p([x, y, z0]), xf.n([0, 0, -1]), [x / uvs, y / uvs]));
      const on = norm([x, y, 0]);
      outTop.push(vert(g, xf.p([x, y, z1]), xf.n(on), [y / uvs, z1 / uvs]));
      outBot.push(vert(g, xf.p([x, y, z0]), xf.n(on), [y / uvs, z0 / uvs]));
      if (hole) {
        const [ix, iy] = inner[i];
        const inn = norm([-(ix - hx), -(iy - hy), 0]);
        inTop.push(vert(g, xf.p([ix, iy, z1]), xf.n(inn), [iy / uvs, z1 / uvs]));
        inBot.push(vert(g, xf.p([ix, iy, z0]), xf.n(inn), [iy / uvs, z0 / uvs]));
      }
    }
    for (let i = 0; i < steps; i++) {
      const j = (i + 1) % steps;
      if (hole) {
        quad(g, front[i], front[j], inTop[j], inTop[i]);
        quad(g, back[j], back[i], inBot[i], inBot[j]);
        quad(g, inTop[i], inTop[j], inBot[j], inBot[i]);
      } else {
        const cx = vert(g, xf.p([0, 0, z1]), xf.n([0, 0, 1]), [0, 0]);
        const cx2 = vert(g, xf.p([0, 0, z0]), xf.n([0, 0, -1]), [0, 0]);
        tri(g, cx, front[i], front[j]);
        tri(g, cx2, back[j], back[i]);
      }
      quad(g, outTop[j], outTop[i], outBot[i], outBot[j]);
    }
  }

  /* ---------- sweep: a tube along a Catmull-Rom spline ---------- */
  function catmull(pts, t) {
    const n = pts.length - 1;
    const f = t * n;
    const i = Math.min(n - 1, Math.floor(f));
    const u = f - i;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[Math.min(n, i + 1)], p3 = pts[Math.min(n, i + 2)];
    const u2 = u * u, u3 = u2 * u;
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      out[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
    }
    return out;
  }

  function sweep(g, piece, xf) {
    const pts = piece.path;
    const r = piece.r == null ? 0.07 : piece.r;
    const seg = Math.max(4, piece.seg == null ? 10 : piece.seg);
    const samples = Math.max(8, piece.samples == null ? 40 : piece.samples);
    const uvs = piece.uv || 1;

    const path = [], tangent = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      path.push(catmull(pts, t));
      const e = 1e-3;
      tangent.push(norm([
        catmull(pts, Math.min(1, t + e))[0] - catmull(pts, Math.max(0, t - e))[0],
        catmull(pts, Math.min(1, t + e))[1] - catmull(pts, Math.max(0, t - e))[1],
        catmull(pts, Math.min(1, t + e))[2] - catmull(pts, Math.max(0, t - e))[2]
      ]));
    }
    /* parallel transport frames */
    const frames = [];
    let up = Math.abs(tangent[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = norm(cross(tangent[0], up));
    let v = norm(cross(tangent[0], u));
    frames.push([u, v]);
    for (let i = 1; i <= samples; i++) {
      const T = tangent[i];
      let nu = norm([u[0] - T[0] * dot(u, T), u[1] - T[1] * dot(u, T), u[2] - T[2] * dot(u, T)]);
      let nv = norm(cross(T, nu));
      frames.push([nu, nv]);
      u = nu; v = nv;
    }

    const rings = [];
    for (let i = 0; i <= samples; i++) {
      const ring = [];
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const [fu, fv] = frames[i];
        const nn = norm([fu[0] * ca + fv[0] * sa, fu[1] * ca + fv[1] * sa, fu[2] * ca + fv[2] * sa]);
        const p = [path[i][0] + nn[0] * r, path[i][1] + nn[1] * r, path[i][2] + nn[2] * r];
        ring.push(vert(g, xf.p(p), xf.n(nn), [(k / seg) * uvs, (i / samples) * uvs]));
      }
      rings.push(ring);
    }
    for (let i = 0; i < samples; i++) {
      for (let k = 0; k < seg; k++) {
        quad(g, rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]);
      }
    }
    /* rounded ends */
    if (piece.caps !== false) {
      for (const end of [0, 1]) {
        const i = end === 0 ? 0 : samples;
        const T = tangent[i];
        const dir = end === 0 ? [-T[0], -T[1], -T[2]] : T;
        const base = path[i];
        const midRing = [];
        for (let k = 0; k <= seg; k++) {
          const a = (k / seg) * TAU;
          const [fu, fv] = frames[i];
          const ca = Math.cos(a), sa = Math.sin(a);
          const nn = norm([fu[0] * ca + fv[0] * sa, fu[1] * ca + fv[1] * sa, fu[2] * ca + fv[2] * sa]);
          const p = [
            base[0] + nn[0] * r * 0.72 + dir[0] * r * 0.7,
            base[1] + nn[1] * r * 0.72 + dir[1] * r * 0.7,
            base[2] + nn[2] * r * 0.72 + dir[2] * r * 0.7
          ];
          midRing.push(vert(g, xf.p(p), xf.n(nn), [(k / seg) * uvs, 0]));
        }
        const tip = vert(g, xf.p([base[0] + dir[0] * r, base[1] + dir[1] * r, base[2] + dir[2] * r]), xf.n(dir), [0, 0]);
        const src = rings[i];
        for (let k = 0; k < seg; k++) {
          if (end === 0) quad(g, src[k], midRing[k], midRing[k + 1], src[k + 1]);
          else quad(g, src[k + 1], midRing[k + 1], midRing[k], src[k]);
          if (end === 0) tri(g, midRing[k], tip, midRing[k + 1]);
          else tri(g, midRing[k + 1], tip, midRing[k]);
        }
      }
    }
  }

  /* ---------- blade: a fan blade with twist and camber ---------- */
  function blade(g, piece, xf) {
    const r0 = piece.r0, r1 = piece.r1;
    const chord0 = piece.chord0, chord1 = piece.chord1;
    const pitch0 = (piece.pitch0 || 0) * D2R, pitch1 = (piece.pitch1 || 0) * D2R;
    const sweepA = (piece.sweep || 0) * D2R;
    const thick = piece.thick == null ? 0.06 : piece.thick;
    const camber = piece.camber == null ? 0.06 : piece.camber;
    const rows = piece.rows == null ? 10 : piece.rows;
    const cols = 4;
    const uvs = piece.uv || 1;

    const surf = [];   /* [row][col] = {top, bot} */
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const r = r0 + (r1 - r0) * t;
      const chord = chord0 + (chord1 - chord0) * t;
      const pitch = pitch0 + (pitch1 - pitch0) * t;
      const ang = sweepA * Math.pow(t, 1.35);
      const row = [];
      for (let j = 0; j <= cols; j++) {
        const s = j / cols - 0.5;                 /* -0.5 leading .. +0.5 trailing */
        const cpos = s * chord;
        const cam = Math.cos(s * Math.PI) * camber * chord;
        /* local axes: tangential (chord direction) tilted by pitch, axial = y */
        const tanv = [-Math.sin(ang), 0, Math.cos(ang)];
        const radial = [Math.cos(ang), 0, Math.sin(ang)];
        const ax = [0, 1, 0];
        const cd = [
          tanv[0] * Math.cos(pitch) + ax[0] * Math.sin(pitch),
          tanv[1] * Math.cos(pitch) + ax[1] * Math.sin(pitch),
          tanv[2] * Math.cos(pitch) + ax[2] * Math.sin(pitch)
        ];
        const nrm = norm(cross(cd, radial));
        const base = [
          radial[0] * r + cd[0] * cpos + nrm[0] * cam,
          radial[1] * r + cd[1] * cpos + nrm[1] * cam,
          radial[2] * r + cd[2] * cpos + nrm[2] * cam
        ];
        row.push({
          top: [base[0] + nrm[0] * thick / 2, base[1] + nrm[1] * thick / 2, base[2] + nrm[2] * thick / 2],
          bot: [base[0] - nrm[0] * thick / 2, base[1] - nrm[1] * thick / 2, base[2] - nrm[2] * thick / 2],
          n: nrm
        });
      }
      surf.push(row);
    }

    const vi = (i, j, side) => {
      const s = surf[i][j];
      const p = side === 'top' ? s.top : s.bot;
      const n = side === 'top' ? s.n : [-s.n[0], -s.n[1], -s.n[2]];
      return vert(g, xf.p(p), xf.n(n), [(j / cols) * uvs, (i / rows) * uvs]);
    };

    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = vi(i, j, 'top'), b = vi(i, j + 1, 'top'), c = vi(i + 1, j + 1, 'top'), d = vi(i + 1, j, 'top');
        quad(g, a, b, c, d);
        const e = vi(i, j, 'bot'), f = vi(i, j + 1, 'bot'), gg = vi(i + 1, j + 1, 'bot'), h = vi(i + 1, j, 'bot');
        quad(g, f, e, h, gg);
      }
    }
    /* edges: leading, trailing, root and tip */
    for (let i = 0; i < rows; i++) {
      let a = vi(i, 0, 'top'), b = vi(i + 1, 0, 'top'), c = vi(i + 1, 0, 'bot'), d = vi(i, 0, 'bot');
      quad(g, a, b, c, d);
      a = vi(i, cols, 'top'); b = vi(i + 1, cols, 'top'); c = vi(i + 1, cols, 'bot'); d = vi(i, cols, 'bot');
      quad(g, d, c, b, a);
    }
    for (let j = 0; j < cols; j++) {
      let a = vi(0, j, 'top'), b = vi(0, j + 1, 'top'), c = vi(0, j + 1, 'bot'), d = vi(0, j, 'bot');
      quad(g, d, c, b, a);
      a = vi(rows, j, 'top'); b = vi(rows, j + 1, 'top'); c = vi(rows, j + 1, 'bot'); d = vi(rows, j, 'bot');
      quad(g, a, b, c, d);
    }
  }

  /* ---------- build one part ---------- */
  const SHAPES = {
    rbox: roundedBox,
    box: roundedBox,
    lathe,
    cyl: cylinder,
    tube,
    sphere,
    plate,
    sweep,
    wire: sweep,
    blade
  };

  function build(part) {
    const groups = new Map();
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];

    (part.pieces || []).forEach(piece => {
      const mat = piece.mat || part.mat || { color: part.color, roughness: part.roughness, metalness: part.metalness };
      let g = groups.get(mat);
      if (!g) { g = makeGroup(mat); groups.set(mat, g); }
      const fn = SHAPES[piece.shape];
      if (!fn) throw new Error('unknown shape in part ' + part.id + ': ' + piece.shape);
      const before = g.count;
      fn(g, piece, frame(piece));
      for (let i = before * 3; i < g.pos.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          if (g.pos[i + k] < min[k]) min[k] = g.pos[i + k];
          if (g.pos[i + k] > max[k]) max[k] = g.pos[i + k];
        }
      }
    });

    const primitives = [];
    let vertexCount = 0, triangleCount = 0;
    groups.forEach(g => {
      if (!g.idx.length) return;
      primitives.push({
        material: g.material,
        positions: new Float32Array(g.pos),
        normals: new Float32Array(g.nor),
        uvs: new Float32Array(g.uv),
        indices: new Uint32Array(g.idx),
        vertexCount: g.count,
        triangleCount: g.idx.length / 3
      });
      vertexCount += g.count;
      triangleCount += g.idx.length / 3;
    });

    return {
      primitives,
      vertexCount,
      triangleCount,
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

  const API = { build, buildAll, quaternion, rotatePoint, euler, roundedRectPoint };
  global.PartsGeometry = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
