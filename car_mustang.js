/* Bloomfield Drift — Ford Mustang GT coupe (S550, 2018-2023 facelift look, 5.0 V8, Performance Pack wheels).
   What this file adds: the Mustang's high-detail model, and BD.fordKit, the loft kit it is built with (car_ranger.js uses it too).
   It wraps BD.buildCar like car_e300.js: spec.id 'mustang' gets this model, every other id falls through to the previous builder.
   Public surface: BD.buildCar(spec, driver) -> { group, wheels[FL,FR,RL,RR], steer[L,R], brake (MeshBasicMaterial the game recolours),
   setLights(on, beams), noseX, tailX, cockpit }; +X forward, +Y up, +Z right, origin = CG on the ground. BD.mustangInfo() (build
   statistics), BD.fordKit (below). Materials are named 'mustang.<part>'; only the body paint carries the spec colour exactly.
   How it is made (shape frame: x forward from the front axle, y up from the ground, z right, metres; S550 coupe: 4.784 m long,
   1.916 m wide, 1.381 m high, 2.720 m wheelbase; proportions traced from side, front and rear photos, used as reference only):
   - Body: one skin lofted through ~240 stations x 48 rows per half-section. A section is ten key points (floor, sill, lower body,
     door character line, shoulder, glass base, roof rail, crown edge, top), each a curve along the car; rows between keys follow a
     Hermite curve, and the character line, shoulder, belt and hood-dome edge are creases (two normals per row). The nose and tail
     are rounded caps grown from the end sections (each row runs forward on a superellipse in plan, with its own depth, drop and
     curl), so the shark nose, hood lip, deck lid and bumpers come out of the same grid.
   - Panels: windows, lamps, grille, intakes, hood vents, wheel arches are signed-distance outlines in side, front, rear or plan
     view; every skin cell they cross is split along the outline (crisp edges), openings stay empty and are filled by recessed parts.
   - Parts: headlamps (projector, three slanted LED bars, dark housing seen through a clear lens), three-bar tail lamps per side,
     honeycomb grille, hood heat extractors, splitter, diffuser and quad tips, mirrors, handles, shut lines, cabin with the twin-cowl
     dash, toggle row, buckets and the 2+2 rear seat, 19-inch ten-spoke wheels on 255/40 and 275/40 tyres, six-piston calipers.
   No logos, badges, emblems or lettering: the grille's horse, the tail panel's badge and the caliper script are left out.
   Budget: ~120k triangles, ~30 meshes; built once and cached (by axle position, tyre radius and track), warmed when the page idles.

   BD.fordKit (shared with car_ranger.js): mono, sstep, lerp, clamp, lin, Bld (geometry builder), M4, sd2 / sdLine / sdRBox (2D signed
   distance fields), sweep, vPatch, mirror, mark, lathe, loft (the skin builder above, returns a surface probe), tyreGeo, rimGeo,
   brakeGeo, honeycomb, pbr / iblFix / paintFix (materials), assemble (meshes, wheels, lamps, beams and cockpit into the build shape). */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {});
  if (!T || typeof B.buildCar !== 'function') return;
  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const lin = (h) => new T.Color(h).convertSRGBToLinear();

  // ================================================================ kit ================================================================
  // monotone cubic through knots [[x, y, corner?], ...] (any order of x); a corner knot keeps the slopes of its two segments
  function mono(k0) {
    const k = k0[0][0] > k0[k0.length - 1][0] ? k0.slice().reverse() : k0, n = k.length, ml = new Float64Array(n), mr = new Float64Array(n), d = new Float64Array(n);
    const X = new Float64Array(n), Y = new Float64Array(n); for (let i = 0; i < n; i++) { X[i] = k[i][0]; Y[i] = k[i][1]; }
    if (n === 1) return () => Y[0];
    for (let i = 0; i < n - 1; i++) d[i] = (Y[i + 1] - Y[i]) / Math.max(X[i + 1] - X[i], 1e-9);
    for (let i = 0; i < n; i++) {
      const a = d[i - 1], b = d[i];
      if (i === 0) ml[i] = mr[i] = b; else if (i === n - 1) ml[i] = mr[i] = a;
      else if (k[i][2]) { ml[i] = a; mr[i] = b; } else if (a * b <= 0) ml[i] = mr[i] = 0;
      else { const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; ml[i] = mr[i] = (w1 + w2) / (w1 / a + w2 / b); }
    }
    return (x) => {
      if (x <= X[0]) return Y[0]; if (x >= X[n - 1]) return Y[n - 1];
      let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] > x) hi = m; else lo = m; }
      const h = X[hi] - X[lo], t = (x - X[lo]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * Y[lo] + (t3 - 2 * t2 + t) * h * mr[lo] + (3 * t2 - 2 * t3) * Y[hi] + (t3 - t2) * h * ml[hi];
    };
  }

  function Bld(col, uv) { this.p = []; this.n = []; this.i = []; this.c = col ? [] : null; this.uv = uv ? [] : null; this.col = [1, 1, 1]; }
  Bld.prototype.v = function (x, y, z, nx, ny, nz) { this.p.push(x, y, z); this.n.push(nx, ny, nz); if (this.c) this.c.push(this.col[0], this.col[1], this.col[2]); return this.p.length / 3 - 1; };
  Bld.prototype.tri = function (a, b, c) { this.i.push(a, b, c); };
  const _m3 = new T.Matrix3(), _v = new T.Vector3();
  // a three.js geometry through matrix m (normals through its normal matrix); flip turns it inside out; uv kept when this builder has uvs
  Bld.prototype.add = function (geo, m, flip) {
    const pa = geo.attributes.position, na = geo.attributes.normal, ua = geo.attributes.uv, o = this.p.length / 3; _m3.getNormalMatrix(m);
    for (let i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(m); const x = _v.x, y = _v.y, z = _v.z;
      if (na) _v.fromBufferAttribute(na, i).applyMatrix3(_m3).normalize(); else _v.set(0, 1, 0);
      this.v(x, y, z, flip ? -_v.x : _v.x, flip ? -_v.y : _v.y, flip ? -_v.z : _v.z);
      if (this.uv) this.uv.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i += 3) { const a = geo.index.getX(i), b = geo.index.getX(i + 1), c = geo.index.getX(i + 2); flip ? this.tri(o + a, o + c, o + b) : this.tri(o + a, o + b, o + c); }
    else for (let i = 0; i < pa.count; i += 3) flip ? this.tri(o + i, o + i + 2, o + i + 1) : this.tri(o + i, o + i + 1, o + i + 2);
    geo.dispose(); return this;
  };
  Bld.prototype.geo = function () {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    if (this.c) g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); if (this.uv) g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); return g;
  };
  const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new T.Vector3(sx || 1, sy || 1, sz || 1));

  // signed distance to a closed polygon [[a, b], ...] (negative inside)
  function sd2(poly) {
    const n = poly.length, A = new Float64Array(n), Bv = new Float64Array(n); poly.forEach((p, i) => { A[i] = p[0]; Bv[i] = p[1]; });
    return (a, b) => {
      let d = 1e9, ins = false;
      for (let k = 0, m = n - 1; k < n; m = k++) {
        const ax = A[m], ay = Bv[m], ex = A[k] - ax, ey = Bv[k] - ay, wx = a - ax, wy = b - ay, l = ex * ex + ey * ey;
        const t = l > 0 ? clamp((wx * ex + wy * ey) / l, 0, 1) : 0, dx = wx - ex * t, dy = wy - ey * t, dd = dx * dx + dy * dy; if (dd < d) d = dd;
        if ((ay > b) !== (Bv[k] > b) && a < ax + (b - ay) * ex / ey) ins = !ins;
      }
      return ins ? -Math.sqrt(d) : Math.sqrt(d);
    };
  }
  const sdLine = (a0, b0, a1, b1) => { const l = Math.hypot(a1 - a0, b1 - b0), na = -(b1 - b0) / l, nb = (a1 - a0) / l; return (a, b) => -((a - a0) * na + (b - b0) * nb); };
  const sdRBox = (ca, cb, ha, hb, r) => (a, b) => { const qa = Math.abs(a - ca) - ha + r, qb = Math.abs(b - cb) - hb + r; return Math.hypot(Math.max(qa, 0), Math.max(qb, 0)) + Math.min(Math.max(qa, qb), 0) - r; };
  // a closed outline from a few corner points, each rounded with radius r (for lamps, grilles and intakes)
  function rounded(pts, r, seg) {
    const out = [], n = pts.length; seg = seg || 4;
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[(i + n - 1) % n], c = pts[(i + 1) % n], rr = Array.isArray(r) ? r[i] : r;
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lc = Math.hypot(c[0] - p[0], c[1] - p[1]), d = Math.min(rr, la * 0.45, lc * 0.45);
      const p0 = [p[0] + (a[0] - p[0]) * d / la, p[1] + (a[1] - p[1]) * d / la], p1 = [p[0] + (c[0] - p[0]) * d / lc, p[1] + (c[1] - p[1]) * d / lc];
      for (let k = 0; k <= seg; k++) { const t = k / seg, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * p[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * p[1] + t * t * p1[1]]); }
    }
    return out;
  }

  // a box with rounded edges (radius r), or a side profile [[x, y], ...] extruded across z0..z1 with soft edges: for cabin trim and seats
  function rbox(sx, sy, sz, r) {
    r = Math.min(r, sx / 2 - 1e-3, sy / 2 - 1e-3, sz / 2 - 1e-3); const w = sx / 2 - r, h = sy / 2 - r, sh = new T.Shape();
    sh.moveTo(-w, -h - r); sh.lineTo(w, -h - r); sh.quadraticCurveTo(w + r, -h - r, w + r, -h); sh.lineTo(w + r, h); sh.quadraticCurveTo(w + r, h + r, w, h + r);
    sh.lineTo(-w, h + r); sh.quadraticCurveTo(-w - r, h + r, -w - r, h); sh.lineTo(-w - r, -h); sh.quadraticCurveTo(-w - r, -h - r, -w, -h - r);
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(sz - 2 * r, 1e-3), bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.98, bevelSegments: 2, curveSegments: 3 });
    g.translate(0, 0, -(sz - 2 * r) / 2); return g;
  }
  function slab(prof, z0, z1, r) {
    const sh = new T.Shape(V2(prof)); r = r || 0.01;
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(z1 - z0 - 2 * r, 1e-3), bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.9, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, z0 + r); return g;
  }
  const nrm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  // sweep a profile [[u, v], ...] along a path of points; u runs along aOf(p) (made square to the path), v along tangent x a
  function sweep(b, path, prof, aOf, closed, col) {
    const n = path.length, m = prof.length, o = b.p.length / 3; if (col) b.col = col;
    for (let i = 0; i < n; i++) {
      const p = path[i], A = path[closed ? (i + n - 1) % n : Math.max(i - 1, 0)], C = path[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
      const t = nrm3([C[0] - A[0], C[1] - A[1], C[2] - A[2]]); let a = aOf(p); const d = a[0] * t[0] + a[1] * t[1] + a[2] * t[2]; a = nrm3([a[0] - d * t[0], a[1] - d * t[1], a[2] - d * t[2]]);
      const bb = [t[1] * a[2] - t[2] * a[1], t[2] * a[0] - t[0] * a[2], t[0] * a[1] - t[1] * a[0]];
      for (const [u, v] of prof) { const l = Math.hypot(u, v) || 1; b.v(p[0] + a[0] * u + bb[0] * v, p[1] + a[1] * u + bb[1] * v, p[2] + a[2] * u + bb[2] * v, (a[0] * u + bb[0] * v) / l, (a[1] * u + bb[1] * v) / l, (a[2] * u + bb[2] * v) / l); if (b.uv) b.uv.push(0, 0); }
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < m; k++) { const i1 = (i + 1) % n, k1 = (k + 1) % m, A = o + i * m + k, Bq = o + i * m + k1, C = o + i1 * m + k1, D = o + i1 * m + k; b.tri(A, D, C); b.tri(A, C, Bq); }
  }
  // a patch over a view outline: (a, b) are two coordinates (axes ia, ib of x, y, z), the third is depth(a, b); facing along normal n
  function vPatch(b, poly, ia, ib, depth, n, st, pad, us, col) {
    const sd = sd2(poly); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const q of poly) { a0 = Math.min(a0, q[0]); a1 = Math.max(a1, q[0]); b0 = Math.min(b0, q[1]); b1 = Math.max(b1, q[1]); }
    const na = Math.ceil((a1 - a0 + 2 * pad) / st), nb = Math.ceil((b1 - b0 + 2 * pad) / st), idx = new Int32Array((na + 1) * (nb + 1)).fill(-1); if (col) b.col = col;
    const ic = 3 - ia - ib, P = [0, 0, 0];
    const at = (i, j) => { const q = j * (na + 1) + i; if (idx[q] < 0) { const a = a0 - pad + i * st, c = b0 - pad + j * st; P[ia] = a; P[ib] = c; P[ic] = depth(a, c); idx[q] = b.v(P[0], P[1], P[2], n[0], n[1], n[2]); if (b.uv) b.uv.push(a * us, c * us); } return idx[q]; };
    // winding: the patch faces n
    const ax = [0, 0, 0], bx = [0, 0, 0]; ax[ia] = 1; bx[ib] = 1; const cr = [ax[1] * bx[2] - ax[2] * bx[1], ax[2] * bx[0] - ax[0] * bx[2], ax[0] * bx[1] - ax[1] * bx[0]], fw = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0;
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const ac = a0 - pad + (i + 0.5) * st, bc = b0 - pad + (j + 0.5) * st; if (sd(ac, bc) > pad) continue; const A = at(i, j), Bq = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1); fw ? (b.tri(A, Bq, C), b.tri(A, C, D)) : (b.tri(A, C, Bq), b.tri(A, D, C)); }
  }
  // mirror everything added to b since vertex o and index io to the left side
  function mirror(b, o, io) {
    const n = b.p.length / 3, off = n - o;
    for (let i = o; i < n; i++) { b.p.push(b.p[i * 3], b.p[i * 3 + 1], -b.p[i * 3 + 2]); b.n.push(b.n[i * 3], b.n[i * 3 + 1], -b.n[i * 3 + 2]); if (b.c) b.c.push(b.c[i * 3], b.c[i * 3 + 1], b.c[i * 3 + 2]); if (b.uv) b.uv.push(-b.uv[i * 2], b.uv[i * 2 + 1]); }
    const ni = b.i.length; for (let k = io; k < ni; k += 3) b.i.push(b.i[k] + off, b.i[k + 2] + off, b.i[k + 1] + off);
  }
  const mark = (b) => [b.p.length / 3, b.i.length];
  const V2 = (a) => a.map((p) => new T.Vector2(p[0], p[1]));
  // a lathe about the z axis (profile [r, z]); a0, a1 limit the sweep
  function lathe(b, prof, seg, col, a0, a1) { const g = new T.LatheGeometry(V2(prof), seg, a0 || 0, a1 || 2 * PI); g.rotateX(PI / 2); if (col) b.col = col; b.add(g, new T.Matrix4()); }

  // ---------------------------------------------------------------- loft ----------------------------------------------------------------
  // split a convex polygon of vertices [x, y, z, nx, ny, nz, key] by the zero line of f: [f < 0 part, f >= 0 part]
  function split(pc, f) {
    const n = pc.length, fv = pc.map((v) => f(v[0], v[1], v[2])), A = [], Bo = [];
    for (let k = 0; k < n; k++) {
      const p = pc[k], q = pc[(k + 1) % n], fp = fv[k], fq = fv[(k + 1) % n];
      (fp < 0 ? A : Bo).push(p);
      if ((fp < 0) !== (fq < 0)) { const t = fp / (fp - fq), v = [0, 0, 0, 0, 0, 0, -1]; for (let i = 0; i < 6; i++) v[i] = p[i] + (q[i] - p[i]) * t; A.push(v); Bo.push(v); }
    }
    return [A, Bo];
  }
  // one section: keys [[z, y, crease?, tz?, ty?], ...] from the floor centre round the side to the top centre -> rows (z, y) into out
  const HS = 20, HZ = new Float64Array(HS + 1), HY = new Float64Array(HS + 1), HL = new Float64Array(HS + 1);
  function sectionRows(keys, rows, out) {
    const n = keys.length, ti = [], to = [];
    for (let i = 0; i < n; i++) {
      const k = keys[i], a = keys[Math.max(i - 1, 0)], c = keys[Math.min(i + 1, n - 1)];
      let inn, outt;
      if (k[3] !== undefined) inn = outt = [k[3], k[4]];
      else if (i === 0 || i === n - 1) { inn = outt = i === 0 ? [c[0] - k[0], c[1] - k[1]] : [k[0] - a[0], k[1] - a[1]]; }
      else {
        // crease weight w (0..1): the tangents blend from the smooth (neighbour to neighbour) direction to the two chords
        const w = +k[2] || 0, la = Math.hypot(k[0] - a[0], k[1] - a[1]) || 1, lc = Math.hypot(c[0] - k[0], c[1] - k[1]) || 1, sm = [c[0] - a[0], c[1] - a[1]], ls = Math.hypot(sm[0], sm[1]) || 1;
        inn = [lerp(sm[0] / ls, (k[0] - a[0]) / la, w), lerp(sm[1] / ls, (k[1] - a[1]) / la, w)]; outt = [lerp(sm[0] / ls, (c[0] - k[0]) / lc, w), lerp(sm[1] / ls, (c[1] - k[1]) / lc, w)];
      }
      const li = Math.hypot(inn[0], inn[1]) || 1, lo = Math.hypot(outt[0], outt[1]) || 1; ti.push([inn[0] / li, inn[1] / li]); to.push([outt[0] / lo, outt[1] / lo]);
    }
    let r = 0;
    for (let s = 0; s < n - 1; s++) {
      const A = keys[s], C = keys[s + 1], L = Math.hypot(C[0] - A[0], C[1] - A[1]), m0 = to[s], m1 = ti[s + 1];
      for (let q = 0; q <= HS; q++) {
        const t = q / HS, t2 = t * t, t3 = t2 * t, h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = 3 * t2 - 2 * t3, h11 = t3 - t2;
        HZ[q] = h00 * A[0] + h10 * L * m0[0] + h01 * C[0] + h11 * L * m1[0]; HY[q] = h00 * A[1] + h10 * L * m0[1] + h01 * C[1] + h11 * L * m1[1];
        HL[q] = q ? HL[q - 1] + Math.hypot(HZ[q] - HZ[q - 1], HY[q] - HY[q - 1]) : 0;
      }
      for (let q = 0, k = 0; q < rows[s]; q++) {
        const tt = HL[HS] * q / rows[s]; while (k < HS - 1 && HL[k + 1] < tt) k++;
        const u = HL[k + 1] > HL[k] ? (tt - HL[k]) / (HL[k + 1] - HL[k]) : 0; out[r * 2] = Math.max(lerp(HZ[k], HZ[k + 1], u), 0); out[r * 2 + 1] = lerp(HY[k], HY[k + 1], u); r++;
      }
    }
    out[r * 2] = Math.max(keys[n - 1][0], 0); out[r * 2 + 1] = keys[n - 1][1];
  }
  /* loft(D, bl, info): D = {
       keys(x) -> section keys; rows [rows per key segment]; skin [station x, front to rear];
       capF, capR: { n rings, D [depth per key], P [plan exponent per key], DY [linear drop], CY [curl drop] } grown from the end sections;
       regions [{ m, p, box [x0, x1, y0, y1, z0, z1], c [[field, sign]] }] (field { f(x, y, z), cut }), under (rows below this are 'under'),
       cabin(x, y, z) -> liner behind the paint there, house { lensKey: [builderKey, offset, colour(cx, cy, cz)] }, ao [y0, y1, dark] }
     Emits both sides into bl (builders by material key) and returns the probe { hit(o, axis, dir) -> [coordinate, nx, ny, nz] | null }. */
  function loft(D, bl, info) {
    const NK = D.rows.length + 1, NR = D.rows.reduce((a, b) => a + b, 0) + 1, keyRow = [0];
    for (const n of D.rows) keyRow.push(keyRow[keyRow.length - 1] + n);
    const rowSeg = new Int16Array(NR), rowT = new Float64Array(NR), crease = new Uint8Array(NR);
    for (let s = 0; s < NK - 1; s++) for (let q = 0; q < D.rows[s]; q++) { rowSeg[keyRow[s] + q] = s; rowT[keyRow[s] + q] = q / D.rows[s]; }
    rowSeg[NR - 1] = NK - 2; rowT[NR - 1] = 1;
    const sec = new Float64Array(NR * 2), S = D.skin, nF = D.capF.n, nR2 = D.capR.n, NS = nF + S.length + nR2;
    const P = new Float64Array(NS * NR * 3);
    const putSec = (i, x) => { const keys = D.keys(x); for (let k = 0; k < NK; k++) if (keys[k][2]) crease[keyRow[k]] = 1; sectionRows(keys, D.rows, sec); for (let j = 0; j < NR; j++) { const q = (i * NR + j) * 3; P[q] = x; P[q + 1] = sec[j * 2 + 1]; P[q + 2] = sec[j * 2]; } };
    for (let i = 0; i < S.length; i++) putSec(nF + i, S[i]);
    // caps: ring k of n (theta = k / n * 90 deg) from the end section; per row: depth, plan exponent, drop and curl interpolated between keys
    const capAt = (cp, j) => { const s = rowSeg[j], t = rowT[j], w = t * t * (3 - 2 * t), f = (a) => lerp(a[s], a[s + 1], w); return [f(cp.D), f(cp.P), f(cp.DY), f(cp.CY)]; };
    for (const [cp, i0, sgn, n] of [[D.capF, nF, 1, nF], [D.capR, nF + S.length - 1, -1, nR2]]) {
      for (let k = 1; k <= n; k++) {
        const th = k / n * PI / 2, sn = Math.sin(th), cs = Math.cos(th), i = sgn > 0 ? nF - k : i0 + k;
        for (let j = 0; j < NR; j++) {
          const b = (i0 * NR + j) * 3, q = (i * NR + j) * 3, c = capAt(cp, j);
          P[q] = P[b] + sgn * c[0] * sn; P[q + 1] = P[b + 1] + c[2] * sn + c[3] * (1 - cs); P[q + 2] = P[b + 2] * Math.pow(cs, 2 / c[1]);
        }
      }
    }
    // normals from the grid: NB serves the cells below a row, NA those above (they differ on crease rows)
    const NA = new Float32Array(NS * NR * 3), NB = new Float32Array(NS * NR * 3), tx = [0, 0, 0];
    // in-row tangent t from q to q2 (rows run round the section from the floor to the top), stations run rearward (tx): n = t x tx faces out
    const nrmFrom = (q, q2, o) => {
      let ty = P[q2 + 1] - P[q + 1], tz = P[q2 + 2] - P[q + 2], txx = P[q2] - P[q]; const l = Math.hypot(txx, ty, tz); if (l < 1e-9) return false;
      ty /= l; tz /= l; txx /= l;
      let nx = ty * tx[2] - tz * tx[1], ny = tz * tx[0] - txx * tx[2], nz = txx * tx[1] - ty * tx[0]; const ln = Math.hypot(nx, ny, nz); if (ln < 1e-9) return false;
      o[0] = nx / ln; o[1] = ny / ln; o[2] = nz / ln; return true;
    };
    const nb = [0, 0, 0], na = [0, 0, 0];
    for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) {
      const q = (i * NR + j) * 3, qa = (Math.max(i - 1, 0) * NR + j) * 3, qc = (Math.min(i + 1, NS - 1) * NR + j) * 3;
      tx[0] = P[qc] - P[qa]; tx[1] = P[qc + 1] - P[qa + 1]; tx[2] = P[qc + 2] - P[qa + 2]; const lt = Math.hypot(tx[0], tx[1], tx[2]) || 1; tx[0] /= lt; tx[1] /= lt; tx[2] /= lt;
      const hb = j > 0 && nrmFrom(q - 3, q, nb), ha = j < NR - 1 && nrmFrom(q, q + 3, na);
      const sb = hb ? nb : ha ? na : [0, 1, 0], sa = ha ? na : sb;
      if (crease[j] && hb && ha) { for (let k = 0; k < 3; k++) { NB[q + k] = sb[k]; NA[q + k] = sa[k]; } }
      else { let x = sb[0] + sa[0], y = sb[1] + sa[1], z = sb[2] + sa[2]; const l = Math.hypot(x, y, z) || 1; NB[q] = NA[q] = x / l; NB[q + 1] = NA[q + 1] = y / l; NB[q + 2] = NA[q + 2] = z / l; }
      if (P[q + 2] < 1e-6) for (const N of [NA, NB]) { N[q + 2] = 0; const l = Math.hypot(N[q], N[q + 1]) || 1; N[q] /= l; N[q + 1] /= l; }
    }
    // cells: split by the region outlines, each piece takes the material of the highest-priority region it lies in
    const R = D.regions || [], maps = {}, AO = D.ao || [0.12, 0.55, 0.5];
    const vtx = (i, j, top) => { const q = (i * NR + j) * 3, N = top ? NB : NA; return [P[q], P[q + 1], P[q + 2], N[q], N[q + 1], N[q + 2], (i * NR + j) * 2 + top]; };
    const vid = (key, b, v, sd, off, col) => {
      const k = v[6], mk = sd > 0 ? key : key + '-', mp = maps[mk] || (maps[mk] = new Int32Array(NS * NR * 2).fill(-1));
      if (k >= 0 && mp[k] >= 0) return mp[k];
      let nx = v[3], ny = v[4], nz = v[5]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (col) b.col = col; else if (b.c) { const ao = lerp(AO[2], 1, sstep(AO[0], AO[1], v[1])); b.col[0] = b.col[1] = b.col[2] = ao; }
      const id = col ? b.v(v[0] - nx * off, v[1] - ny * off, sd * (v[2] - nz * off), nx, ny, sd * nz)
        : off ? b.v(v[0] - nx * off, v[1] - ny * off, sd * (v[2] - nz * off), -nx, -ny, -sd * nz) : b.v(v[0], v[1], sd * v[2], nx, ny, sd * nz);
      if (b.uv) b.uv.push(sd * v[2] * 8, v[1] * 8);
      if (k >= 0) mp[k] = id; return id;
    };
    const emit = (key, b, pc, off, col) => {
      for (const sd of [1, -1]) {
        const ids = pc.map((v) => vid(key, b, v, sd, off, col)), p = b.p, n = b.n;
        for (let k = 1; k < ids.length - 1; k++) {
          const a = ids[0], c = ids[k], e = ids[k + 1], ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
          const ux = p[c * 3] - ax, uy = p[c * 3 + 1] - ay, uz = p[c * 3 + 2] - az, wx = p[e * 3] - ax, wy = p[e * 3 + 1] - ay, wz = p[e * 3 + 2] - az;
          const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx; if (fx * fx + fy * fy + fz * fz < 1e-16) continue;
          const s = fx * (n[a * 3] + n[c * 3] + n[e * 3]) + fy * (n[a * 3 + 1] + n[c * 3 + 1] + n[e * 3 + 1]) + fz * (n[a * 3 + 2] + n[c * 3 + 2] + n[e * 3 + 2]);
          s >= 0 ? b.tri(a, c, e) : b.tri(a, e, c);
        }
      }
    };
    let cuts = 0; const cand = [], cellBox = new Float32Array((NS - 1) * (NR - 1) * 6);
    for (let i = 0; i < NS - 1; i++) for (let j = 0; j < NR - 1; j++) {
      const poly = [vtx(i, j, 0), vtx(i + 1, j, 0), vtx(i + 1, j + 1, 1), vtx(i, j + 1, 1)];
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const v of poly) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]); }
      const cb = (i * (NR - 1) + j) * 6; cellBox[cb] = x0; cellBox[cb + 1] = x1; cellBox[cb + 2] = y0; cellBox[cb + 3] = y1; cellBox[cb + 4] = z0; cellBox[cb + 5] = z1;
      if (x1 - x0 + y1 - y0 + z1 - z0 < 1e-9) continue;
      cand.length = 0; for (const r of R) if (r.box[0] <= x1 && r.box[1] >= x0 && r.box[2] <= y1 && r.box[3] >= y0 && r.box[4] <= z1 && r.box[5] >= z0) cand.push(r);
      let pieces = [poly];
      if (cand.length) {
        const fs = [];
        for (const r of cand) for (const cd of r.c) { const fl = cd[0]; if (!fl.cut || fs.includes(fl)) continue; let mn = 1e9, mx = -1e9; for (const v of poly) { const f = fl.f(v[0], v[1], v[2]); if (f < mn) mn = f; if (f > mx) mx = f; } if (mn < 0 && mx >= 0) fs.push(fl); }
        for (const fl of fs) { const nx = []; for (const pc of pieces) { const sp = split(pc, fl.f); if (sp[0].length > 2) nx.push(sp[0]); if (sp[1].length > 2) nx.push(sp[1]); } pieces = nx; cuts++; }
      }
      for (const pc of pieces) {
        let cx = 0, cy = 0, cz = 0; for (const v of pc) { cx += v[0]; cy += v[1]; cz += v[2]; } cx /= pc.length; cy /= pc.length; cz /= pc.length;
        let best = null, bp = -1;
        for (const r of cand) { if (r.p <= bp) continue; let ins = true; for (const cd of r.c) if (cd[1] * cd[0].f(cx, cy, cz) >= 0) { ins = false; break; } if (ins) { best = r; bp = r.p; } }
        const m = best ? best.m : j < D.under ? 'under' : 'paint'; if (!m) continue;
        emit(m, bl[m], pc, 0);
        if (D.cabin && D.cabin(cx, cy, cz) && m !== 'glass') emit('liner', bl.liner, pc, 0.012);
        const h = D.house && D.house[m]; if (h) emit(m + 'H', bl[h[0]], pc, h[1], h[2](cx, cy, cz));
      }
    }
    info.stations = NS; info.rows = NR; info.cuts = cuts;
    // probe: an axis-aligned ray from far away (dir -1: from +inf along axis, +1: from -inf) against the right half of the raw skin
    const ax2 = [[1, 2], [0, 2], [0, 1]];
    function hit(o, axis, dir) {
      const [ua, ub] = ax2[axis], z = Math.max(Math.abs(o[2]), 0.002);
      const U = ua === 2 ? z : o[ua], V = ub === 2 ? z : o[ub];
      let best = null, bv = dir < 0 ? -1e9 : 1e9;
      for (let i = 0; i < NS - 1; i++) for (let j = 0; j < NR - 1; j++) {
        const cb = (i * (NR - 1) + j) * 6; if (cellBox[cb + ua * 2] > U || cellBox[cb + ua * 2 + 1] < U || cellBox[cb + ub * 2] > V || cellBox[cb + ub * 2 + 1] < V) continue;
        const a = (i * NR + j) * 3, b = ((i + 1) * NR + j) * 3, c = ((i + 1) * NR + j + 1) * 3, d = (i * NR + j + 1) * 3;
        for (const [p0, p1, p2] of [[a, b, c], [a, c, d]]) {
          const u0 = P[p0 + ua], v0 = P[p0 + ub], u1 = P[p1 + ua] - u0, v1 = P[p1 + ub] - v0, u2 = P[p2 + ua] - u0, v2 = P[p2 + ub] - v0, det = u1 * v2 - u2 * v1; if (Math.abs(det) < 1e-14) continue;
          const du = U - u0, dv = V - v0, s = (du * v2 - u2 * dv) / det, t = (u1 * dv - du * v1) / det; if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
          const w = P[p0 + axis] + s * (P[p1 + axis] - P[p0 + axis]) + t * (P[p2 + axis] - P[p0 + axis]);
          if (dir < 0 ? w > bv : w < bv) {
            bv = w; const e1 = [P[p1] - P[p0], P[p1 + 1] - P[p0 + 1], P[p1 + 2] - P[p0 + 2]], e2 = [P[p2] - P[p0], P[p2 + 1] - P[p0 + 1], P[p2 + 2] - P[p0 + 2]];
            let n = nrm3([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]); if (n[axis] * -dir < 0) n = [-n[0], -n[1], -n[2]];
            best = [w, n[0], n[1], o[2] < 0 ? -n[2] : n[2]];
          }
        }
      }
      return best;
    }
    return { hit, P, NS, NR };
  }
  // surface helpers on a probe: points on the right side (z >= 0); z < 0 mirrors
  function probe(L) {
    const pt = (o, ax, dir, def) => { const h = L.hit(o, ax, dir); return h ? h[0] : def; };
    return {
      sideZ: (x, y, d) => pt([x, y, 3], 2, -1, d === undefined ? 0 : d), topY: (x, z, d) => pt([x, 3, z], 1, -1, d === undefined ? 0 : d),
      faceX: (z, y, d) => pt([9, y, z], 0, -1, d === undefined ? 0 : d), rearX: (z, y, d) => pt([-9, y, z], 0, 1, d === undefined ? 0 : d),
      nSide: (x, y) => { const h = L.hit([x, y, 3], 2, -1); return h ? [h[1], h[2], h[3]] : [0, 0, 1]; },
      nTop: (x, z) => { const h = L.hit([x, 3, z], 1, -1); return h ? [h[1], h[2], h[3]] : [0, 1, 0]; },
      nFace: (z, y) => { const h = L.hit([9, y, z], 0, -1); return h ? [h[1], h[2], h[3]] : [1, 0, 0]; },
      nRear: (z, y) => { const h = L.hit([-9, y, z], 0, 1); return h ? [h[1], h[2], h[3]] : [-1, 0, 0]; },
    };
  }

  // ---------------------------------------------------------------- wheels ----------------------------------------------------------------
  // axis +Z = outer face (right-hand wheel). R tyre radius, w section width, rb rim (bead) radius, sw white-letter-free sidewall shade
  function tyreGeo(R, w, rb, tread) {
    const b = new Bld(true), h = w / 2, wall = R - rb, P = [[rb + 0.004, -h * 0.80], [rb + 0.013, -h * 0.93], [rb + 0.026, -h * 0.97], [rb + wall * 0.45, -h], [rb + wall * 0.8, -h * 0.97], [R - 0.012, -h * 0.9], [R - 0.003, -h * 0.76], [R, -h * 0.62]];
    const gr = tread || [-0.42, -0.14, 0.14, 0.42];
    for (const g of gr) P.push([R, (g - 0.07) * h], [R - 0.008, (g - 0.05) * h], [R - 0.008, (g + 0.05) * h], [R, (g + 0.07) * h]);
    P.push([R, h * 0.62], [R - 0.003, h * 0.76], [R - 0.012, h * 0.9], [rb + wall * 0.8, h * 0.97], [rb + wall * 0.45, h], [rb + 0.026, h * 0.97], [rb + 0.013, h * 0.93], [rb + 0.004, h * 0.80]);
    const g = new T.LatheGeometry(V2(P.reverse().map((q) => [q[0], -q[1]])), 72); g.rotateX(PI / 2);
    const pa = g.attributes.position, c = []; for (let i = 0; i < pa.count; i++) { const r = Math.hypot(pa.getX(i), pa.getY(i)), k = r > R - 0.006 ? 0.03 : r > R - 0.014 ? 0.036 : 0.05; c.push(k, k, k * 1.04); }
    b.add(g, new T.Matrix4()); b.c = c; return b.geo();
  }
  /* rim: o = { rr (outer lip radius), rw (rim width), n (spoke groups), split (spokes per group), sw (spoke width at hub, rim), dish,
     face [r, g, b], flank, lip, barrel, hub radius, lug count, cap } — straight spokes from the hub to the rim, gently concave face */
  function rimGeo(o) {
    const b = new Bld(true), h = o.rw / 2, fo = h + 0.004, rr = o.rr, BR = o.barrel || [0.2, 0.205, 0.215], MC = o.face, FL = o.flank || o.face, DK = [0.05, 0.05, 0.055], LP = o.lip || o.face;
    lathe(b, [[rr - 0.016, fo - 0.012], [rr - 0.005, fo - 0.004], [rr, fo], [rr + 0.001, fo - 0.008], [rr - 0.006, fo - 0.016]], 72, LP);
    lathe(b, [[rr - 0.006, fo - 0.016], [rr - 0.02, fo - 0.03], [rr - 0.024, h * 0.4], [rr - 0.04, h * 0.1], [rr - 0.04, -h * 0.55], [rr - 0.02, -h * 0.8], [rr - 0.004, -h * 0.98]], 60, BR);
    lathe(b, [[rr - 0.04, -h * 0.4], [0.05, -h * 0.4]], 30, DK);
    const N = 7, dep = o.depth || 0.035, hubR = o.hub || 0.075, ro = rr - 0.018, nS = o.split || 1;
    for (let k = 0; k < o.n; k++) for (let sI = 0; sI < nS; sI++) {
      const sd = nS === 1 ? 0 : sI === 0 ? -1 : 1, pts = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, r = lerp(hubR - 0.005, ro, t), lat = sd * lerp(o.gap ? o.gap[0] : 0.01, o.gap ? o.gap[1] : 0.03, t), hw = lerp(o.sw[0], o.sw[1], t), a0 = k * 2 * PI / o.n + PI / 2 + (o.twist || 0) * t;
        const wf = fo - 0.006 - (o.dish || 0.014) * Math.sin(PI * Math.min(t * 1.1, 1)) - 0.004 * t;
        pts.push([r, a0 + Math.atan2(lat - hw, r), a0 + Math.atan2(lat + hw, r), wf]);
      }
      const v = (r, a, w, c, nx, ny, nz) => { b.col = c; return b.v(Math.cos(a) * r, Math.sin(a) * r, w, nx, ny, nz); };
      for (let i = 0; i < N; i++) {
        const [r0, l0, h0, w0] = pts[i], [r1, l1, h1, w1] = pts[i + 1];
        let a = v(r0, l0, w0, MC, 0, 0, 1), c = v(r0, h0, w0, MC, 0, 0, 1), d = v(r1, h1, w1, MC, 0, 0, 1), e = v(r1, l1, w1, MC, 0, 0, 1); b.tri(a, d, c); b.tri(a, e, d);
        for (const [s0, s1] of [[l0, l1], [h0, h1]]) {
          const am = (s0 + s1) / 2 + (s0 === l0 ? -PI / 2 : PI / 2), nx = Math.cos(am), ny = Math.sin(am);
          a = v(r0, s0, w0, FL, nx, ny, 0); c = v(r0, s0, w0 - dep, FL, nx, ny, 0); d = v(r1, s1, w1 - dep, FL, nx, ny, 0); e = v(r1, s1, w1, FL, nx, ny, 0);
          s0 === l0 ? (b.tri(a, c, d), b.tri(a, d, e)) : (b.tri(a, d, c), b.tri(a, e, d));
        }
      }
    }
    lathe(b, [[0.0, fo + 0.002], [hubR * 0.42, fo + 0.002], [hubR * 0.45, fo - 0.001], [hubR * 0.55, fo - 0.004], [hubR, fo - 0.008], [hubR + 0.012, fo - 0.022], [hubR + 0.014, fo - 0.045]], 36, o.hubC || MC);
    lathe(b, [[0, fo + 0.0035], [hubR * 0.36, fo + 0.0035], [hubR * 0.4, fo + 0.001]], 30, o.cap || [0.08, 0.08, 0.085]);
    const nl = o.lugs || 5, lr = hubR * 0.72;
    for (let k = 0; k < nl; k++) { const a = k * 2 * PI / nl + PI / nl; b.col = [0.7, 0.71, 0.73]; b.add(new T.CylinderGeometry(0.0095, 0.0095, 0.012, 6).rotateX(PI / 2), M4(Math.cos(a) * lr, Math.sin(a) * lr, fo - 0.002)); }
    return b.geo();
  }
  // brake: vented disc with a dark hat and a caliper (colour cal, pistons count by size), or a drum (o.drum); they turn but do not spin
  function brakeGeo(rd, w, o) {
    const b = new Bld(true), wc = w / 2 - 0.09, th = o.th || 0.028, DI = [0.36, 0.36, 0.37], HT = [0.12, 0.12, 0.12];
    if (o.drum) { lathe(b, [[0, wc + 0.02], [rd * 0.5, wc + 0.02], [rd, wc + 0.012], [rd + 0.004, wc - 0.03], [rd + 0.004, wc - 0.07]], 40, [0.16, 0.16, 0.165]); return b.geo(); }
    lathe(b, [[0.09, wc + th / 2], [rd, wc + th / 2], [rd, wc - th / 2], [0.09, wc - th / 2]], 56, DI);
    lathe(b, [[0, wc + th / 2 + 0.03], [0.07, wc + th / 2 + 0.03], [0.08, wc + th / 2 + 0.01], [0.09, wc + th / 2]], 30, HT);
    if (o.slots) for (let k = 0; k < 12; k++) { const a = k * 2 * PI / 12; b.col = [0.12, 0.12, 0.12]; b.add(new T.BoxGeometry(0.05, 0.003, 0.001).rotateZ(a + 0.5), M4(Math.cos(a) * (rd - 0.035), Math.sin(a) * (rd - 0.035), wc + th / 2 + 0.0006)); }
    const ac = PI * 0.86, span = o.span || 0.5, r0 = rd - (o.cw || 0.05), r1 = rd + 0.016, wz0 = wc - th / 2 - 0.026, wz1 = wc + th / 2 + 0.03;
    const sh = new T.Shape(); sh.absarc(0, 0, r1, ac - span / 2, ac + span / 2, false); sh.absarc(0, 0, r0, ac + span / 2, ac - span / 2, true);
    b.col = o.cal || [0.3, 0.31, 0.33]; b.add(new T.ExtrudeGeometry(sh, { depth: wz1 - wz0, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.007, bevelSegments: 2, curveSegments: 10 }), M4(0, 0, wz0));
    return b.geo();
  }

  // ---------------------------------------------------------------- materials ----------------------------------------------------------------
  function iblFix(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', T.ShaderChunk.lights_fragment_maps.replace('iblIrradiance +=', 'iblIrradiance += 0.2 *')); }
  function paintFix(sh) {
    iblFix(sh); sh.fragmentShader = sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float pw = smoothstep( 0.55, 0.8, min( diffuse.r, min( diffuse.g, diffuse.b ) ) );\n\tvec4 diffuseColor = vec4( diffuse * ( 1.0 - ( 0.4 - 0.2 * pw ) * smoothstep( 0.15, 0.6, max( diffuse.r, max( diffuse.g, diffuse.b ) ) ) ), opacity );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= 1.0 - pw;')
      .replace('#include <lights_fragment_end>', 'irradiance *= 1.0 - 0.3 * pw; radiance *= 1.0 - 0.45 * pw;\n\t#ifdef CLEARCOAT\n\tclearcoatRadiance *= 1.0 - 0.45 * pw;\n\t#endif\n#include <lights_fragment_end>');
  }
  function pbr(o, e, fix) { const m = new (o.clearcoat || o.transmission ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)(o); m.envMapIntensity = m.userData.e = e; m.onBeforeCompile = fix || iblFix; return m; }
  // honeycomb for grilles and intakes (canvas; none outside a browser)
  let HC = null;
  function honeycomb() {
    if (HC || typeof document === 'undefined') return HC;
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 56; const g = cv.getContext('2d'); g.fillStyle = '#2c2d31'; g.fillRect(0, 0, 64, 56); g.fillStyle = '#040405';
    const hex = (cx, cy, r) => { g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * PI / 3; g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); g.fill(); };
    for (const [cx, cy] of [[0, 0], [32, 0], [64, 0], [16, 28], [48, 28], [0, 56], [32, 56], [64, 56]]) hex(cx, cy, 13.5);
    HC = new T.CanvasTexture(cv); HC.encoding = T.sRGBEncoding; HC.wrapS = HC.wrapT = T.RepeatWrapping; HC.anisotropy = 4; return HC;
  }

  /* assemble(s, G, M, o): G = { body: {key: geometry}, wheel: [front, rear] each { tyre, rim, brake, w, zo (outer face from the centre) } },
     M = materials by key; o = { R0 (shape-frame tyre radius), nose, tail (shape x), mount [x, y, z], eyeY, gauges, hide [keys hidden in the
     cockpit], skipDriver [keys left out when driven], env [keys whose reflections dim at night], shadow [keys casting shadows], tilt } */
  function assemble(s, G, M, o) {
    const g = new T.Group(), body = new T.Group(); body.position.set(s.a, s.R - o.R0, 0); g.add(body);
    const hidden = [];
    for (const k in G.body) {
      if (driverMode && o.skipDriver && o.skipDriver.includes(k)) continue;
      const m = new T.Mesh(G.body[k], M[o.alias && o.alias[k] || k]); m.castShadow = o.shadow.includes(k); body.add(m);
      if (o.hide.includes(k)) hidden.push(m);
    }
    const wheels = [], steer = [];
    for (let r = 0; r < 2; r++) for (const sd of [-1, 1]) {
      const W = G.wheel[r], piv = new T.Group(), spin = new T.Group(), zo = W.zo - W.w / 2 - s.track / 2;
      piv.position.set(r ? -s.b : s.a, s.R, sd * s.track / 2); piv.add(spin); g.add(piv); wheels.push(spin); if (!r) steer.push(piv);
      const ty = new T.Mesh(W.tyre, M.tyre), rm = new T.Mesh(W.rim, M.rim), br = new T.Mesh(W.brake, M.disc); ty.castShadow = true;
      for (const m of [ty, rm]) { m.position.z = sd * zo; if (sd < 0) m.rotation.y = PI; spin.add(m); }
      br.position.z = sd * zo; br.scale.z = sd; piv.add(br);
    }
    let beam = null;
    const setLights = (on, beams) => {
      if (beams && !beam && B.headBeam) beam = B.headBeam(g, s.a + o.nose); if (beam) beam.visible = !!beams;
      M.lampN.color.setScalar(on ? 1 : 0.07); for (const k of o.env) if (M[k]) M[k].envMapIntensity = M[k].userData.e * (on ? (beams ? 0.25 : 0.35) : 1);
    };
    setLights(false);
    const cockpit = driverMode ? B.makeCockpit(g, { mount: new T.Vector3(o.mount[0], o.mount[1], o.mount[2]).add(body.position), eyeY: body.position.y + o.eyeY, hiddenInside: hidden, gauges: !!o.gauges, tilt: o.tilt }) : null;
    return { group: g, wheels, steer, brake: M.brake, setLights, noseX: s.a + o.nose, tailX: s.a + o.tail, cockpit, body };
  }
  let driverMode = false;
  const withDriver = (d, f) => { driverMode = !!d; try { return f(); } finally { driverMode = false; } };

  B.fordKit = { rbox, slab, mono, sstep, lerp, clamp, lin, Bld, M4, sd2, sdLine, sdRBox, rounded, nrm3, sweep, vPatch, mirror, mark, V2, lathe, loft, probe, tyreGeo, rimGeo, brakeGeo, iblFix, paintFix, pbr, honeycomb, assemble, withDriver };

  // ================================================================ Mustang shape (shape frame) ================================================================
  const R0 = 0.343, XF = 0.46, XB = -3.24;            // tyre radius of the shape, front and rear cap bases
  const NOSE = XF + 0.47, TAIL = XB - 0.58;
  const kx = (pts) => mono(pts);
  // key curves along x
  const yF = kx([[XF, 0.17], [0.2, 0.15], [-0.5, 0.14], [-2.4, 0.14], [-2.9, 0.17], [XB, 0.215]]);
  const zS = kx([[XF, 0.83], [0.1, 0.86], [-0.45, 0.87], [-2.3, 0.875], [-2.72, 0.895], [XB, 0.86]]);
  const yS = kx([[XF, 0.24], [0, 0.235], [-0.5, 0.225], [-2.3, 0.225], [-2.75, 0.245], [XB, 0.27]]);
  const zM = kx([[XF, 0.88], [0.15, 0.915], [0, 0.925], [-0.45, 0.905], [-1.2, 0.895], [-1.9, 0.9], [-2.35, 0.935], [-2.72, 0.958], [-3.0, 0.95], [XB, 0.918]]);
  const yM = kx([[XF, 0.43], [-1.5, 0.41], [XB, 0.44]]);
  const yL = kx([[XF, 0.66], [0.1, 0.675], [-0.45, 0.645], [-1.2, 0.665], [-1.9, 0.71], [-2.3, 0.75], [-2.6, 0.79], [XB, 0.80]]);
  const cL = kx([[0.1, 0], [-0.4, 1], [-2.3, 1], [-2.6, 0.4], [-3.0, 0.2], [XB, 0.2]]);
  const yJ = kx([[XF, 0.855], [0.2, 0.882], [0, 0.897], [-0.5, 0.93], [-1.0, 0.952], [-1.5, 0.962], [-2.2, 0.972], [-2.7, 0.99], [-3.0, 0.995], [XB, 0.985]]);
  const zJ = kx([[XF, 0.865], [0.2, 0.895], [0, 0.905], [-0.35, 0.895], [-0.9, 0.878], [-1.6, 0.878], [-2.2, 0.9], [-2.75, 0.935], [-3.0, 0.932], [XB, 0.905]]);
  const zG = kx([[XF, 0.73], [0, 0.75], [-0.5, 0.755], [-0.8, 0.765], [-1.0, 0.765], [-1.6, 0.755], [-2.3, 0.75], [-2.8, 0.77], [XB, 0.78]]);
  const yG = kx([[XF, 0.843], [0.2, 0.87], [0, 0.885], [-0.5, 0.918], [-0.72, 0.95], [-1.0, 0.982], [-1.5, 0.995], [-2.4, 1.008], [-2.8, 1.018], [XB, 1.015]]);
  const zR = kx([[XF, 0.52], [0, 0.54], [-0.41, 0.57], [-0.86, 0.665], [-0.98, 0.65], [-1.28, 0.615], [-1.63, 0.565], [-1.98, 0.55], [-2.26, 0.55], [-2.66, 0.585], [-3, 0.63], [XB, 0.655]]);
  const yR = kx([[XF, 0.876], [0.2, 0.905], [0, 0.92], [-0.41, 0.955], [-0.86, 0.99], [-0.98, 1.05], [-1.28, 1.19], [-1.63, 1.33], [-1.88, 1.343], [-2.08, 1.335], [-2.26, 1.30], [-2.58, 1.19], [-2.9, 1.09], [-3.12, 1.05], [XB, 1.035]]);
  const yT = kx([[XF, 0.89], [0.2, 0.928], [0, 0.945], [-0.41, 0.97], [-0.74, 0.985], [-0.84, 1.03], [-1.13, 1.17], [-1.43, 1.315], [-1.58, 1.355], [-1.78, 1.376], [-1.93, 1.381], [-2.08, 1.376], [-2.22, 1.355], [-2.58, 1.24], [-2.9, 1.135], [-3.15, 1.07], [XB, 1.05]]);
  const dome = kx([[XF, 0.0], [0.36, 0.009], [0.22, 0.019], [0.05, 0.024], [-0.2, 0.022], [-0.68, 0.012], [-0.84, 0]]);      // hood power dome height
  const zQ = kx([[XF, 0.24], [-0.52, 0.26], [-0.93, 0.3], [XB, 0.3]]);
  function keys(x) {
    const F = yF(x), s = zS(x), sy = yS(x), m = zM(x), my = yM(x), ly = yL(x), j = zJ(x), jy = yJ(x), t = yT(x), r = zR(x), ry = Math.min(yR(x), t - 0.004);
    const lz = lerp(m, j, (ly - my) / Math.max(jy - my, 0.05)) + 0.018 * cL(x) + 0.004, dm = dome(x);
    const qy = lerp(ry, t, 0.86) - dm, gz = zG(x), gy = Math.min(yG(x), ry - 0.004);
    return [[0, F, 0, 1, 0], [s - 0.07, F + 0.012], [s, sy, 0], [m, my], [lz, ly, 1], [j, jy, 1], [gz, gy, 1], [r, ry, 0], [zQ(x), qy, clamp(dm / 0.014, 0, 1)], [0, t, 0, -1, 0]];
  }
  const ROWS = [3, 3, 5, 6, 6, 3, 7, 6, 8];
  function skinStations() {
    const h = (x) => x > 0.3 ? 0.014 : x > -0.5 ? 0.02 : x > -2.4 ? 0.024 : x > -3.0 ? 0.018 : 0.014, S = [];
    for (let x = XF; x > XB + 0.005; x -= h(x)) S.push(x); S.push(XB); return S;
  }
  // caps: keys F0 F1 S M L J G R Q T
  const CAPF = { n: 22, D: [0.2, 0.25, 0.32, 0.385, 0.45, 0.475, 0.44, 0.40, 0.38, 0.375], P: [2.0, 2.0, 2.1, 2.15, 2.2, 2.2, 2.25, 2.3, 2.4, 2.4],
    DY: [0.02, 0.02, 0.0, 0.0, -0.012, -0.075, -0.062, -0.056, -0.054, -0.054], CY: [0, 0, 0, 0, 0, -0.004, -0.012, -0.014, -0.014, -0.014] };
  const CAPR = { n: 22, D: [0.42, 0.47, 0.53, 0.565, 0.548, 0.588, 0.55, 0.50, 0.486, 0.48], P: [2.8, 2.8, 3.0, 3.2, 3.2, 3.1, 2.8, 2.6, 2.5, 2.5],
    DY: [0.10, 0.08, 0.05, 0.01, 0.0, 0.004, -0.004, -0.008, -0.008, -0.008], CY: [0, 0, 0, 0, 0, 0.0, 0.008, 0.01, 0.01, 0.01] };

  // ---- outlines ----
  const arch = (cx, r, ext) => { const p = []; for (let k = 0; k <= 24; k++) { const a = PI * (-0.08 + 1.16 * k / 24); p.push([cx + Math.cos(a) * r * (a > PI / 2 ? 1 : ext), R0 + Math.sin(a) * r]); } p.push([cx - r, -0.3], [cx + r * ext, -0.3]); return p.reverse(); };
  const OL = {
    archF: arch(0, 0.405, 1.04), archR: arch(-2.72, 0.415, 1.0),
    // side windows (door glass and the fixed quarter, one opening; a black bar splits them)
    dlo: rounded([[-0.96, 1.004], [-1.58, 1.30], [-1.98, 1.322], [-2.26, 1.27], [-2.644, 1.06], [-2.612, 1.028]], [0.03, 0.12, 0.10, 0.06, 0.02, 0.02], 5),
    // front view (z, y)
    head: rounded([[0.42, 0.775], [0.74, 0.812], [0.86, 0.80], [0.89, 0.765], [0.78, 0.738], [0.56, 0.712], [0.455, 0.69]], [0.015, 0.05, 0.03, 0.02, 0.04, 0.03, 0.012], 3),
    grille: rounded([[0, 0.748], [0.40, 0.748], [0.50, 0.665], [0.565, 0.47], [0.53, 0.41], [0, 0.395], [-0.53, 0.41], [-0.565, 0.47], [-0.50, 0.665], [-0.40, 0.748]], [0.01, 0.03, 0.04, 0.06, 0.04, 0.01, 0.04, 0.06, 0.04, 0.03], 4),
    side: rounded([[0.615, 0.535], [0.80, 0.565], [0.835, 0.53], [0.64, 0.50]], [0.015, 0.02, 0.02, 0.015], 3),
    lowerC: rounded([[0, 0.345], [0.52, 0.345], [0.70, 0.37], [0.76, 0.32], [0.62, 0.26], [0, 0.255], [-0.62, 0.26], [-0.76, 0.32], [-0.70, 0.37], [-0.52, 0.345]], 0.025, 3),
    // rear view (z, y)
    tail: rounded([[0.40, 0.94], [0.80, 0.94], [0.87, 0.90], [0.86, 0.785], [0.72, 0.77], [0.42, 0.78]], [0.02, 0.05, 0.04, 0.04, 0.02, 0.02], 4),
    tailPanel: rounded([[0, 0.922], [0.84, 0.922], [0.84, 0.79], [0, 0.785]], 0.01, 2),
    tailS: [[-3.36, 0.95], [-3.62, 0.94], [-3.70, 0.79], [-3.48, 0.80]],
    plateR: [[-0.155, 0.45], [0.155, 0.45], [0.155, 0.60], [-0.155, 0.60]],
    diff: rounded([[0, 0.325], [0.62, 0.32], [0.80, 0.30], [0.82, 0.15], [0, 0.15], [-0.82, 0.15], [-0.80, 0.30], [-0.62, 0.32]], 0.03, 3),
    // plan view (x, z): hood heat extractors
    vent: rounded([[0.60, 0.39], [0.58, 0.56], [0.40, 0.585], [0.28, 0.56], [0.30, 0.40], [0.45, 0.375]], 0.035, 3),
  };

  function regions(sf) {
    const R = [], fld = (f, cut = true) => ({ f, cut }), reg = (m, p, box, ...c) => R.push({ m, p, box, c: c.map((q) => (q.f ? [q, 1] : q)) });
    // wheel openings (the floor stays under the cabin)
    for (const a of [OL.archF, OL.archR]) { const g = sd2(a); reg(null, 9, [-3.3, 0.5, -0.1, 0.85, 0.5, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.6 - z, false)); }
    // side windows: black surround, then glass; black bar between door glass and quarter glass
    const dl = sd2(OL.dlo), dlo = fld((x, y) => dl(x, y)), dlo2 = fld((x, y) => dl(x, y) + 0.014), zs = fld((x, y, z) => 0.5 - z, false), bx = [-2.75, -0.85, 0.98, 1.34, 0.5, 0.85];
    reg('gloss', 5, bx, dlo, zs); reg('glass', 6, bx, dlo2, zs);
    const bF = fld(sdLine(-2.33, 1.03, -2.27, 1.25)), bR = fld(sdLine(-2.302, 1.25, -2.362, 1.03)); reg('gloss', 7, bx, dlo2, zs, [bF, -1], [bR, -1]);
    // windscreen (frit border) and cowl
    const xb = (z) => -0.75 - 0.11 * (z / 0.7) * (z / 0.7), xtp = (z) => -1.51 - 0.10 * (z / 0.6) * (z / 0.6), up = fld((x, y) => 0.96 - y, false);
    const wB = fld((x, y, z) => x - xb(z)), wT = fld((x, y, z) => xtp(z) - x), wS = fld((x, y, z) => z - zR(x) + 0.02);
    const wB2 = fld((x, y, z) => x - xb(z) + 0.03), wT2 = fld((x, y, z) => xtp(z) - x + 0.06), wS2 = fld((x, y, z) => z - zR(x) + 0.05), wbx = [-1.7, -0.68, 0.96, 1.4, 0, 0.75];
    reg('gloss', 4, wbx, wB, wT, wS, up); reg('glass', 5, wbx, wB2, wT2, wS2, up);
    const cw = fld((x, y, z) => x - (xb(z) + 0.075)); reg('trim', 4, [-0.93, -0.63, 0.94, 1.06, 0, 0.74], cw, [wB, -1], fld((x, y, z) => z - zR(x) + 0.01));
    // fastback rear screen
    const xrt = (z) => -2.17 + 0.06 * (z / 0.55) * (z / 0.55), xrb = (z) => -3.14 + 0.12 * (z / 0.62) * (z / 0.62), rbx = [-3.2, -2.12, 1.03, 1.38, 0, 0.7];
    const rT = fld((x, y, z) => x - xrt(z)), rB = fld((x, y, z) => xrb(z) - x), rS = fld((x, y, z) => z - zR(x) + 0.025);
    const rT2 = fld((x, y, z) => x - xrt(z) + 0.05), rB2 = fld((x, y, z) => xrb(z) - x + 0.04), rS2 = fld((x, y, z) => z - zR(x) + 0.06);
    reg('gloss', 4, rbx, rT, rB, rS, up); reg('glass', 5, rbx, rT2, rB2, rS2, up);
    // front: headlamp lenses, grille and intakes (front view), black splitter lip
    const fv = (poly, xmin) => { const g = sd2(poly); return [fld((x, y, z) => g(z, y)), fld((x) => xmin - x, false)]; };
    reg('hlens', 6, [0.45, 1.0, 0.68, 0.84, 0.42, 0.92], ...fv(OL.head, 0.5));
    reg(null, 6, [0.5, 1.0, 0.38, 0.78, 0, 0.6], ...fv(OL.grille, 0.6));
    reg(null, 6, [0.5, 1.0, 0.45, 0.6, 0.58, 0.86], ...fv(OL.side, 0.55));
    reg(null, 6, [0.5, 1.0, 0.24, 0.38, 0, 0.78], ...fv(OL.lowerC, 0.55));
    reg('gloss', 5, [0.45, 1.0, 0.1, 0.262, 0, 0.9], fld((x, y) => y - 0.255), fld((x) => 0.50 - x, false));
    // hood heat extractors (plan view)
    const vt = sd2(OL.vent); reg(null, 6, [0.25, 0.65, 0.8, 1.0, 0.35, 0.6], fld((x, y, z) => vt(x, z)), fld((x, y) => 0.86 - y, false));
    // rear: tail lamp lenses (rear and side view), plate recess, diffuser
    const tr = sd2(OL.tail), tp = sd2(OL.tailPanel); reg('gloss', 5, [-4.0, -3.5, 0.76, 0.96, 0, 0.9], fld((x, y, z) => tp(z, y)), fld((x) => x + 3.62, false));
    reg('trim', 5, [-2.35, -0.38, 0.1, 0.27, 0.7, 1.0], fld((x, y) => y - 0.255), fld((x, y, z) => 0.75 - z, false));
    reg('tlens', 6, [-4.0, -3.5, 0.74, 0.96, 0.35, 0.9], fld((x, y, z) => tr(z, y)), fld((x) => x + 3.62, false));
    const pr = sd2(OL.plateR); reg('trim', 5, [-4.0, -3.6, 0.42, 0.63, 0, 0.18], fld((x, y, z) => pr(z, y) - 0.012), fld((x) => x + 3.68, false));
    const df = sd2(OL.diff); reg('trim', 5, [-4.0, -3.3, 0.1, 0.34, 0, 0.86], fld((x, y, z) => df(z, y)), fld((x) => x + 3.55, false));
    void sf; return R;
  }

  // ================================================================ parts ================================================================
  const TB = [6, 0.2, 0.12];
  function parts(bl, sf) {
    const { paint, trim, gloss, chrome, house, lamp, lampN, brake, under, inter, interWheel, plate, screen, mesh, dark } = bl;
    const { sideZ, topY, faceX, rearX, nFace } = sf;
    // ---- wheel wells: painted return at the lip, dark liner to the inner wall ----
    for (const poly of [OL.archF, OL.archR]) {
      const arc = poly.filter((q) => q[1] > 0.22), cx = arc.reduce((a, q) => a + q[0], 0) / arc.length, cy = R0, [o, io] = mark(under), [o2, io2] = mark(paint);
      const path = arc.map((q) => [q[0], q[1], sideZ(q[0], q[1], 0.9)]);
      for (const [b, z0, z1] of [[paint, 0, 0.02], [under, 0.018, 0.30]]) {
        const s0 = b.p.length / 3;
        for (const q of path) { const nx = cx - q[0], ny = cy - q[1], l = Math.hypot(nx, ny); if (b.c) b.col = [0.7, 0.7, 0.7]; b.v(q[0], q[1], q[2] - z0, nx / l, ny / l, 0); b.v(q[0], q[1], b === paint ? q[2] - z1 : Math.min(q[2] - z1, 0.64), nx / l, ny / l, 0); }
        for (let i = 0; i < path.length - 1; i++) { const A = s0 + i * 2; b.tri(A, A + 2, A + 3); b.tri(A, A + 3, A + 1); }
      }
      const s0 = under.p.length / 3; under.v(cx, R0, 0.64, 0, 0, 1); for (const q of arc) under.v(q[0], q[1], 0.64, 0, 0, 1); for (let i = 1; i < arc.length; i++) under.tri(s0, s0 + i, s0 + i + 1);
      mirror(under, o, io); mirror(paint, o2, io2);
    }
    // ---- grille: recessed honeycomb, black surround; lower intake and side intakes with mesh and a bar ----
    { const [om, im] = mark(mesh), [og, ig] = mark(gloss);
      const half = (poly) => poly.filter((q) => q[0] >= -1e-6);
      vPatch(mesh, OL.grille, 2, 1, (z, y) => faceX(z, y, 0.9) - 0.055, [1, 0, 0], 0.02, 0.02, 30);
      vPatch(mesh, OL.lowerC, 2, 1, (z, y) => faceX(z, y, 0.9) - 0.04, [1, 0, 0], 0.02, 0.02, 30);
      vPatch(mesh, OL.side, 2, 1, (z, y) => faceX(z, y, 0.85) - 0.05, [1, 0, 0], 0.02, 0.02, 30);
      // grille surround (a thin dark lip all round the opening), and the side intakes' horizontal blade
      const loop = []; for (let k = 0; k < OL.grille.length; k++) { const A = OL.grille[k], C = OL.grille[(k + 1) % OL.grille.length]; for (let t = 0; t < 1; t += 0.34) { const z = lerp(A[0], C[0], t), y = lerp(A[1], C[1], t); loop.push([faceX(z, y, 0.9) - 0.004, y, z]); } }
      mirror(mesh, om, im);
      sweep(trim, loop, [[0.006, -0.006], [0.008, 0], [0.006, 0.006], [-0.03, 0.007], [-0.03, -0.007]], () => [1, 0, 0], true);
      const [og2, ig2] = mark(gloss);
      { const [ol, il] = mark(lamp), pts = []; for (let k = 0; k <= 6; k++) { const z = lerp(0.64, 0.81, k / 6), y = lerp(0.515, 0.545, k / 6); pts.push(new T.Vector3(faceX(z, y, 0.85) - 0.015, y, z)); } lamp.col = [0.95, 0.97, 1]; lamp.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 12, 0.007, 6, false), new T.Matrix4()); mirror(lamp, ol, il); }
      mirror(gloss, og2, ig2); void half; void og; void ig; }
    // ---- headlamps: dark housing behind the clear lens, LED projector, three slanted LED bars, amber side marker ----
    { const [oh, ih] = mark(house), [ol, il] = mark(lamp), [on, inn] = mark(lampN), [oc, ic] = mark(chrome);
      for (const [z, y, r] of [[0.75, 0.775, 0.03], [0.62, 0.762, 0.026]]) {
        const px = faceX(z, y, 0.85) - 0.038; house.col = [0.03, 0.035, 0.05]; house.add(new T.SphereGeometry(r, 18, 10, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2), M4(px, y, z));
        chrome.add(new T.TorusGeometry(r + 0.012, 0.004, 6, 24).rotateY(PI / 2), M4(px + 0.004, y, z));
        lampN.col = [1.4, 1.36, 1.3]; lampN.add(new T.CircleGeometry(r * 0.85, 18).rotateY(PI / 2), M4(px + r + 0.002, y, z));
      }
      // three LED slashes in the lower inner corner (daytime running lamps): lit by day as well
      for (let k = 0; k < 3; k++) {
        const z0 = 0.505 + k * 0.05, y0 = 0.716 + k * 0.004, a = new T.Vector3(faceX(z0, y0, 0.85) - 0.012, y0, z0), c = new T.Vector3(faceX(z0 + 0.03, y0 + 0.042, 0.85) - 0.012, y0 + 0.042, z0 + 0.03);
        lamp.col = [0.95, 0.97, 1]; lamp.add(new T.TubeGeometry(new T.LineCurve3(a, c), 2, 0.0065, 6, false), new T.Matrix4());
      }
      // eyebrow light guide along the top edge
      { const pts = []; for (let k = 0; k <= 8; k++) { const z = lerp(0.50, 0.85, k / 8), y = lerp(0.776, 0.79, k / 8) - (k === 8 ? 0.012 : 0); pts.push(new T.Vector3(faceX(z, y, 0.85) - 0.012, y, Math.min(z, sideZ(0.6, y, 0.9) - 0.01))); } lamp.col = [0.9, 0.94, 1]; lamp.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, 0.0042, 5, false), new T.Matrix4()); }
      lampN.col = [4.5, 2.1, 0.25]; { const mx = 0.68, my = 0.60; lampN.add(new T.BoxGeometry(0.06, 0.016, 0.004), M4(mx, my, sideZ(mx, my, 0.85) + 0.0005, 0, 0, 0)); }
      mirror(house, oh, ih); mirror(lamp, ol, il); mirror(lampN, on, inn); mirror(chrome, oc, ic); }
    // ---- tail lamps: three vertical bars a side in the dark housing (tail glow lampN, brake core), reverse lamp strip ----
    { const [on, inn] = mark(lampN), [ob, ib] = mark(brake), [oh, ih] = mark(house);
      const zs = [0.50, 0.62, 0.74], yTop = () => 0.925, yBot = () => 0.795;
      for (const z of zs) {
        for (const [dz, b, prof, col] of [[0, lampN, [[0.022, 0.004], [0.022, -0.006], [-0.022, -0.006], [-0.022, 0.004]], TB], [0.004, brake, [[0.009, 0.003], [0.009, -0.004], [-0.009, -0.004], [-0.009, 0.003]], null]]) {
          const path = []; for (let k = 0; k <= 6; k++) { const y = lerp(yBot(z), yTop(z), k / 6), zz = z + (y - 0.86) * 0.45; path.push([rearX(zz, y, -3.8) + 0.014 - dz, y, zz]); }
          if (col) b.col = col; sweep(b, path, prof, () => [0, 0, 1], false);
        }
      }
      house.col = [0.75, 0.75, 0.78]; { const path = []; for (let z = 0.44; z <= 0.80; z += 0.03) path.push([rearX(z, 0.79, -3.8) + 0.02, 0.775, z]); sweep(house, path, [[0.001, 0.004], [0.001, -0.004], [-0.004, -0.004], [-0.004, 0.004]], () => [-1, 0, 0], false); }
      mirror(lampN, on, inn); mirror(brake, ob, ib); mirror(house, oh, ih);
      // rear reflectors low on the bumper corners, high-mount stop lamp under the rear screen's top edge
      lampN.col = [1.6, 0.05, 0.03]; const [o2, i2] = mark(lampN); { const z = 0.80, y = 0.42; lampN.add(new T.BoxGeometry(0.004, 0.02, 0.09), M4(rearX(z, y, -3.8) - 0.001, y, z, 0, -0.5, 0)); } mirror(lampN, o2, i2);
      brake.add(new T.BoxGeometry(0.02, 0.008, 0.34), M4(-2.23, topY(-2.23, 0, 1.33) - 0.03, 0, 0, 0, -0.35)); }
    // ---- door mirrors: body-colour cap on a black sail, glass facing back, indicator strip ----
    { const [op, ip] = mark(paint), [ot, it] = mark(trim), [oc, ic] = mark(chrome), [ol, il] = mark(lampN), cx = -1.06, cy = 1.05, cz = 0.96, m = M4(cx, cy, cz, 0, 0.12, 0.05, 0.062, 0.045, 0.085);
      paint.col = [1, 1, 1]; paint.add(new T.SphereGeometry(1, 26, 10, 0, 2 * PI, 0, 0.56 * PI), m); trim.add(new T.SphereGeometry(1, 26, 8, 0, 2 * PI, 0.56 * PI, 0.44 * PI), m);
      chrome.add(new T.CircleGeometry(1, 26).rotateY(-PI / 2), M4(cx - 0.048, cy + 0.002, cz + 0.004, 0, 0.12, 0.05, 1, 0.034, 0.062));
      trim.add(new T.CircleGeometry(1, 26).rotateY(-PI / 2), M4(cx - 0.046, cy + 0.002, cz + 0.004, 0, 0.12, 0.05, 1, 0.039, 0.069));
      lampN.col = [4.5, 2.1, 0.25]; lampN.add(new T.BoxGeometry(0.03, 0.006, 0.08), M4(cx + 0.02, cy - 0.04, cz + 0.02, 0, 0.12, 0));
      trim.add(new T.BoxGeometry(0.05, 0.022, 0.09), M4(-1.05, 1.03, 0.9, 0, 0, 0.08));
      mirror(paint, op, ip); mirror(trim, ot, it); mirror(chrome, oc, ic); mirror(lampN, ol, il); }
    // ---- door handles: flush pull with a dark recess ----
    { const [ou, iu] = mark(under), [op, ip] = mark(paint), x0 = -2.13, x1 = -1.94, yh = 0.905;
      const s0 = under.p.length / 3; const cx = (x0 + x1) / 2; under.v(cx, yh, sideZ(cx, yh, 0.9) + 0.0012, 0, 0, 1);
      for (let k = 0; k <= 24; k++) { const a = k / 24 * 2 * PI, x = cx + Math.cos(a) * 0.1, y = yh + Math.sin(a) * 0.022; under.v(x, y, sideZ(x, y, 0.9) + 0.0012, 0, 0, 1); if (k) under.tri(s0, s0 + k, s0 + k + 1); }
      const g = []; for (let k = 0; k <= 12; k++) { const x = lerp(x0 + 0.01, x1 - 0.01, k / 12), w = Math.sin(PI * (0.05 + 0.9 * k / 12)); g.push([x, yh + 0.004, sideZ(x, yh, 0.9) + 0.004 + 0.007 * w]); }
      sweep(paint, g, [[0.01, 0.004], [0.005, 0.009], [-0.004, 0.01], [-0.007, 0], [-0.004, -0.01], [0.005, -0.009]], () => [0, 0, 1], false);
      mirror(under, ou, iu); mirror(paint, op, ip); }
    // ---- shut lines ----
    { const [ou, iu] = mark(under), W2 = 0.0022;
      const line = (pts, P, nrmOf) => { sweep(under, pts.map(P), [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], nrmOf, false); };
      const sideP = (q) => [q[0], q[1], sideZ(q[0], q[1], 0.9)], sideN = () => [0, 0, 1], topP = (q) => [q[0], topY(q[0], q[1], 0.9), q[1]], upN = () => [0, 1, 0];
      const dens = (pts, n) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n; o.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]); } o.push(pts[pts.length - 1]); return o; };
      line(dens([[-0.94, 0.995], [-0.88, 0.90], [-0.84, 0.75], [-0.83, 0.55], [-0.84, 0.38], [-0.86, 0.27]], 4), sideP, sideN);               // door front
      line(dens([[-2.25, 1.01], [-2.29, 0.90], [-2.27, 0.70], [-2.23, 0.50], [-2.21, 0.27]], 4), sideP, sideN);                               // door rear
      line(dens([[-0.86, 0.27], [-1.5, 0.268], [-2.21, 0.27]], 8), sideP, sideN);                                                           // door bottom
      line(dens([[0.40, 0.66], [0.43, 0.56], [0.42, 0.45]], 4), sideP, sideN);                                                              // bumper / wing
      // hood: side edges and rear edge, deck lid
      line(dens([[-0.67, 0.70], [-0.3, 0.69], [-0.1, 0.665], [0.3, 0.62], [0.55, 0.58]], 8), topP, upN);
      line(dens([[-3.18, 0.66], [-3.4, 0.72], [-3.64, 0.75]], 6), topP, upN);
      mirror(under, ou, iu);
      line(dens([[-0.67, 0], [-0.668, 0.35], [-0.665, 0.69]], 8), topP, upN);
      line(dens([[-0.67, 0], [-0.668, 0.35], [-0.665, 0.69]], 8), (q) => [q[0], topY(q[0], q[1], 0.9), -q[1]], upN);
      // fuel door: left rear quarter only (round)
      const fd = []; for (let k = 0; k <= 24; k++) { const a = k / 24 * 2 * PI; fd.push([-2.52 + Math.cos(a) * 0.07, 0.885 + Math.sin(a) * 0.07]); }
      sweep(under, fd.map((q) => [q[0], q[1], -sideZ(q[0], q[1], 0.9)]), [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], () => [0, 0, -1], false);
    }
    // ---- hood heat extractors: dark tub with louvres ----
    { const [ou, iu] = mark(under), [og, ig] = mark(gloss);
      vPatch(under, OL.vent, 0, 2, (x, z) => topY(x, z, 0.9) - 0.05, [0, 1, 0], 0.02, 0.02, 1);
      for (let k = 0; k < 5; k++) { const x = lerp(0.33, 0.56, k / 4), z0 = 0.40, z1 = 0.555, path = []; for (let q = 0; q <= 6; q++) { const z = lerp(z0, z1, q / 6); path.push([x, topY(x, z, 0.9) - 0.012, z]); } sweep(gloss, path, [[0.012, 0.002], [0.012, -0.002], [-0.02, -0.002], [-0.02, 0.002]], () => [0.3, 1, 0], false); }
      { const [op, ip] = mark(paint), loop = OL.vent.map((q) => [q[0], topY(q[0], q[1], 0.9) + 0.004, q[1]]); paint.col = [1, 1, 1]; sweep(paint, loop, [[0.014, 0.0], [0.006, 0.012], [-0.006, 0.012], [-0.01, 0]], () => [0, 1, 0], true); mirror(paint, op, ip); }
      mirror(under, ou, iu); mirror(gloss, og, ig); }
    // ---- rear: quad tips, plate, plate lamps, diffuser fins ----
    { const [oc, ic] = mark(chrome), [ou, iu] = mark(under), [ot, it] = mark(trim);
      for (const z of [0.44, 0.57]) { const y = 0.25, x = rearX(z, 0.29, -3.8) + 0.04; chrome.add(new T.CylinderGeometry(0.05, 0.05, 0.08, 26, 1, true).rotateZ(PI / 2), M4(x - 0.03, y, z)); chrome.add(new T.TorusGeometry(0.05, 0.004, 6, 26).rotateY(PI / 2), M4(x - 0.07, y, z)); under.add(new T.CircleGeometry(0.047, 22).rotateY(-PI / 2), M4(x - 0.04, y, z)); }
      mirror(chrome, oc, ic); mirror(under, ou, iu); mirror(trim, ot, it);
      const s1 = plate.p.length / 3, P = (z, y) => [rearX(z, y, -3.8) - 0.006, y, z];
      for (let j = 0; j <= 3; j++) for (let i = 0; i <= 6; i++) { const z = lerp(-0.1525, 0.1525, i / 6), y = lerp(0.45, 0.602, j / 3), q = P(z, y); plate.v(q[0], q[1], q[2], -1, 0, 0); }
      for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const a = s1 + j * 7 + i; plate.tri(a, a + 8, a + 1); plate.tri(a, a + 7, a + 8); }
      lampN.col = [1, 0.95, 0.85]; for (const z of [-0.09, 0.09]) lampN.add(new T.BoxGeometry(0.006, 0.004, 0.03), M4(rearX(z, 0.61, -3.8) + 0.01, 0.612, z)); }
    // ---- deck-lid lip spoiler (body colour) ----
    { const [op, ip] = mark(paint), path = []; for (let k = 0; k <= 16; k++) { const z = 0.78 * k / 16, x = rearX(z, 1.0, -3.7); path.push([x + 0.012, topY(x + 0.02, z, 1.0) + 0.006, z]); }
      paint.col = [1, 1, 1]; sweep(paint, path, [[0.012, 0.008], [0.004, -0.03], [-0.004, -0.03], [-0.004, 0.0]], () => [0, 1, 0], false); mirror(paint, op, ip); }
    // ---- wipers and antenna-free roof ----
    for (const [z0, z1] of [[-0.6, 0.0], [0.02, 0.52]]) { const path = []; for (let k = 0; k <= 14; k++) { const z = lerp(z0, z1, k / 14), x = -0.73 - 0.11 * (z / 0.7) * (z / 0.7); path.push([x, topY(x, Math.abs(z), 1.0) + 0.012, z]); } sweep(trim, path, [[0.006, 0.003], [0.006, -0.003], [-0.003, -0.005], [-0.003, 0.005]], () => [0, 1, 0], false); }
    // ---- cabin: twin-cowl dash with the gauge hood, centre stack (screen, two round vents, toggle row), console, sport buckets, 2+2 rear seat ----
    { const C = (k) => { inter.col = [k * 0.6, k * 0.6, k * 0.63]; }, rb = (x, y, z, sx, sy, sz, r, rz, ry, rx) => inter.add(rbox(sx, sy, sz, r), M4(x, y, z, rx || 0, ry || 0, rz || 0));
      C(0.03); inter.add(new T.BoxGeometry(2.3, 0.03, 1.5), M4(-2.03, 0.23, 0)); inter.add(new T.BoxGeometry(0.03, 0.45, 1.5), M4(-0.9, 0.45, 0, 0, 0, 0.5));   // footwell / firewall                                                 // carpet
      // dash: side profile from the windscreen base over the top, down the face to the knee bolster, extruded across the cabin
      C(0.045); inter.add(slab([[-0.78, 0.985], [-0.96, 0.975], [-1.06, 0.965], [-1.105, 0.935], [-1.12, 0.86], [-1.1, 0.74], [-1.06, 0.58], [-0.96, 0.52], [-0.8, 0.55]], -0.84, 0.84, 0.02), new T.Matrix4());
      C(0.06); for (const z of [-0.37, 0.37]) inter.add(slab([[-0.98, 0.975], [-1.06, 1.05], [-1.17, 1.062], [-1.23, 1.05], [-1.235, 1.03], [-1.11, 1.02], [-1.04, 0.975]], z - 0.2, z + 0.2, 0.018), new T.Matrix4());    // twin cowls
      C(0.02); for (const z of [-0.37]) inter.add(new T.PlaneGeometry(0.36, 0.13).rotateY(-PI / 2), M4(-1.13, 0.96, z, 0, 0, -0.1));   // cluster backplate
      C(0.04); rb(-1.14, 0.70, 0, 0.16, 0.36, 0.27, 0.025, -0.35);                                                                      // centre stack
      screen.add(new T.BoxGeometry(0.01, 0.13, 0.21), M4(-1.135, 0.89, 0, 0, 0, -0.3));
      for (const z of [-0.075, 0.075]) { chrome.add(new T.TorusGeometry(0.034, 0.005, 6, 22).rotateY(PI / 2), M4(-1.085, 0.975, z)); C(0.012); inter.add(new T.CircleGeometry(0.034, 18).rotateY(-PI / 2), M4(-1.08, 0.975, z)); }
      for (const z of [-0.68, 0.68]) { chrome.add(new T.TorusGeometry(0.038, 0.005, 6, 22).rotateY(PI / 2), M4(-1.125, 0.9, z)); C(0.012); inter.add(new T.CircleGeometry(0.038, 18).rotateY(-PI / 2), M4(-1.12, 0.9, z)); }
      for (let k = 0; k < 5; k++) chrome.add(new T.BoxGeometry(0.03, 0.007, 0.007), M4(-1.2, 0.6, -0.08 + k * 0.04, 0, 0, -0.5));       // toggle switches
      C(0.04); rb(-1.73, 0.40, 0, 0.95, 0.2, 0.24, 0.04); C(0.06); rb(-1.55, 0.53, 0, 0.12, 0.07, 0.07, 0.02);                    // console, shifter boot
      chrome.add(new T.SphereGeometry(0.026, 14, 10), M4(-1.55, 0.6, 0));
      for (const z of [-0.37, 0.37]) {                                                                                               // sport buckets
        C(0.04); rb(-1.9, 0.36, z, 0.52, 0.1, 0.40, 0.04, 0.06); C(0.05); for (const dz of [-0.22, 0.22]) rb(-1.9, 0.40, z + dz, 0.52, 0.1, 0.08, 0.035, 0.06);
        C(0.04); rb(-2.21, 0.72, z, 0.11, 0.62, 0.40, 0.04, 0.28); C(0.05); for (const dz of [-0.22, 0.22]) rb(-2.18, 0.68, z + dz, 0.16, 0.52, 0.08, 0.035, 0.28); rb(-2.32, 1.1, z, 0.08, 0.17, 0.26, 0.035, 0.22);
      }
      C(0.04); rb(-2.55, 0.36, 0, 0.42, 0.1, 1.1, 0.04, 0.05); rb(-2.78, 0.66, 0, 0.12, 0.5, 1.1, 0.04, 0.5);                       // rear seat
      C(0.035); for (const sd of [-1, 1]) { rb(-1.83, 0.69, sd * 0.785, 1.5, 0.62, 0.05, 0.02); C(0.05); rb(-1.93, 0.73, sd * 0.76, 0.5, 0.05, 0.1, 0.02); C(0.035); }   // door cards, armrests
      C(0.035); rb(-1.61, 1.285, 0, 0.025, 0.065, 0.25, 0.012); inter.add(new T.BoxGeometry(0.02, 0.06, 0.02), M4(-1.58, 1.32, 0));     // rear-view mirror
      chrome.add(new T.PlaneGeometry(0.23, 0.05).rotateY(-PI / 2), M4(-1.625, 1.285, 0));
      // steering wheel for the parked / ghost car (the driven car gets the articulated one from cockpit.js)
      const wm = M4(-1.39, 0.89, -0.37, 0, 0, -1.18), wq = new T.Matrix4();
      interWheel.col = [0.02, 0.02, 0.021]; interWheel.add(new T.TorusGeometry(0.18, 0.018, 8, 36).rotateY(PI / 2), wm);
      for (const a of [0, PI, -PI / 2]) { wq.copy(wm).multiply(M4(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1, a, 0, 0)); interWheel.col = [0.1, 0.1, 0.105]; interWheel.add(new T.BoxGeometry(0.016, 0.034, 0.15), wq); }
      wq.copy(wm); interWheel.col = [0.03, 0.03, 0.03]; interWheel.add(new T.CylinderGeometry(0.06, 0.066, 0.04, 22).rotateZ(PI / 2), wq);
    }
    void dark; void nFace;
  }

  // ================================================================ wheels, geometry cache ================================================================
  const BODY_KEYS = ['paint', 'under', 'trim', 'gloss', 'chrome', 'glass', 'hlens', 'tlens', 'liner', 'inter', 'interWheel', 'house', 'lamp', 'lampN', 'brake', 'plate', 'screen', 'mesh', 'dark'];
  let CACHE = null;
  function geometry(s) {
    const key = [s.a, s.R, s.track].join();
    if (CACHE && CACHE.key === key) return CACHE;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now(), info = {};
    const bl = {}; for (const k of BODY_KEYS) bl[k] = new Bld(k === 'paint' || k === 'inter' || k === 'interWheel' || k === 'lamp' || k === 'lampN' || k === 'house', k === 'mesh');
    const skin = loft({ keys, rows: ROWS, skin: skinStations(), capF: CAPF, capR: CAPR, regions: regions(), under: 4, ao: [0.14, 0.6, 0.45],
      cabin: (x, y, z) => x < -0.73 && x > -3.1 && y > 0.16,
      house: { hlens: ['house', 0.03, (x, y) => (y < 0.735 ? [0.05, 0.05, 0.055] : [0.42, 0.43, 0.46])], tlens: ['house', 0.02, () => [0.035, 0.03, 0.032]] } }, bl, info);
    parts(bl, probe(skin));
    const body = {}; for (const k of BODY_KEYS) if (bl[k].i.length) body[k] = bl[k].geo();
    // 255/40 R19 front, 275/40 R19 rear on 9J / 9.5J ten-spoke (five split spokes) rims; six-piston front calipers
    const rim = (rw) => rimGeo({ rr: 0.2545, rw, n: 5, split: 2, sw: [0.013, 0.0105], gap: [0.009, 0.026], dish: 0.022, depth: 0.04, face: [0.09, 0.09, 0.095], flank: [0.05, 0.05, 0.055], lip: [0.12, 0.12, 0.125], barrel: [0.08, 0.08, 0.085], hub: 0.078, twist: 0.06, cap: [0.03, 0.03, 0.03] });
    const wheel = [
      { tyre: tyreGeo(s.R, 0.25, 0.2413), rim: rim(0.229), brake: brakeGeo(0.19, 0.25, { cal: [0.42, 0.04, 0.03], cw: 0.058, span: 0.62, th: 0.032, slots: true }), w: 0.25, zo: 0.925 },
      { tyre: tyreGeo(s.R + 0.008, 0.27, 0.2413), rim: rim(0.241), brake: brakeGeo(0.165, 0.27, { cal: [0.42, 0.04, 0.03], cw: 0.045, span: 0.44, th: 0.025 }), w: 0.27, zo: 0.952 },
    ];
    info.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    CACHE = { key, body, wheel, info };
    return CACHE;
  }
  function materials(s) {
    const D = T.DoubleSide, M = {
      paint: pbr({ color: lin(s.color), metalness: 0.45, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, side: D, vertexColors: true }, 1.2, paintFix),
      under: new T.MeshLambertMaterial({ color: lin(0x0b0b0c), side: D }),
      dark: new T.MeshLambertMaterial({ color: lin(0x050505), side: D }),
      trim: pbr({ color: lin(0x0d0d0e), roughness: 0.55, metalness: 0.1, side: D }, 0.6),
      gloss: pbr({ color: lin(0x060607), roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, side: D }, 1.3),
      chrome: pbr({ color: lin(0xe5e7ea), roughness: 0.08, metalness: 1, side: D }, 1.2),
      glass: pbr({ color: lin(0x0b1015), roughness: 0.02, metalness: 0, transmission: 0.45, transparent: true }, 1.05),
      hlens: pbr({ color: lin(0xffffff), roughness: 0.02, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }, 1.4),
      tlens: pbr({ color: lin(0x240102), roughness: 0.05, metalness: 0, transparent: true, opacity: 0.6, clearcoat: 1, clearcoatRoughness: 0.03 }, 1.2),
      liner: new T.MeshLambertMaterial({ color: lin(0x141415) }),
      inter: new T.MeshLambertMaterial({ vertexColors: true, side: D }),
      house: pbr({ vertexColors: true, roughness: 0.2, metalness: 0.85, side: D }, 1.1),
      lamp: new T.MeshBasicMaterial({ vertexColors: true }),
      lampN: new T.MeshBasicMaterial({ vertexColors: true }),
      brake: new T.MeshBasicMaterial({ color: 0x6a0a0a }),
      plate: pbr({ color: lin(0xd9dde2), roughness: 0.55, metalness: 0.05, side: D }, 0.6),
      screen: pbr({ color: lin(0x020306), roughness: 0.05, metalness: 0, emissive: lin(0x0b1424) }, 1.0),
      tyre: pbr({ vertexColors: true, roughness: 0.88, metalness: 0 }, 0.5),
      rim: pbr({ vertexColors: true, roughness: 0.32, metalness: 0.8, side: D }, 1.15),
      disc: pbr({ vertexColors: true, roughness: 0.45, metalness: 0.7 }, 0.8),
      mesh: pbr({ color: lin(0xffffff), map: honeycomb(), roughness: 0.4, metalness: 0.2, side: D }, 0.4),
    };
    M.interWheel = M.inter;
    const fac = lin(s.color).getHex();
    for (const k in M) if (k !== 'paint' && M[k].color && M[k].color.getHex() === fac) M[k].color.r += 2 / 255;
    for (const k in M) M[k].name = 'mustang.' + k;
    return M;
  }
  function build(s, driver) {
    const G = geometry(s), M = materials(s);
    return withDriver(driver, () => assemble(s, G, M, { R0, nose: NOSE, tail: TAIL, mount: [-1.39, 0.89, -0.37], eyeY: 1.115, gauges: true, tilt: 0.42,
      hide: ['glass'], skipDriver: ['interWheel'], shadow: ['paint', 'trim', 'gloss'], env: ['paint', 'glass', 'chrome', 'gloss', 'trim', 'rim', 'hlens', 'tlens', 'house'] }));
  }
  const prevBuild = B.buildCar;
  B.buildCar = function (s, driver) { return s && s.id === 'mustang' ? build(s, driver) : prevBuild(s, driver); };
  B.mustangInfo = () => CACHE && CACHE.info;
  if (typeof requestIdleCallback === 'function' && window.DriftPhysics) requestIdleCallback(() => {
    const e = DriftPhysics.CARS.find((c) => c.id === 'mustang'); if (e && !CACHE) geometry(DriftPhysics.makeCar(e, false).spec);
  }, { timeout: 9000 });
})();
