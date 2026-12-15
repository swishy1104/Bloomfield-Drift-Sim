/* Bloomfield Drift — high-detail car kit: the lofting, region-cutting, parts, wheels, materials and assembly machinery of car_e300.js,
   generalised so each high-detail car file only describes its own shape (car_crownvic.js, car_passat.js, car_dart.js).
   What this file adds: BD.carKit (nothing is drawn by this file and BD.buildCar is not touched). car_e300.js keeps its own copy.
   Public surface (BD.carKit):
     util: mono(knots) monotone cubic (corner knots keep both slopes), smin, sstep, clamp, lerp, lin(hex), sd2(poly), sdLine, sdRBox,
           M4(x, y, z, rx, ry, rz, sx, sy, sz), nrm3, qinv
     Bld(vertexColours, uv): a geometry builder (v, tri, add(threeGeometry, matrix, flip), geo())
     body(D) -> { ctl, section, stations, sideZ(x, y), topY(x, z), faceX(z, y), rearX(z, y), gradF, gradR, Zf, Zr, buildSkin(bl, regions, info, opt) }
       D (shape frame: x forward from the front axle, y up from the ground, z right, metres) holds the centreline profiles and the
       section controls: XN XT (nose, tail), XL XLR (bonnet leading edge, boot lip), xf(y) xr(y) (face profiles), fT fB (top and bottom
       centreline), fyJ fzJ (shoulder junction), fzG fyG (glass base), fzR fdR (roof rail half-width, drop), fP (crown exponent),
       fyL fcL (lower character line height and strength), fzM fzS (mid and sill half-widths), QF(y, o) QR(y, o) (plan sweep of the
       faces: o = [k2, c, z0], Q(z) = k2 z^2 + c max(0, z - z0)^2), and optional dome(x, u), wF(x) wR(x) (face blend windows),
       rj(x) rb(x) (top and floor fillet radii), h(x) (station spacing), botBow botW (floor bow), KF KR (face blend widths),
       sideKnots(c) (side section knots below the lower line), yM (height of the mid knot), creaseOut.
     regions: a region is { m: material key or null (opening), p: priority, box: [x0, x1, y0, y1, z0, z1], c: [[field, sign], ...] },
       a field { f(x, y, z), cut } (fld(f, cut)); buildSkin splits every skin cell along the cut fields and gives each piece the material
       of the highest-priority region it lies in ('paint' elsewhere, 'under' on the floor rows). opt.cabin(x, y) marks cells that get a
       dark cabin liner behind them; opt.lens = { key: [builderKey, offset, colour(cy, cz, cx) | null, ...more triples] } emits lamp bodies behind
       lens cells, pushed in by offset (a number: along the normal; or a function (cx, cy, cz) -> [dx, dy, dz], right side) and facing out
       (colour false: none for that cell).
     sweep(b, path, prof, aOf, closed, col), vPatch(b, poly, xOf, nx, step, pad, uvScale, col), mirror(b, o, io), mark(b), lathe(b, prof, seg, col)
     tyreGeo(R, w, rb), brakeGeo(rd, w, front, colours), rimSpokes(rimWidth, scale, opt) (alloy wheel), archWells(paint, under, sideZ, arc, cy, zIn),
     dens(points, n), pbr(opts, envIntensity, fix), iblFix, paintFix, honeycomb(), grain(), V2
     assemble(s, cfg) -> the BD.buildCar result { group, wheels[FL,FR,RL,RR], steer[L,R], brake, setLights(on, beams), noseX, tailX, cockpit }
       cfg: { G: { body: {key: geometry}, wheel: [front, rear] each { tyre, rim, brake, w } }, M: materials, prefix, wheelZ (outer face
       of the tyre, half-width), noseX, tailX (shape frame), dimKeys (materials whose reflections dim at night), lampN, mount (Vector3 in
       the shape frame), eyeY (shape frame), tilt, gauges, driver, extra(g, M, body) (car-specific additions, may return { setLights(on) }) }
   No logos, badges or lettering anywhere. Nothing here allocates per frame. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {});
  if (!T) return;
  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const lin = (h) => new T.Color(h).convertSRGBToLinear();

  // monotone cubic through knots [[x, y, corner?], ...] (any order of x); a corner knot keeps the slopes of both neighbouring segments
  function mono(k0) {
    const k = k0[0][0] > k0[k0.length - 1][0] ? k0.slice().reverse() : k0, n = k.length, ml = new Float64Array(n), mr = new Float64Array(n), d = new Float64Array(n);
    const X = new Float64Array(n), Y = new Float64Array(n); for (let i = 0; i < n; i++) { X[i] = k[i][0]; Y[i] = k[i][1]; }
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
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  function qinv(d, k2, c, z0) {
    if (d <= 0) return 0; if (d <= k2 * z0 * z0) return Math.sqrt(d / k2);
    const a = k2 + c, b = -2 * c * z0, cc = c * z0 * z0 - d; return (-b + Math.sqrt(Math.max(b * b - 4 * a * cc, 0))) / (2 * a);
  }
  const Qv = (z, q) => q[0] * z * z + q[1] * Math.max(0, z - q[2]) * Math.max(0, z - q[2]), Qd = (z, q) => 2 * q[0] * z + 2 * q[1] * Math.max(0, z - q[2]);

  // ================================================================ geometry builder ================================================================
  function Bld(col, uv) { this.p = []; this.n = []; this.i = []; this.c = col ? [] : null; this.uv = uv ? [] : null; this.col = [1, 1, 1]; }
  Bld.prototype.v = function (x, y, z, nx, ny, nz) { this.p.push(x, y, z); this.n.push(nx, ny, nz); if (this.c) this.c.push(this.col[0], this.col[1], this.col[2]); return this.p.length / 3 - 1; };
  Bld.prototype.tri = function (a, b, c) { this.i.push(a, b, c); };
  const _m3 = new T.Matrix3(), _v = new T.Vector3();
  Bld.prototype.add = function (geo, m, flip) {
    const g = geo, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, o = this.p.length / 3; _m3.getNormalMatrix(m);
    for (let i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(m); const x = _v.x, y = _v.y, z = _v.z;
      if (na) _v.fromBufferAttribute(na, i).applyMatrix3(_m3).normalize(); else _v.set(0, 1, 0);
      this.v(x, y, z, flip ? -_v.x : _v.x, flip ? -_v.y : _v.y, flip ? -_v.z : _v.z);
      if (this.uv) { if (ua) this.uv.push(ua.getX(i), ua.getY(i)); else this.uv.push(0, 0); }
    }
    if (g.index) for (let i = 0; i < g.index.count; i += 3) { const a = g.index.getX(i), b = g.index.getX(i + 1), c = g.index.getX(i + 2); flip ? this.tri(o + a, o + c, o + b) : this.tri(o + a, o + b, o + c); }
    else for (let i = 0; i < pa.count; i += 3) flip ? this.tri(o + i, o + i + 2, o + i + 1) : this.tri(o + i, o + i + 1, o + i + 2);
    geo.dispose(); return this;
  };
  Bld.prototype.geo = function () {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    if (this.c) g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); if (this.uv) g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); return g;
  };
  const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new T.Vector3(sx || 1, sy || 1, sz || 1));
  const nrm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

  // ================================================================ outlines ================================================================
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
  // a closed polygon of a rounded rectangle / superellipse in two coordinates (n points)
  function superPoly(ca, cb, ha, hb, e, n) { const o = []; for (let k = 0; k < n; k++) { const a = k / n * 2 * PI, c = Math.cos(a), s = Math.sin(a); o.push([ca + Math.sign(c) * Math.pow(Math.abs(c), e) * ha, cb + Math.sign(s) * Math.pow(Math.abs(s), e) * hb]); } return o; }

  // ================================================================ body (lofted skin) ================================================================
  const BANDS = [3, 3, 8, 6, 2, 3, 7, 16], RB = [0]; for (const b of BANDS) RB.push(RB[RB.length - 1] + b);
  const NR = RB[RB.length - 1] + 1;                                   // 49 rows: 0 = floor centre ... 48 = top centre
  const CROWN = [1, 0.94, 0.87, 0.79, 0.70, 0.60, 0.53, 0.50, 0.47, 0.40, 0.31, 0.25, 0.215, 0.185, 0.12, 0.06, 0];
  function body(D) {
    const { XN, XT, XL, XLR, xf, xr, fT, fB, fyJ, fzJ, fzG, fyG, fzR, fdR, fP, fyL, fcL, fzM, fzS, QF, QR } = D;
    const dome = D.dome || (() => 0), KF = D.KF || 0.06, KR = D.KR || 0.12, yM = D.yM || 0.5, cOut = D.creaseOut === undefined ? 0.009 : D.creaseOut;
    const wFf = D.wF, wRf = D.wR, botBow = D.botBow === undefined ? 0.022 : D.botBow, botW = D.botW || 0.85, bk = 4 * botBow / Math.pow(botW, 4);
    const sideKnots = D.sideKnots || ((c) => [[0.08, c.zS - 0.16], [0.24, c.zS], [0.33, c.zS + 0.014], [yM, c.zM]]);
    const q0 = [0, 0, 0], q1 = [0, 0, 0];
    const Zf = (x, y) => { QF(y, q0); return qinv(xf(y) - x, q0[0], q0[1], q0[2]); };
    const Zr = (x, y) => { QR(y, q0); return qinv(x - xr(y), q0[0], q0[1], q0[2]); };
    const gradF = (y, z, o) => { const e = 1e-4; o[0] = 1; o[1] = (Qv(z, QF(y + e, q0)) - Qv(z, QF(y - e, q1))) / (2 * e) - (xf(y + e) - xf(y - e)) / (2 * e); o[2] = Qd(z, QF(y, q0)); return o; };
    const gradR = (y, z, o) => { const e = 1e-4; o[0] = -1; o[1] = (Qv(z, QR(y + e, q0)) - Qv(z, QR(y - e, q1))) / (2 * e) + (xr(y + e) - xr(y - e)) / (2 * e); o[2] = Qd(z, QR(y, q0)); return o; };
    function ctl(x) {
      const c = { x, T: fT(x), B: fB(x) };
      if (x >= XL || x <= XLR) { c.zJ = 0; c.yJ = c.T; c.zJm = fzJ(x); }
      else {
        c.yJ = fyJ(x); c.zJm = fzJ(x);
        const wF = wFf(x), wR = wRf(x);
        c.zJ = Math.min(c.zJm, lerp(c.zJm, wF > 0 ? Zf(x, c.yJ) : Zr(x, c.yJ), Math.max(wF, wR)));
      }
      c.zR = fzR(x); c.yR = c.T - fdR(x); c.zG = fzG(x); c.yG = fyG(x); c.p = fP(x);
      c.zG = Math.min(c.zG, c.zJ * 0.93); c.zR = Math.min(c.zR, c.zG * 0.86, c.zJ * 0.78);
      c.yG = Math.min(c.yG, lerp(c.yJ, c.T, 0.3)); c.yR = clamp(c.yR, lerp(c.yG, c.T, 0.45), c.T);
      if (c.zJ < 1e-4) { c.zG = c.zR = 0; c.yG = c.yR = c.T; }
      c.yL = fyL(x); c.cL = fcL(x); c.zM = fzM(x); c.zS = fzS(x);
      return c;
    }
    function topCurve(c) {
      if (c.zJ < 1e-4) return () => c.T;
      const k = [], dT = c.T - c.yR;
      for (const f of [0, 0.35, 0.6, 0.8, 0.92]) k.push([f * c.zR, c.T - dT * Math.pow(f, c.p)]);
      k.push([c.zR, c.yR]);
      const gz = c.zG - c.zR, gy = c.yG - c.yR, gl = Math.hypot(gz, gy) || 1, bul = (D.glassBow === undefined ? 0.012 : D.glassBow) * Math.min(1, gl / 0.3);
      for (const f of [0.33, 0.67]) { const s = Math.sin(PI * f) * bul; k.push([c.zR + gz * f - gy / gl * s, c.yR + gy * f + gz / gl * s]); }
      k.push([c.zG, c.yG]); k.push([lerp(c.zJ, c.zG, 0.35), lerp(c.yJ, c.yG, 0.55)]); k.push([c.zJ, c.yJ]); k.push([c.zJ + 0.04, c.yJ - 0.3]);
      for (let i = 1; i < k.length; i++) if (k[i][0] <= k[i - 1][0] + 1e-6) k[i][0] = k[i - 1][0] + 1e-6;
      const f = mono(k), x = c.x, zr = c.zR; return (z) => f(z) + dome(x, z / zr);
    }
    function sideCurve(c) {
      const zt = Math.max(c.zJm, c.zJ), yt = c.yJ, k = [];
      const zL = lerp(lerp(c.zM, zt, (c.yL - yM) / Math.max(yt - yM, 0.05)), c.zM + cOut, c.cL);
      for (const q of sideKnots(c).concat([[c.yL, zL, 1]])) if (q[0] < yt - 0.02) k.push(q);
      k.push([yt, zt]); k.push([yt + 0.3, zt + 0.06]);
      const f = mono(k), x = c.x, g = (y) => Math.max(0, smin(smin(f(y), Zf(x, y), KF), Zr(x, y), KR));
      g.m = f; return g;
    }
    const AS = new Float64Array(65), AZ = new Float64Array(65), AY = new Float64Array(65);
    function arcRows(f, y0, y1, n, put) {
      for (let k = 0; k <= 64; k++) { const y = y0 + (y1 - y0) * (1 - Math.cos(PI * k / 64)) / 2; AY[k] = y; AZ[k] = f(y); AS[k] = k ? AS[k - 1] + Math.hypot(AZ[k] - AZ[k - 1], y - AY[k - 1]) : 0; }
      for (let q = 0, k = 0; q < n; q++) {
        const t = AS[64] * q / n; while (k < 63 && AS[k + 1] < t) k++;
        const u = AS[k + 1] > AS[k] ? (t - AS[k]) / (AS[k + 1] - AS[k]) : 0; put(lerp(AZ[k], AZ[k + 1], u), lerp(AY[k], AY[k + 1], u));
      }
    }
    const rootf = (g, a, b) => { let ga = g(a); if (ga <= 0) return a; let gb = g(b); if (gb > 0) return b; for (let i = 0; i < 40; i++) { const m = (a + b) / 2, gm = g(m); if (gm > 0) { a = m; ga = gm; } else { b = m; gb = gm; } } return (a + b) / 2; };
    const KB = new Int8Array(NR), KA = new Int8Array(NR), PB = new Float64Array(NR), PA = new Float64Array(NR);
    function section(x, out, nrm) {
      const c = ctl(x), top = topCurve(c), side = sideCurve(c), bot = (z) => c.B + botBow * Math.pow(z / botW, 4);
      const zj = c.zJ < 1e-4 ? 0 : rootf((z) => side(top(z)) - z, 0, c.zJ + 0.04), yj = c.zJ < 1e-4 ? c.T : top(zj);
      const zb = rootf((z) => side(bot(z)) - z, 0, 1.3), yb = bot(zb);
      const rj = Math.min(D.rj(x), 0.45 * zj, 0.3 * (yj - yb));
      const rb = Math.min(D.rb(x), 0.5 * zb, 0.3 * (yj - yb));
      const ylo = yb + rb, yhi = yj - rj, yL = clamp(c.yL, ylo + 0.3 * (yhi - ylo), ylo + 0.75 * (yhi - ylo));
      const zs = Math.max(zj - rj, 0), zg = Math.min(c.zG, zs * 0.97), zr = Math.min(c.zR, zg * 0.97);
      const f1 = [zb - rb, bot(zb - rb), zb, yb, side(ylo), ylo], f2 = [side(yhi), yhi, zj, yj, zs, top(zs)];
      const ends = [[0, zb - rb], [1, 1], [2, yL], [2, yhi], [3, 1], [4, zg], [4, zr], [4, 0]];
      let r = 0, band = 0; const put = (z, y, k, q) => {
        out[r * 2] = Math.max(z, 0); out[r * 2 + 1] = y; KA[r] = k; PA[r] = q;
        if (r === RB[band] && band > 0) { KB[r] = ends[band - 1][0]; PB[r] = ends[band - 1][1]; } else { KB[r] = k; PB[r] = q; }
        r++; if (r === RB[band + 1]) band++;
      };
      const bez = (f, t, k) => { const u = 1 - t; put(u * u * f[0] + 2 * u * t * f[2] + t * t * f[4], u * u * f[1] + 2 * u * t * f[3] + t * t * f[5], k, t); };
      for (let q = 0; q < BANDS[0]; q++) { const z = (zb - rb) * q / BANDS[0]; put(z, bot(z), 0, z); }
      for (let q = 0; q < BANDS[1]; q++) bez(f1, q / BANDS[1], 1);
      arcRows(side, ylo, yL, BANDS[2], (z, y) => put(z, y, 2, y)); arcRows(side, yL, yhi, BANDS[3], (z, y) => put(z, y, 2, y));
      for (let q = 0; q < BANDS[4]; q++) bez(f2, q / BANDS[4], 3);
      for (let q = 0; q < BANDS[5]; q++) { const z = lerp(zs, zg, q / BANDS[5]); put(z, top(z), 4, z); }
      for (let q = 0; q < BANDS[6]; q++) { const z = lerp(zg, zr, q / BANDS[6]); put(z, top(z), 4, z); }
      for (let q = 0; q < BANDS[7]; q++) { const z = zr * CROWN[q]; put(z, top(z), 4, z); }
      put(0, top(0), 4, 0);
      if (!nrm) return out;
      const dp = Math.min(0.0015, (XN - x) * 0.9), dm = Math.min(0.0015, (x - XT) * 0.9), dd = dp + dm || 1e-6;
      const cP = ctl(x + dp), cM = ctl(x - dm), topP = topCurve(cP), topM = topCurve(cM), sideP = sideCurve(cP), sideM = sideCurve(cM), e = 1e-4;
      const n3 = [0, 0, 0], unit = (a, b, cc) => { const l = Math.hypot(a, b, cc) || 1; n3[0] = a / l; n3[1] = b / l; n3[2] = cc / l; return n3; };
      const nrmAt = (k, p, dir) => {
        if (k === 0) { const yz = bk * p * p * p; return unit((cP.B - cM.B) / dd, -1, yz); }
        if (k === 2) {
          const m = side.m, a = m(p), b = Zf(x, p), cz = Zr(x, p), z = side(p);
          const zy = dir < 0 ? (m(p) - m(p - e)) / e : dir > 0 ? (m(p + e) - m(p)) / e : (m(p + e) - m(p - e)) / (2 * e);
          const wb = clamp(0.5 + 0.5 * (a - b) / KF, 0, 1), m1 = smin(a, b, KF), wc = clamp(0.5 + 0.5 * (m1 - cz) / KR, 0, 1), wa = (1 - wc) * (1 - wb), wf = (1 - wc) * wb;
          let nx = 0, ny = 0, nz = 0, l;
          if (wa > 0) { const gx = -(sideP.m(p) - sideM.m(p)) / dd; l = Math.hypot(gx, zy, 1); nx += wa * gx / l; ny -= wa * zy / l; nz += wa / l; }
          if (wf > 0) { gradF(p, z, n3); l = Math.hypot(n3[0], n3[1], n3[2]); nx += wf * n3[0] / l; ny += wf * n3[1] / l; nz += wf * n3[2] / l; }
          if (wc > 0) { gradR(p, z, n3); l = Math.hypot(n3[0], n3[1], n3[2]); nx += wc * n3[0] / l; ny += wc * n3[1] / l; nz += wc * n3[2] / l; }
          return unit(nx, ny, nz);
        }
        if (k === 4) { const yz = dir < 0 ? (top(p + e) - top(p)) / e : dir > 0 ? (top(p) - top(Math.max(p - e, 0))) / Math.max(Math.min(e, p), 1e-9) : (top(p + e) - top(Math.max(p - e, 0))) / (e + Math.min(e, p)); return unit(-(topP(p) - topM(p)) / dd, 1, -yz); }
        const f = k === 1 ? f1 : f2, t = p, tz = 2 * (1 - t) * (f[2] - f[0]) + 2 * t * (f[4] - f[2]), ty = 2 * (1 - t) * (f[3] - f[1]) + 2 * t * (f[5] - f[3]);
        const a = k === 1 ? nrmAt(0, f1[0], -1).slice() : nrmAt(2, f2[1], -1).slice(), b = k === 1 ? nrmAt(2, f1[5], 1).slice() : nrmAt(4, f2[4], 1).slice();
        const tl = Math.hypot(tz, ty); if (tl < 1e-9) return unit(a[0] + b[0], a[1] + b[1], a[2] + b[2]);
        const nx = lerp(a[0], b[0], t), w = Math.sqrt(Math.max(1 - nx * nx, 0)); return unit(nx, (-tz / tl) * w, (ty / tl) * w);
      };
      for (let j = 0; j < NR; j++) {
        const bnd = RB.includes(j), q = j * 6;
        let v = nrmAt(KB[j], PB[j], bnd ? -1 : 0); nrm[q] = v[0]; nrm[q + 1] = v[1]; nrm[q + 2] = v[2];
        v = nrmAt(KA[j], PA[j], bnd ? 1 : 0); nrm[q + 3] = v[0]; nrm[q + 4] = v[1]; nrm[q + 5] = v[2];
        if (out[j * 2] < 1e-7) for (const o of [q, q + 3]) { nrm[o + 2] = 0; const l = Math.hypot(nrm[o], nrm[o + 1]) || 1; nrm[o] /= l; nrm[o + 1] /= l; }
      }
      return out;
    }
    function stations() {
      const h = D.h, a = D.tipF || 0.00021, b = D.tipR || 0.0002;
      const S = []; for (let k = 0; k <= 7; k++) S.push(XN - a * k * k);
      const end = XT + b * 49 + 0.0005;
      for (let x = S[S.length - 1] - h(S[S.length - 1]); x > end; x -= h(x)) S.push(x);
      for (let k = 7; k >= 0; k--) S.push(XT + b * k * k);
      return S;
    }
    // surface queries (right side)
    const QC = new Map();
    function stn(x) { const k = Math.round(x * 4000); let v = QC.get(k); if (!v) { const c = ctl(x); v = { top: topCurve(c), side: sideCurve(c) }; QC.set(k, v); } return v; }
    const sideZ = (x, y) => stn(x).side(y), topY = (x, z) => stn(x).top(z);
    const faceX = (z, y) => { QF(y, q0); return xf(y) - Qv(z, q0); }, rearX = (z, y) => { QR(y, q0); return xr(y) + Qv(z, q0); };

    // split a convex polygon of vertices [x, y, z, nx, ny, nz, key] by the zero line of f: [f < 0 part, f >= 0 part]
    function split(pc, f) {
      const n = pc.length, fv = pc.map((v) => f(v[0], v[1], v[2])), A = [], Bo = [];
      for (let k = 0; k < n; k++) {
        const p = pc[k], q = pc[(k + 1) % n], fp = fv[k], fq = fv[(k + 1) % n];
        (fp < 0 ? A : Bo).push(p);
        if ((fp < 0) !== (fq < 0)) {
          // the crossing by bisection on the real field (a straight-line guess drifts on long cells)
          let a = 0, b = 1, fa = fp; for (let it = 0; it < 14; it++) { const m = (a + b) / 2, fm = f(p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m, p[2] + (q[2] - p[2]) * m); if ((fm < 0) === (fa < 0)) { a = m; fa = fm; } else b = m; }
          const t = (a + b) / 2, v = [0, 0, 0, 0, 0, 0, -1]; for (let i = 0; i < 6; i++) v[i] = p[i] + (q[i] - p[i]) * t; A.push(v); Bo.push(v);
        }
      }
      return [A, Bo];
    }
    function buildSkin(bl, R, info, opt) {
      const S = stations(), NS = S.length, P = new Float64Array(NS * NR * 3), sec = new Float64Array(NR * 2), nr = new Float64Array(NR * 6);
      const NA = new Float32Array(NS * NR * 3), NB = new Float32Array(NS * NR * 3);
      for (let i = 0; i < NS; i++) {
        section(S[i], sec, nr);
        for (let j = 0; j < NR; j++) { const q = (i * NR + j) * 3; P[q] = S[i]; P[q + 1] = sec[j * 2 + 1]; P[q + 2] = sec[j * 2]; for (let k = 0; k < 3; k++) { NB[q + k] = nr[j * 6 + k]; NA[q + k] = nr[j * 6 + 3 + k]; } }
      }
      const maps = {}, cab = opt.cabin || (() => false), lens = opt.lens || {}, aoY = opt.ao || [0.12, 0.55];
      const vtx = (i, j, top) => { const q = (i * NR + j) * 3, N = top ? NB : NA; return [P[q], P[q + 1], P[q + 2], N[q], N[q + 1], N[q + 2], (i * NR + j) * 2 + top]; };
      const vid = (key, b, v, sd, off, col, outward) => {
        const k = v[6], mk = sd > 0 ? key : key + '-', mp = maps[mk] || (maps[mk] = new Int32Array(NS * NR * 2).fill(-1));
        if (k >= 0 && mp[k] >= 0) return mp[k];
        let nx = v[3], ny = v[4], nz = v[5]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (col) b.col = col; else if (b.c) { const ao = 0.5 + 0.5 * sstep(aoY[0], aoY[1], v[1]); b.col[0] = b.col[1] = b.col[2] = ao; }
        const id = outward ? (typeof off === 'number' ? b.v(v[0] - nx * off, v[1] - ny * off, sd * (v[2] - nz * off), nx, ny, sd * nz) : b.v(v[0] + off[0], v[1] + off[1], sd * (v[2] + off[2]), nx, ny, sd * nz))
          : off ? b.v(v[0] - nx * off, v[1] - ny * off, sd * (v[2] - nz * off), -nx, -ny, -sd * nz) : b.v(v[0], v[1], sd * v[2], nx, ny, sd * nz);
        if (k >= 0) mp[k] = id; return id;
      };
      const emit = (key, b, pc, off, col, outward) => {
        for (const sd of [1, -1]) {
          const ids = pc.map((v) => vid(key, b, v, sd, off, col, outward)), p = b.p, n = b.n;
          for (let k = 1; k < ids.length - 1; k++) {
            const a = ids[0], c = ids[k], e = ids[k + 1], ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
            const ux = p[c * 3] - ax, uy = p[c * 3 + 1] - ay, uz = p[c * 3 + 2] - az, wx = p[e * 3] - ax, wy = p[e * 3 + 1] - ay, wz = p[e * 3 + 2] - az;
            const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx; if (fx * fx + fy * fy + fz * fz < 1e-16) continue;
            const s = fx * (n[a * 3] + n[c * 3] + n[e * 3]) + fy * (n[a * 3 + 1] + n[c * 3 + 1] + n[e * 3 + 1]) + fz * (n[a * 3 + 2] + n[c * 3 + 2] + n[e * 3 + 2]);
            s >= 0 ? b.tri(a, c, e) : b.tri(a, e, c);
          }
        }
      };
      let cuts = 0; const cand = [];
      for (let i = 0; i < NS - 1; i++) for (let j = 0; j < NR - 1; j++) {
        const poly = [vtx(i, j, 0), vtx(i + 1, j, 0), vtx(i + 1, j + 1, 1), vtx(i, j + 1, 1)];
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const v of poly) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]); }
        if (x1 - x0 + y1 - y0 + z1 - z0 < 1e-9) continue;
        cand.length = 0; for (const r of R) if (r.box[0] <= x1 && r.box[1] >= x0 && r.box[2] <= y1 && r.box[3] >= y0 && r.box[4] <= z1 && r.box[5] >= z0) cand.push(r);
        let pieces = [poly];
        if (cand.length) {
          const fs = [];
          for (const r of cand) for (const cd of r.c) { const fl = cd[0]; if (!fl.cut || fs.includes(fl)) continue; let mn = 1e9, mx = -1e9; for (const v of poly) { const f = fl.f(v[0], v[1], v[2]); if (f < mn) mn = f; if (f > mx) mx = f; } if (mn < 0 && mx >= 0) fs.push(fl); }
          // a long cell crossed by an outline is cut into a grid first, so the outline's curve is followed (not chorded)
          if (fs.length) {
            const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), mc = opt.maxCell || 0.04;
            const nu = Math.min(12, Math.ceil(Math.max(d(poly[0], poly[1]), d(poly[3], poly[2])) / mc)), nv = Math.min(12, Math.ceil(Math.max(d(poly[1], poly[2]), d(poly[0], poly[3])) / mc));
            if (nu > 1 || nv > 1) {
              const at = (u, w) => { const o = [0, 0, 0, 0, 0, 0, -1]; if ((u === 0 || u === 1) && (w === 0 || w === 1)) return poly[u ? (w ? 2 : 1) : (w ? 3 : 0)]; for (let i = 0; i < 6; i++) o[i] = (1 - u) * (1 - w) * poly[0][i] + u * (1 - w) * poly[1][i] + u * w * poly[2][i] + (1 - u) * w * poly[3][i]; return o; };
              const G = []; for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) G.push(at(a / nu, b / nv));
              pieces = []; for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const k = b * (nu + 1) + a; pieces.push([G[k], G[k + 1], G[k + nu + 2], G[k + nu + 1]]); }
            }
          }
          for (const fl of fs) { const nx = []; for (const pc of pieces) { const sp = split(pc, fl.f); if (sp[0].length > 2) nx.push(sp[0]); if (sp[1].length > 2) nx.push(sp[1]); } pieces = nx; cuts++; }
        }
        for (const pc of pieces) {
          let cx = 0, cy = 0, cz = 0; for (const v of pc) { cx += v[0]; cy += v[1]; cz += v[2]; } cx /= pc.length; cy /= pc.length; cz /= pc.length;
          let best = null, bp = -1;
          for (const r of cand) { if (r.p <= bp) continue; let ins = true; for (const cd of r.c) if (cd[1] * cd[0].f(cx, cy, cz) >= 0) { ins = false; break; } if (ins) { best = r; bp = r.p; } }
          // floor rows are the dark underside, unless they wrap up a face (at the nose and tail tips they face forward or back)
          let ny = 0; if (!best && j < RB[1]) { for (const v of pc) ny += v[4]; ny /= pc.length; }
          const m = best ? best.m : j < RB[1] && ny < -0.55 ? 'under' : 'paint'; if (!m) continue;
          emit(m, bl[m], pc, 0);
          if (cab(cx, cy, cz) && !(opt.noLiner && opt.noLiner.includes(m))) emit('liner', bl.liner, pc, 0.014);
          const L = lens[m]; if (L) for (let q = 0; q < L.length; q += 3) { const col = L[q + 2] ? L[q + 2](cy, cz, cx) : null, off = typeof L[q + 1] === 'function' ? L[q + 1](cx, cy, cz) : L[q + 1]; if (col !== false) emit(m + 'H' + q + (typeof off === 'number' ? '' : off.join()), bl[L[q]], pc, off, col, true); }
        }
      }
      info.stations = NS; info.cuts = cuts;
      return { S, NS };
    }
    return { D, ctl, section, stations, sideZ, topY, faceX, rearX, gradF, gradR, Zf, Zr, buildSkin, Qv, q: q0 };
  }
  const fld = (f, cut = true) => ({ f, cut });
  const region = (R) => (m, p, box, ...c) => R.push({ m, p, box, c: c.map((q) => (q.f ? [q, 1] : q)) });

  // ================================================================ parts helpers ================================================================
  function sweep(b, path, prof, aOf, closed, col) {
    const n = path.length, m = prof.length, o = b.p.length / 3; if (col) b.col = col;
    for (let i = 0; i < n; i++) {
      const p = path[i], A = path[closed ? (i + n - 1) % n : Math.max(i - 1, 0)], C = path[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
      const t = nrm3([C[0] - A[0], C[1] - A[1], C[2] - A[2]]); let a = aOf(p, i); const d = a[0] * t[0] + a[1] * t[1] + a[2] * t[2]; a = nrm3([a[0] - d * t[0], a[1] - d * t[1], a[2] - d * t[2]]);
      const bb = [t[1] * a[2] - t[2] * a[1], t[2] * a[0] - t[0] * a[2], t[0] * a[1] - t[1] * a[0]];
      for (const [u, v] of prof) { const l = Math.hypot(u, v) || 1; b.v(p[0] + a[0] * u + bb[0] * v, p[1] + a[1] * u + bb[1] * v, p[2] + a[2] * u + bb[2] * v, (a[0] * u + bb[0] * v) / l, (a[1] * u + bb[1] * v) / l, (a[2] * u + bb[2] * v) / l); if (b.uv) b.uv.push(0, 0); }
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < m; k++) { const i1 = (i + 1) % n, k1 = (k + 1) % m, A = o + i * m + k, Bq = o + i * m + k1, C = o + i1 * m + k1, D = o + i1 * m + k; b.tri(A, D, C); b.tri(A, C, Bq); }
  }
  // a closed tube (round profile) along a path
  const ring = (r, n) => { const o = []; for (let k = 0; k < n; k++) { const a = k / n * 2 * PI; o.push([Math.cos(a) * r, Math.sin(a) * r]); } return o; };
  // a patch over a front- or rear-view outline (z, y) at x = xOf(z, y), facing along nx (+1 forward, -1 rearward); uv = (z, y) * us
  function vPatch(b, poly, xOf, nx, st, pad, us, col) {
    const sd = sd2(poly); let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of poly) { z0 = Math.min(z0, q[0]); z1 = Math.max(z1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const nz = Math.ceil((z1 - z0 + 2 * pad) / st), ny = Math.ceil((y1 - y0 + 2 * pad) / st), idx = new Int32Array((nz + 1) * (ny + 1)).fill(-1); if (col) b.col = col;
    const at = (i, j) => { const q = j * (nz + 1) + i; if (idx[q] < 0) { const z = z0 - pad + i * st, y = y0 - pad + j * st; idx[q] = b.v(xOf(z, y), y, z, nx, 0, 0); if (b.uv) b.uv.push(z * us, y * us); } return idx[q]; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nz; i++) { const zc = z0 - pad + (i + 0.5) * st, yc = y0 - pad + (j + 0.5) * st; if (sd(zc, yc) > pad) continue; const A = at(i, j), Bq = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1); nx > 0 ? (b.tri(A, Bq, C), b.tri(A, C, D)) : (b.tri(A, C, Bq), b.tri(A, D, C)); }
  }
  // mirror everything added to b since vertex o and index io to the left side
  function mirror(b, o, io) {
    const n = b.p.length / 3, off = n - o;
    for (let i = o; i < n; i++) { b.p.push(b.p[i * 3], b.p[i * 3 + 1], -b.p[i * 3 + 2]); b.n.push(b.n[i * 3], b.n[i * 3 + 1], -b.n[i * 3 + 2]); if (b.c) b.c.push(b.c[i * 3], b.c[i * 3 + 1], b.c[i * 3 + 2]); if (b.uv) b.uv.push(-b.uv[i * 2], b.uv[i * 2 + 1]); }
    const ni = b.i.length; for (let k = io; k < ni; k += 3) b.i.push(b.i[k] + off, b.i[k + 2] + off, b.i[k + 1] + off);
  }
  const mark = (b) => [b.p.length / 3, b.i.length];
  const V2 = (a) => a.map((p) => new T.Vector2(p[0], p[1]));
  function lathe(b, prof, seg, col, a0, a1) { const g = new T.LatheGeometry(V2(prof), seg, a0 || 0, a1 || 2 * PI); g.rotateX(PI / 2); if (col) b.col = col; b.add(g, new T.Matrix4()); }
  // a rounded slab: a 2D outline (a, b) extruded along the third axis; axes 'xy' | 'zy' | 'xz' name the outline plane, depth along the remaining axis
  function slab(b, pts, depth, bevel, m, col, curveSeg) {
    const sh = new T.Shape(); pts.forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1])));
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(depth - 2 * bevel, 0.001), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: curveSeg || 6 });
    g.translate(0, 0, -depth / 2 + bevel); if (col) b.col = col; b.add(g, m || new T.Matrix4());
  }

  // ================================================================ wheels ================================================================
  // tyre: lathe profile with rim protector, rounded shoulders and four circumferential grooves; axis +Z = outer face
  function tyreGeo(R, w, rb, opt) {
    const b = new Bld(true), h = w / 2, wall = R - rb, o = opt || {};
    const P = [[rb + 0.004, -h * 0.78], [rb + 0.013, -h * 0.92], [rb + 0.026, -h * 0.97], [rb + wall * 0.45, -h], [rb + wall * 0.8, -h * 0.97], [R - 0.012, -h * 0.9], [R - 0.003, -h * 0.76], [R, -h * 0.62]];
    for (const g of [-0.42, -0.14, 0.14, 0.42]) P.push([R, (g - 0.07) * h], [R - 0.008, (g - 0.05) * h], [R - 0.008, (g + 0.05) * h], [R, (g + 0.07) * h]);
    P.push([R, h * 0.62], [R - 0.003, h * 0.76], [R - 0.012, h * 0.9], [rb + wall * 0.8, h * 0.97], [rb + wall * 0.45, h], [rb + 0.026, h * 0.97], [rb + 0.013, h * 0.92], [rb + 0.004, h * 0.78]);
    const g = new T.LatheGeometry(V2(P.map((q) => [q[0], q[1]]).reverse().map((q) => [q[0], -q[1]])), o.seg || 80); g.rotateX(PI / 2);
    const pa = g.attributes.position, c = []; for (let i = 0; i < pa.count; i++) { const r = Math.hypot(pa.getX(i), pa.getY(i)), k = r > R - 0.006 ? 0.028 : r > R - 0.014 ? 0.034 : 0.05; c.push(k, k, k * 1.04); }
    b.add(g, new T.Matrix4()); b.c = c;
    // tread blocks: shallow transverse sipes across the shoulders (raised ribs), so the tyre reads as rolling at speed
    if (o.sipes) { const n = o.sipes; b.col = [0.022, 0.022, 0.023]; for (let k = 0; k < n; k++) { const a = k / n * 2 * PI; for (const s of [-1, 1]) b.add(new T.BoxGeometry(0.006, 0.0035, h * 0.26), M4(Math.cos(a) * (R + 0.0005), Math.sin(a) * (R + 0.0005), s * h * 0.68, 0, 0, a + PI / 2)); } }
    return b.geo();
  }
  // alloy wheel (car_e300.js's twin-spoke rim generalised): barrel and machined lip, n spoke groups (one or two spokes each) with a concave
  // dish, machined faces and painted flanks, raised hub with bolts and a plain centre disc (no emblem). sc scales the 19-inch radii
  // (0.94 for 18-inch, 0.89 for 17-inch). opt: { n, pair, lat0, lat1 (spoke offset from the group centre at hub and rim), hw0, hw1
  // (spoke half widths), dish, dep, face, flank, dark, cap, bolts }
  function rimSpokes(rw, sc, opt) {
    const o = Object.assign({ n: 5, pair: 2, lat0: 0.0105, lat1: 0.031, hw0: 0.0165, hw1: 0.0125, dish: 0.012, dep: 0.034, face: [0.82, 0.83, 0.85], flank: [0.2, 0.205, 0.215], dark: [0.06, 0.06, 0.065], cap: [0.55, 0.56, 0.58], bolts: 5 }, opt || {});
    const b = new Bld(true), h = rw / 2, fo = h + 0.004, BR = o.flank, MC = o.face, DK = o.dark, S = (r) => r * sc;
    lathe(b, [[S(0.239), fo - 0.012], [S(0.251), fo - 0.004], [S(0.2565), fo], [S(0.2575), fo - 0.008], [S(0.2505), fo - 0.016]], 64, MC);
    lathe(b, [[S(0.2505), fo - 0.016], [S(0.236), fo - 0.03], [S(0.232), h * 0.4], [S(0.214), h * 0.1], [S(0.214), -h * 0.55], [S(0.236), -h * 0.8], [S(0.2525), -h * 0.98]], 48, BR);
    lathe(b, [[S(0.214), -h * 0.4], [S(0.06), -h * 0.4]], 28, DK);
    const N = 7, dep = o.dep, sides = o.pair === 2 ? [-1, 1] : [0];
    for (let k = 0; k < o.n; k++) for (const sd of sides) {
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, r = lerp(S(0.07), S(0.238), t), lat = sd * lerp(o.lat0, o.lat1, t) * sc, hw = lerp(o.hw0, o.hw1, t) * sc, a0 = k * 2 * PI / o.n + PI / 2;
        const wf = fo - 0.006 - o.dish * Math.sin(PI * Math.min(t * 1.1, 1)) - 0.004 * t;
        pts.push([r, a0 + Math.atan2(lat - hw, r), a0 + Math.atan2(lat + hw, r), wf]);
      }
      const v = (r, a, w, c, nx, ny, nz) => { b.col = c; return b.v(Math.cos(a) * r, Math.sin(a) * r, w, nx, ny, nz); };
      for (let i = 0; i < N; i++) {
        const [r0, l0, h0, w0] = pts[i], [r1, l1, h1, w1] = pts[i + 1];
        let a = v(r0, l0, w0, MC, 0, 0, 1), c = v(r0, h0, w0, MC, 0, 0, 1), d = v(r1, h1, w1, MC, 0, 0, 1), e = v(r1, l1, w1, MC, 0, 0, 1); b.tri(a, d, c); b.tri(a, e, d);
        for (const [s0, s1] of [[l0, l1], [h0, h1]]) {
          const am = (s0 + s1) / 2 + (s0 === l0 ? -PI / 2 : PI / 2), nx = Math.cos(am), ny = Math.sin(am);
          a = v(r0, s0, w0, BR, nx, ny, 0); c = v(r0, s0, w0 - dep, BR, nx, ny, 0); d = v(r1, s1, w1 - dep, BR, nx, ny, 0); e = v(r1, s1, w1, BR, nx, ny, 0);
          s0 === l0 ? (b.tri(a, c, d), b.tri(a, d, e)) : (b.tri(a, d, c), b.tri(a, e, d));
        }
      }
    }
    lathe(b, [[0.0, fo + 0.002], [S(0.03), fo + 0.002], [S(0.031), fo - 0.001], [S(0.04), fo - 0.004], [S(0.068), fo - 0.007], [S(0.085), fo - 0.02], [S(0.088), fo - 0.04]], 36, BR);
    lathe(b, [[0, fo + 0.0035], [S(0.026), fo + 0.0035], [S(0.0285), fo + 0.001]], 30, o.cap);
    for (let k = 0; k < o.bolts; k++) { const a = k * 2 * PI / o.bolts + PI / o.bolts; b.col = [0.7, 0.71, 0.73]; b.add(new T.CylinderGeometry(0.0095, 0.0095, 0.01, 6).rotateX(PI / 2), M4(Math.cos(a) * S(0.056), Math.sin(a) * S(0.056), fo - 0.002)); b.col = DK; b.add(new T.CylinderGeometry(0.0105, 0.0105, 0.003, 12).rotateX(PI / 2), M4(Math.cos(a) * S(0.056), Math.sin(a) * S(0.056), fo - 0.0055)); }
    return b.geo();
  }
  // wheel wells: a dark liner from just inside the arch lip to the inner wall, a painted return at the lip (arc: side-view points [x, y])
  function archWells(paint, under, sideZ, arc, cy, zIn) {
    const cx = (arc[0][0] + arc[arc.length - 1][0]) / 2, [o, io] = mark(under), [o2, io2] = mark(paint), path = arc.map((q) => [q[0], q[1], sideZ(q[0], q[1])]);
    for (const [b, z0, z1] of [[paint, 0, 0.022], [under, 0.02, 0.34]]) {
      const s0 = b.p.length / 3;
      for (const q of path) { const nx = cx - q[0], ny = cy - q[1], l = Math.hypot(nx, ny); if (b.c) b.col = [0.7, 0.7, 0.7]; b.v(q[0], q[1], q[2] - z0, nx / l, ny / l, 0); b.v(q[0], q[1], b === under ? zIn : q[2] - z1, nx / l, ny / l, 0); }
      for (let i = 0; i < path.length - 1; i++) { const A = s0 + i * 2; b.tri(A, A + 2, A + 3); b.tri(A, A + 3, A + 1); }
    }
    const s0 = under.p.length / 3; under.v(cx, cy, zIn, 0, 0, 1); for (const q of arc) under.v(q[0], q[1], zIn, 0, 0, 1); for (let i = 1; i < arc.length; i++) under.tri(s0, s0 + i, s0 + i + 1);
    mirror(under, o, io); mirror(paint, o2, io2);
  }
  // polyline densified: n points per segment
  const dens = (pts, n) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n; o.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]); } o.push(pts[pts.length - 1]); return o; };
  // brake disc (vented ring, dark hat) and caliper on the knuckle (it steers, does not spin); col: { disc, hat, caliper }
  function brakeGeo(rd, w, front, col, inset) {
    const b = new Bld(true), wc = w / 2 - (inset || 0.095), th = front ? 0.028 : 0.022, C = col || {}, DI = C.disc || [0.36, 0.36, 0.37], HT = C.hat || [0.12, 0.12, 0.12], CA = C.caliper || [0.2, 0.2, 0.21];
    lathe(b, [[0.098, wc + th / 2], [rd, wc + th / 2], [rd, wc - th / 2], [0.098, wc - th / 2]], 48, DI);
    lathe(b, [[rd - 0.004, wc + th / 2 - 0.004], [rd - 0.004, wc - th / 2 + 0.004]], 48, [0.08, 0.08, 0.08]);
    lathe(b, [[0, wc + th / 2 + 0.03], [0.07, wc + th / 2 + 0.03], [0.085, wc + th / 2 + 0.01], [0.098, wc + th / 2]], 32, HT);
    const ac = PI * 0.86, span = front ? 0.55 : 0.45, r0 = rd - (front ? 0.055 : 0.045), r1 = rd + 0.016, wz0 = wc - th / 2 - 0.026, wz1 = wc + th / 2 + 0.03;
    const sh = new T.Shape(); sh.absarc(0, 0, r1, ac - span / 2, ac + span / 2, false); sh.absarc(0, 0, r0, ac + span / 2, ac - span / 2, true);
    b.col = CA; b.add(new T.ExtrudeGeometry(sh, { depth: wz1 - wz0, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 10 }), M4(0, 0, wz0));
    // dust shield behind the disc
    lathe(b, [[0.06, wc - th / 2 - 0.035], [rd + 0.01, wc - th / 2 - 0.03], [rd + 0.02, wc - th / 2 - 0.012]], 40, [0.05, 0.05, 0.05]);
    return b.geo();
  }

  // ================================================================ materials ================================================================
  function iblFix(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', T.ShaderChunk.lights_fragment_maps.replace('iblIrradiance +=', 'iblIrradiance += 0.2 *')); }
  function paintFix(sh) {
    iblFix(sh); sh.fragmentShader = sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float pw = smoothstep( 0.55, 0.8, min( diffuse.r, min( diffuse.g, diffuse.b ) ) );\n\tvec4 diffuseColor = vec4( diffuse * ( 1.0 - ( 0.4 - 0.2 * pw ) * smoothstep( 0.15, 0.6, max( diffuse.r, max( diffuse.g, diffuse.b ) ) ) ), opacity );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= 1.0 - pw;')
      .replace('#include <lights_fragment_end>', 'irradiance *= 1.0 - 0.3 * pw; radiance *= 1.0 - 0.45 * pw;\n\t#ifdef CLEARCOAT\n\tclearcoatRadiance *= 1.0 - 0.45 * pw;\n\t#endif\n#include <lights_fragment_end>');
  }
  function pbr(o, e, fix) { const m = new (o.clearcoat || o.transmission ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)(o); m.envMapIntensity = m.userData.e = e; m.onBeforeCompile = fix || iblFix; return m; }
  const TEX = {};
  // honeycomb (grille, intakes): dark hexagon cells with glossy rims, tiled (canvas; none outside a browser)
  function honeycomb() {
    if (TEX.hc || typeof document === 'undefined') return TEX.hc || null;
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 56; const g = cv.getContext('2d'); g.fillStyle = '#1b1c1f'; g.fillRect(0, 0, 64, 56); g.fillStyle = '#030304';
    const hex = (cx, cy, r) => { g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * PI / 3; g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); g.fill(); };
    for (const [cx, cy] of [[0, 0], [32, 0], [64, 0], [16, 28], [48, 28], [0, 56], [32, 56], [64, 56]]) hex(cx, cy, 13.5);
    const t = TEX.hc = new T.CanvasTexture(cv); t.encoding = T.sRGBEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
  }
  // textured black plastic (bumpers, cladding): fine noise grain so it reads as moulded plastic rather than paint
  function grain() {
    if (TEX.gr || typeof document === 'undefined') return TEX.gr || null;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), im = g.createImageData(64, 64);
    let s = 12345; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 64 * 64; i++) { const v = 150 + rnd() * 105; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0); const t = TEX.gr = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; return t;
  }
  // only body paint may carry the paint colour exactly (the garage recolours every material in the factory colour)
  function finishMaterials(M, s, prefix, paintKeys) {
    const fac = lin(s.color).getHex();
    for (const k in M) if (!paintKeys.includes(k) && M[k].color && M[k].color.getHex() === fac) M[k].color.r += 2 / 255;
    for (const k in M) M[k].name = prefix + '.' + k;
    return M;
  }

  // ================================================================ assembly ================================================================
  const PO = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  function assemble(s, cfg) {
    const G = cfg.G, M = cfg.M, g = new T.Group(), body = new T.Group();
    body.position.set(s.a, cfg.yOff || 0, 0); g.add(body);
    const hiddenInside = [], byKey = {};
    for (const k in G.body) {
      if (cfg.driver && cfg.skipDriver && cfg.skipDriver.includes(k)) continue;
      const mat = B.kitNormals ? new T.MeshNormalMaterial({ side: T.DoubleSide }) : M[cfg.matOf && cfg.matOf[k] || k];
      const m = new T.Mesh(G.body[k], mat); byKey[k] = m;
      m.castShadow = (cfg.shadow || ['paint', 'trim', 'gloss']).includes(k); body.add(m);
      if ((cfg.hidden || ['glass']).includes(k)) hiddenInside.push(m);
    }
    const wheels = [], steer = [];
    for (let r = 0; r < 2; r++) for (const sd of [-1, 1]) {
      const W = G.wheel[r], piv = new T.Group(), spin = new T.Group(), zo = cfg.wheelZ[r] - W.w / 2 - s.track / 2;
      piv.position.set(r ? -s.b : s.a, s.R, sd * s.track / 2); piv.add(spin); g.add(piv); wheels.push(spin); if (!r) steer.push(piv);
      const ty = new T.Mesh(W.tyre, M.tyre), rm = new T.Mesh(W.rim, M.rim), br = new T.Mesh(W.brake, M.disc); ty.castShadow = true;
      for (const m of [ty, rm]) { m.position.z = sd * zo; if (sd < 0) m.rotation.y = PI; spin.add(m); }
      br.position.z = sd * zo; br.scale.z = sd; piv.add(br);
    }
    const ex = cfg.extra ? cfg.extra(g, M, body, byKey) || {} : {};
    let beam = null; const dimK = cfg.dimKeys || ['paint', 'glass', 'chrome', 'gloss', 'trim', 'rim', 'hlens', 'tlens', 'house'];
    const setLights = (on, beams) => {
      if (beams && !beam && B.headBeam) beam = B.headBeam(g, s.a + cfg.noseX); if (beam) beam.visible = !!beams;
      M.lampN.color.setScalar(on ? 1 : (cfg.lampDay === undefined ? 0.07 : cfg.lampDay));
      for (const k of dimK) if (M[k]) M[k].envMapIntensity = M[k].userData.e * (on ? 0.35 : 1);
      if (ex.setLights) ex.setLights(on, beams);
    };
    setLights(false);
    const cockpit = cfg.driver ? B.makeCockpit(g, { mount: cfg.mount.clone().add(body.position), eyeY: body.position.y + cfg.eyeY, tilt: cfg.tilt, hiddenInside, gauges: !!cfg.gauges }) : null;
    return { group: g, wheels, steer, brake: M.brake, setLights, noseX: s.a + cfg.noseX, tailX: s.a + cfg.tailX, cockpit };
  }

  B.carKit = {
    mono, smin, sstep, clamp, lerp, lin, qinv, sd2, sdLine, sdRBox, superPoly, M4, nrm3, V2, PO,
    Bld, body, fld, region, sweep, ring, vPatch, mirror, mark, lathe, slab, tyreGeo, brakeGeo, rimSpokes, archWells, dens,
    pbr, iblFix, paintFix, honeycomb, grain, finishMaterials, assemble, NR, RB,
  };
})();
