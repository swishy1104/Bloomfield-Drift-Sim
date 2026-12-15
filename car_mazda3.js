/* Bloomfield Drift — 2021 Mazda3 2.5 Turbo hatchback (BP, Snowflake White Pearl), and the loft kit shared with car_miata.js.
   What this file adds: the Mazda3's high-detail model. It wraps BD.buildCar: spec.id 'mazda3' gets this model, every other id still
   goes to the builders before it. Public surface (unchanged from cars.js): BD.buildCar(spec, driver) -> { group, wheels[FL,FR,RL,RR],
   steer[L,R], brake (MeshBasicMaterial the game recolours), setLights(on, beams), noseX, tailX, cockpit }; +X forward, +Y up, +Z right,
   origin = CG on the ground. Also BD.loftKit (below), the body engine of car_e300.js made data-driven, used by car_miata.js too.
   How it is made (shape frame: x forward from the front axle, y up from the ground at static ride, z right, metres; all dimensions
   from the spec in physics.js: wheelbase 2.725, track 1.57, length 4.46, width 1.80 (body 1.795), height 1.44, 215/45 R18 tyres):
   - Body: one skin lofted through ~270 stations x 49 rows per half-section, exactly as car_e300.js builds its body: a section is the
     region under the top surface (bonnet, cowl, windscreen, roof, tailgate glass and spoiler), inside the side surface (sill, the
     lower door line, shoulder) and above the floor; the nose and tail are swept faces (centreline profile + plan sweep) that clip
     the side. Proportions were traced over public-domain-licence photos used only as reference (Wikimedia Commons: a 2019 Mazda3
     SE-L hatchback front three-quarter, a 2019 sedan front three-quarter): long bonnet, cab set back, the thick C-pillar with the
     window line kicking up into it, the short rounded tail.
   - Panels: windows, the gloss-black window surround, lamps, grille, intake and wheel arches are signed-distance outlines cut into
     the skin (no stair steps); openings are filled by recessed parts.
   - Parts: slim head lamps behind clear lenses (projector, the LED guide along the top, signature-wing chrome running under the
     lamp into the grille frame), the dot-pattern grille, black lower intake and splitter, round twin-ring tail lamps in slim units
     wrapping into the tailgate, roof spoiler, black lower bumper with its diffuser, twin exhausts, gloss black mirrors (Turbo),
     handles, wipers, shark fin, blank plate; cabin with the dash, three-dial cluster, centre screen, seats, mirror; 18-inch black
     metallic twin-five-spoke wheels on 215/45 R18, vented discs and calipers that steer but do not spin.
   No logos, badges, lettering or numbers anywhere. Geometry is built once and cached (warmed when the page goes idle); every
   build gets fresh materials. Budget ~130k triangles, ~30 meshes. Materials are named 'mazda3.<part>'.
   BD.loftKit: { mono, smin, sstep, clamp, lerp, lin, sd2, sdLine, sdRBox, Bld, M4, nrm3, split, sweep, vPatch, mirror, mark, lathe,
   tyreGeo, rimGeo, brakeGeo, body(D) (the loft engine, see the comment above it), pbr, iblFix, paintFix, texture(w, h, draw),
   assemble(...) (meshes, wheels, lights, cockpit) }. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {});
  if (!T || typeof B.buildCar !== 'function') return;      // cars.js must load first
  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const lin = (h) => new T.Color(h).convertSRGBToLinear();

  // ================================================================ loft kit ================================================================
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

  // ---- the loft engine. D (the car's shape, all functions of x unless noted):
  //   XN, XT nose and tail x; XL, XLR x where the top meets the front / rear face at the centre (bonnet edge, tailgate lip)
  //   xf(y), xr(y) centreline x of the front / rear face; QF(y, o), QR(y, o) their plan sweeps o = [k2, c, z0] (setback k2 z^2 + c (z - z0)+^2)
  //   fT, fB top and bottom centreline y; fyJ, fzJ the side / top junction (shoulder) y and plan half-width; fzG, fyG glass base or
  //   wing top; fzR, fdR the crown's rail corner (half-width, drop below the centre); fP crown exponent; fyL, fcL lower line y and
  //   crease strength; fzM, fzS half-width at mid height and sill; dome(x, u) bonnet bumps; sy [4 heights of the side knots], sIn, sOut
  //   blendF, blendR [x0, x1] where the shoulder hands over to the faces; rj(x), rb(x) junction / floor fillet radii; botK, botW floor
  //   crown; side(c) optional side knots [[y, z, corner?], ...] below the junction (replaces sy...creaseOut); KF, KR blend widths into the faces; h(x) station spacing, tipF, tipR; free(x) true where the wing may rise above the bonnet
  //   (no G/R clamps); creaseOut (m) how far the lower line stands proud; ao [y0, y1] baked ground shadow on paint.
  const BANDS = [3, 3, 8, 6, 2, 3, 7, 16], RB = [0]; for (const b of BANDS) RB.push(RB[RB.length - 1] + b);
  const NR = RB[RB.length - 1] + 1;                                   // 49 rows: 0 = floor centre ... 48 = top centre
  const CROWN = [1, 0.94, 0.87, 0.79, 0.70, 0.60, 0.53, 0.50, 0.47, 0.40, 0.31, 0.25, 0.215, 0.185, 0.12, 0.06, 0];
  function body(D) {
    const { XN, XT, XL, XLR, xf, xr, fT, fB, fyJ, fzJ, fzG, fyG, fzR, fdR, fP, fyL, fcL, fzM, fzS, QF, QR } = D;
    const dome = D.dome || (() => 0), KF = D.KF || 0.06, KR = D.KR || 0.12, SY = D.sy, botK = D.botK || 0.022, botW = D.botW || 0.85;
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
        const wF = sstep(D.blendF[0], D.blendF[1], x), wR = 1 - sstep(D.blendR[0], D.blendR[1], x);
        c.zJ = Math.min(c.zJm, lerp(c.zJm, wF > 0 ? Zf(x, c.yJ) : Zr(x, c.yJ), Math.max(wF, wR)));
      }
      c.zR = fzR(x); c.yR = c.T - fdR(x); c.zG = fzG(x); c.yG = fyG(x); c.p = fP(x);
      c.zG = Math.min(c.zG, c.zJ * 0.93); c.zR = Math.min(c.zR, c.zG * 0.86, c.zJ * 0.78);
      if (!(D.free && D.free(x))) { c.yG = Math.min(c.yG, lerp(c.yJ, c.T, 0.3)); c.yR = clamp(c.yR, lerp(c.yG, c.T, 0.45), c.T); }
      if (c.zJ < 1e-4) { c.zG = c.zR = 0; c.yG = c.yR = c.T; }
      c.yL = fyL(x); c.cL = fcL(x); c.zM = fzM(x); c.zS = fzS(x);
      return c;
    }
    function topCurve(c) {
      if (c.zJ < 1e-4) return () => c.T;
      const k = [], dT = c.T - c.yR;
      for (const f of [0, 0.35, 0.6, 0.8, 0.92]) k.push([f * c.zR, c.T - dT * Math.pow(f, c.p)]);
      k.push([c.zR, c.yR]);
      const gz = c.zG - c.zR, gy = c.yG - c.yR, gl = Math.hypot(gz, gy) || 1, bul = (D.bow || 0.012) * Math.min(1, gl / 0.3);
      for (const f of [0.33, 0.67]) { const s = Math.sin(PI * f) * bul; k.push([c.zR + gz * f - gy / gl * s, c.yR + gy * f + gz / gl * s]); }
      k.push([c.zG, c.yG]); k.push([lerp(c.zJ, c.zG, 0.35), lerp(c.yJ, c.yG, 0.55)]); k.push([c.zJ, c.yJ]); k.push([c.zJ + 0.04, c.yJ - 0.3]);
      for (let i = 1; i < k.length; i++) if (k[i][0] <= k[i - 1][0] + 1e-6) k[i][0] = k[i - 1][0] + 1e-6;
      const f = mono(k), x = c.x, zr = c.zR; return (z) => f(z) + dome(x, z / zr);
    }
    function sideCurve(c) {
      const zt = Math.max(c.zJm, c.zJ), yt = c.yJ, k = [];
      const zL = lerp(lerp(c.zM, zt, (c.yL - SY[3]) / Math.max(yt - SY[3], 0.05)), c.zM + (D.creaseOut || 0.009), c.cL);
      for (const q of D.side ? D.side(c) : [[SY[0], c.zS - D.sIn], [SY[1], c.zS], [SY[2], c.zS + D.sOut], [SY[3], c.zM], [c.yL, zL, 1]]) if (q[0] < yt - 0.02) k.push(q);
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
    // first root of g (positive at a) on [a, b]: scanned first, since g can dip below zero and come back (a junction near a face)
    // (when it only touches zero, as where the top meets a face tangentially, the touching point is taken)
    const rootf = (g, a, b) => { let ga = g(a); if (ga <= 0) return a; let gm = ga, zm = a; const a0 = a, b0 = b, NS = 48; for (let k = 1; k <= NS; k++) { const m = a0 + (b0 - a0) * k / NS, gv = g(m); if (gv < gm) { gm = gv; zm = m; } if (gv <= 0) { b = m; break; } if (k < NS) a = m; } let gb = g(b); if (gb > 0) return gm < 0.015 ? zm : b; for (let i = 0; i < 40; i++) { const m = (a + b) / 2, gm = g(m); if (gm > 0) { a = m; ga = gm; } else { b = m; gb = gm; } } return (a + b) / 2; };
    const KB = new Int8Array(NR), KA = new Int8Array(NR), PB = new Float64Array(NR), PA = new Float64Array(NR);
    function section(x, out, nrm) {
      const c = ctl(x), top = topCurve(c), side = sideCurve(c), bot = (z) => c.B + botK * Math.pow(z / botW, 4);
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
        if (k === 0) { const yz = 4 * botK * p * p * p / Math.pow(botW, 4); return unit((cP.B - cM.B) / dd, -1, yz); }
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
      const h = D.h, S = []; for (let k = 0; k <= 7; k++) S.push(XN - D.tipF * k * k);
      for (let x = S[S.length - 1] - h(S[S.length - 1]); x > XT + 0.0105; x -= h(x)) S.push(x);
      for (let k = 7; k >= 0; k--) S.push(XT + D.tipR * k * k);
      return S;
    }
    const QC = new Map();
    function stn(x) { const k = Math.round(x * 4000); let v = QC.get(k); if (!v) { const c = ctl(x); v = { top: topCurve(c), side: sideCurve(c) }; QC.set(k, v); } return v; }
    const sideZ = (x, y) => stn(x).side(y), topY = (x, z) => stn(x).top(z);
    const faceX = (z, y) => { QF(y, q0); return xf(y) - Qv(z, q0); }, rearX = (z, y) => { QR(y, q0); return xr(y) + Qv(z, q0); };

    // skin: every cell of the grid, split along the region outlines it crosses, emitted (both sides) into the builder of its region.
    // R: regions { m, p, box, c: [[field {f, cut}, sign], ...] }; opt.cabin [x0, x1, y0] (liner copy), opt.fine (m) finest cell near outlines, opt.house(m, emit(off, col, dir?), cx, cy, cz) (lamp housings: the lens again, pushed in along the normals or dir; regions with fine: true get sub-cells)
    function skin(bl, info, R, opt) {
      const S = stations(), NS = S.length, P = new Float64Array(NS * NR * 3), sec = new Float64Array(NR * 2), nr = new Float64Array(NR * 6);
      const NA = new Float32Array(NS * NR * 3), NB = new Float32Array(NS * NR * 3);
      for (let i = 0; i < NS; i++) {
        section(S[i], sec, nr);
        for (let j = 0; j < NR; j++) { const q = (i * NR + j) * 3; P[q] = S[i]; P[q + 1] = sec[j * 2 + 1]; P[q + 2] = sec[j * 2]; for (let k = 0; k < 3; k++) { NB[q + k] = nr[j * 6 + k]; NA[q + k] = nr[j * 6 + 3 + k]; } }
      }
      const maps = {}, CB = opt.cabin, cab = (x, y) => x > CB[0] && x < CB[1] && y > CB[2], AO = D.ao || [0.12, 0.55];
      const vtx = (i, j, top) => { const q = (i * NR + j) * 3, N = top ? NB : NA; return [P[q], P[q + 1], P[q + 2], N[q], N[q + 1], N[q + 2], (i * NR + j) * 2 + top]; };
      const vid = (key, b, v, sd, off, col, dir) => {
        const k = v[6], mk = sd > 0 ? key : key + '-', mp = maps[mk] || (maps[mk] = new Int32Array(NS * NR * 2).fill(-1));
        if (k >= 0 && mp[k] >= 0) return mp[k];
        let nx = v[3], ny = v[4], nz = v[5]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (col) b.col = col; else if (b.c) { const ao = 0.5 + 0.5 * sstep(AO[0], AO[1], v[1]); b.col[0] = b.col[1] = b.col[2] = ao; }
        const id = col ? (dir ? b.v(v[0] + dir[0] * off, v[1] + dir[1] * off, sd * (v[2] + dir[2] * off), nx, ny, sd * nz) : b.v(v[0] - nx * off, v[1] - ny * off, sd * (v[2] - nz * off), nx, ny, sd * nz))
          : off ? b.v(v[0] - nx * off, v[1] - ny * off, sd * (v[2] - nz * off), -nx, -ny, -sd * nz) : b.v(v[0], v[1], sd * v[2], nx, ny, sd * nz);
        if (k >= 0) mp[k] = id; return id;
      };
      const emit = (key, b, pc, off, col, dir) => {
        for (const sd of [1, -1]) {
          const ids = pc.map((v) => vid(key, b, v, sd, off, col, dir)), p = b.p, n = b.n;
          for (let k = 1; k < ids.length - 1; k++) {
            const a = ids[0], c = ids[k], e = ids[k + 1], ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
            const ux = p[c * 3] - ax, uy = p[c * 3 + 1] - ay, uz = p[c * 3 + 2] - az, wx = p[e * 3] - ax, wy = p[e * 3 + 1] - ay, wz = p[e * 3 + 2] - az;
            const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx; if (fx * fx + fy * fy + fz * fz < 1e-16) continue;
            const s = fx * (n[a * 3] + n[c * 3] + n[e * 3]) + fy * (n[a * 3 + 1] + n[c * 3 + 1] + n[e * 3 + 1]) + fz * (n[a * 3 + 2] + n[c * 3 + 2] + n[e * 3 + 2]);
            s >= 0 ? b.tri(a, c, e) : b.tri(a, e, c);
          }
        }
      };
      let cuts = 0; const cand = [], FINE = opt.fine || 0;
      for (let i = 0; i < NS - 1; i++) for (let j = 0; j < NR - 1; j++) {
        const poly = [vtx(i, j, 0), vtx(i + 1, j, 0), vtx(i + 1, j + 1, 1), vtx(i, j + 1, 1)];
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const v of poly) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]); }
        if (x1 - x0 + y1 - y0 + z1 - z0 < 1e-9) continue;
        cand.length = 0; for (const r of R) if (r.box[0] <= x1 && r.box[1] >= x0 && r.box[2] <= y1 && r.box[3] >= y0 && r.box[4] <= z1 && r.box[5] >= z0) cand.push(r);
        // a cell much larger than the detail an outline crossing it carries (a slim lamp, a thin strip) is first cut into n x n
        // bilinear sub-cells, so an outline lying wholly inside the cell still splits it (the sub-cell edges stay on the cell's)
        let subs = [poly];
        if (cand.length && FINE) {
          const sz = Math.max(x1 - x0, y1 - y0, z1 - z0); let near = false;
          // missed: a field whose sign over a 5 x 5 sample of the cell changes where its corners' do not, or changes more than once
          if (sz > FINE * 1.5) for (const r of cand) if (r.fine) for (const cd of r.c) {
            const fl = cd[0]; if (!fl.cut || near) continue; let nn = 0, np = 0, cn = 0, cp = 0;
            for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) {
              const u = a / 4, w = b / 4, k0 = (1 - u) * (1 - w), k1 = u * (1 - w), k2 = u * w, k3 = (1 - u) * w;
              const f = fl.f(k0 * poly[0][0] + k1 * poly[1][0] + k2 * poly[2][0] + k3 * poly[3][0], k0 * poly[0][1] + k1 * poly[1][1] + k2 * poly[2][1] + k3 * poly[3][1], k0 * poly[0][2] + k1 * poly[1][2] + k2 * poly[2][2] + k3 * poly[3][2]);
              if (f < 0) nn++; else np++; if ((a === 0 || a === 4) && (b === 0 || b === 4)) { if (f < 0) cn++; else cp++; }
            }
            if (nn && np && (!cn || !cp || (cn === 2 && cp === 2 && nn > 4 && np > 4 && (nn < 9 || np < 9)))) near = true;
          }
          if (near) {
            // ponytail: at most 8 x 8 sub-cells, so a hair-thin outline on a huge cell can still step; refine the station spacing there if it shows
            const n = Math.min(8, Math.ceil(sz / FINE)), g = [];
            for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
              const u = a / n, w = b / n, k0 = (1 - u) * (1 - w), k1 = u * (1 - w), k2 = u * w, k3 = (1 - u) * w, v = [0, 0, 0, 0, 0, 0, -1];
              for (let c = 0; c < 6; c++) v[c] = k0 * poly[0][c] + k1 * poly[1][c] + k2 * poly[2][c] + k3 * poly[3][c];
              if ((a === 0 || a === n) && (b === 0 || b === n)) v[6] = poly[a ? (b ? 2 : 1) : (b ? 3 : 0)][6];
              g.push(v);
            }
            subs = []; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const q = b * (n + 1) + a; subs.push([g[q], g[q + 1], g[q + n + 2], g[q + n + 1]]); }
          }
        }
        for (const sub of subs) {
        let pieces = [sub];
        if (cand.length) {
          const fs = [];
          for (const r of cand) for (const cd of r.c) { const fl = cd[0]; if (!fl.cut || fs.includes(fl)) continue; let mn = 1e9, mx = -1e9; for (const v of sub) { const f = fl.f(v[0], v[1], v[2]); if (f < mn) mn = f; if (f > mx) mx = f; } if (mn < 0 && mx >= 0) fs.push(fl); }
          for (const fl of fs) { const nx = []; for (const pc of pieces) { const sp = split(pc, fl.f); if (sp[0].length > 2) nx.push(sp[0]); if (sp[1].length > 2) nx.push(sp[1]); } pieces = nx; cuts++; }
        }
        for (const pc of pieces) {
          let cx = 0, cy = 0, cz = 0; for (const v of pc) { cx += v[0]; cy += v[1]; cz += v[2]; } cx /= pc.length; cy /= pc.length; cz /= pc.length;
          let best = null, bp = -1;
          for (const r of cand) { if (r.p <= bp) continue; let ins = true; for (const cd of r.c) if (cd[1] * cd[0].f(cx, cy, cz) >= 0) { ins = false; break; } if (ins) { best = r; bp = r.p; } }
          const m = best ? best.m : j < RB[1] && cy < (D.floorY || 0.3) ? 'under' : 'paint'; if (!m) continue;
          emit(m, bl[m], pc, 0);
          if (cab(cx, cy) && m !== 'glass' && m !== 'roofglass') emit('liner', bl.liner, pc, 0.014);
          // ponytail: no side walls between a lens and the housing behind it (a 2-3 cm slot shows at grazing angles); sweep the outline if that ever shows
          if (opt.house) opt.house(m, (off, col, dir) => emit(m + 'H', bl.house, pc, off, col, dir), cx, cy, cz);
        }
        }
      }
      info.stations = NS; info.cuts = cuts;
    }
    return { ctl, topCurve, sideCurve, section, stations, Zf, Zr, gradF, gradR, sideZ, topY, faceX, rearX, skin, D };
  }

  // ---- geometry builders ----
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
      if (this.uv) this.uv.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0);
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
  function split(pc, f) {
    const n = pc.length, fv = pc.map((v) => f(v[0], v[1], v[2])), A = [], Bo = [];
    for (let k = 0; k < n; k++) {
      const p = pc[k], q = pc[(k + 1) % n], fp = fv[k], fq = fv[(k + 1) % n];
      (fp < 0 ? A : Bo).push(p);
      if ((fp < 0) !== (fq < 0)) { const t = fp / (fp - fq), v = [0, 0, 0, 0, 0, 0, -1]; for (let i = 0; i < 6; i++) v[i] = p[i] + (q[i] - p[i]) * t; A.push(v); Bo.push(v); }
    }
    return [A, Bo];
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
  // a patch over a front- or rear-view outline (z, y) at x = xOf(z, y), facing along nx (+1 forward, -1 rearward); uv = (z, y) * us
  function vPatch(b, poly, xOf, nx, st, pad, us, col) {
    const sd = sd2(poly); let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of poly) { z0 = Math.min(z0, q[0]); z1 = Math.max(z1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const nz = Math.ceil((z1 - z0 + 2 * pad) / st), ny = Math.ceil((y1 - y0 + 2 * pad) / st), idx = new Int32Array((nz + 1) * (ny + 1)).fill(-1); if (col) b.col = col;
    const at = (i, j) => { const q = j * (nz + 1) + i; if (idx[q] < 0) { const z = z0 - pad + i * st, y = y0 - pad + j * st; idx[q] = b.v(xOf(z, y), y, z, nx, 0, 0); if (b.uv) b.uv.push(z * us, y * us); } return idx[q]; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nz; i++) { const zc = z0 - pad + (i + 0.5) * st, yc = y0 - pad + (j + 0.5) * st; if (sd(zc, yc) > pad) continue; const A = at(i, j), Bq = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1); nx > 0 ? (b.tri(A, Bq, C), b.tri(A, C, D)) : (b.tri(A, C, Bq), b.tri(A, D, C)); }
  }
  function mirror(b, o, io) {
    const n = b.p.length / 3, off = n - o;
    for (let i = o; i < n; i++) { b.p.push(b.p[i * 3], b.p[i * 3 + 1], -b.p[i * 3 + 2]); b.n.push(b.n[i * 3], b.n[i * 3 + 1], -b.n[i * 3 + 2]); if (b.c) b.c.push(b.c[i * 3], b.c[i * 3 + 1], b.c[i * 3 + 2]); if (b.uv) b.uv.push(-b.uv[i * 2], b.uv[i * 2 + 1]); }
    const ni = b.i.length; for (let k = io; k < ni; k += 3) b.i.push(b.i[k] + off, b.i[k + 2] + off, b.i[k + 1] + off);
  }
  const mark = (b) => [b.p.length / 3, b.i.length];
  const V2 = (a) => a.map((p) => new T.Vector2(p[0], p[1]));
  function lathe(b, prof, seg, col, a0, a1) { const g = new T.LatheGeometry(V2(prof), seg, a0 || 0, a1 || 2 * PI); g.rotateX(PI / 2); if (col) b.col = col; b.add(g, new T.Matrix4()); }

  // ---- wheels: axis +Z = outer face (right-hand wheel). R tyre radius, w tyre width, rb rim flange radius ----
  function tyreGeo(R, w, rb) {
    const b = new Bld(true), h = w / 2, wall = R - rb;
    const P = [[rb + 0.004, -h * 0.78], [rb + 0.013, -h * 0.92], [rb + 0.026, -h * 0.97], [rb + wall * 0.45, -h], [rb + wall * 0.8, -h * 0.97], [R - 0.010, -h * 0.9], [R - 0.0025, -h * 0.76], [R, -h * 0.62]];
    for (const g of [-0.42, -0.14, 0.14, 0.42]) P.push([R, (g - 0.07) * h], [R - 0.007, (g - 0.05) * h], [R - 0.007, (g + 0.05) * h], [R, (g + 0.07) * h]);
    P.push([R, h * 0.62], [R - 0.0025, h * 0.76], [R - 0.010, h * 0.9], [rb + wall * 0.8, h * 0.97], [rb + wall * 0.45, h], [rb + 0.026, h * 0.97], [rb + 0.013, h * 0.92], [rb + 0.004, h * 0.78]);
    const g = new T.LatheGeometry(V2(P.map((q) => [q[0], q[1]]).reverse().map((q) => [q[0], -q[1]])), 80); g.rotateX(PI / 2);
    const pa = g.attributes.position, c = []; for (let i = 0; i < pa.count; i++) { const r = Math.hypot(pa.getX(i), pa.getY(i)), k = r > R - 0.006 ? 0.028 : r > R - 0.012 ? 0.034 : 0.05; c.push(k, k, k * 1.04); }
    b.add(g, new T.Matrix4()); b.c = c; return b.geo();
  }
  // rim of bead radius rr and width rw. o: { spokes: [[n, [lateral offsets of the spokes of a group at the hub, at the rim]...]], hw: [hub, rim]
  // half widths, face, flank, lip colours, dish depth, lugs, pcd }. Built at the 19-inch size of car_e300.js and scaled to rr.
  function rimGeo(rw, rr, o) {
    const b = new Bld(true), h = rw / 2, fo = h + 0.004, BR = o.flank, MC = o.face, LP = o.lip || o.face, DK = [0.05, 0.05, 0.055];
    lathe(b, [[0.239, fo - 0.012], [0.251, fo - 0.004], [0.2565, fo], [0.2575, fo - 0.008], [0.2505, fo - 0.016]], 80, LP);
    lathe(b, [[0.2505, fo - 0.016], [0.236, fo - 0.03], [0.232, h * 0.4], [0.214, h * 0.1], [0.214, -h * 0.55], [0.236, -h * 0.8], [0.2525, -h * 0.98]], 64, BR);
    lathe(b, [[0.214, -h * 0.4], [0.06, -h * 0.4]], 32, DK);
    const N = 7, dep = o.depth || 0.034, n = o.n;
    for (let k = 0; k < n; k++) for (const sp of o.spokes) {
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, r = lerp(0.07, 0.238, t), lat = lerp(sp[0], sp[1], t), hw = lerp(o.hw[0], o.hw[1], t) * (sp[2] || 1), a0 = k * 2 * PI / n + PI / 2;
        const wf = fo - 0.006 - (o.dish || 0.012) * Math.sin(PI * Math.min(t * 1.1, 1)) - 0.004 * t;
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
    lathe(b, [[0.0, fo + 0.002], [0.03, fo + 0.002], [0.031, fo - 0.001], [0.04, fo - 0.004], [0.068, fo - 0.007], [0.085, fo - 0.02], [0.088, fo - 0.04]], 40, BR);
    lathe(b, [[0, fo + 0.0035], [0.026, fo + 0.0035], [0.0285, fo + 0.001]], 36, o.cap || [0.1, 0.1, 0.105]);
    const L = o.lugs || 5;
    for (let k = 0; k < L; k++) { const a = k * 2 * PI / L + PI / L, r = o.pcd || 0.056; b.col = [0.7, 0.71, 0.73]; b.add(new T.CylinderGeometry(0.0095, 0.0095, 0.01, 6).rotateX(PI / 2), M4(Math.cos(a) * r, Math.sin(a) * r, fo - 0.002)); b.col = DK; b.add(new T.CylinderGeometry(0.0105, 0.0105, 0.003, 12).rotateX(PI / 2), M4(Math.cos(a) * r, Math.sin(a) * r, fo - 0.0055)); }
    const g = b.geo(), s = rr / 0.2413, pa = g.attributes.position; for (let i = 0; i < pa.count; i++) pa.setXY(i, pa.getX(i) * s, pa.getY(i) * s); return g;
  }
  // brake disc (vented ring, dark hat) and a floating caliper; they sit on the steering knuckle, so they turn but do not spin
  function brakeGeo(rd, w, front, ca) {
    const b = new Bld(true), wc = w / 2 - 0.095, th = front ? 0.026 : 0.012, DI = [0.36, 0.36, 0.37], HT = [0.12, 0.12, 0.12], CA = ca || [0.33, 0.34, 0.36];
    lathe(b, [[0.098, wc + th / 2], [rd, wc + th / 2], [rd, wc - th / 2], [0.098, wc - th / 2]], 64, DI);
    lathe(b, [[0, wc + th / 2 + 0.03], [0.07, wc + th / 2 + 0.03], [0.085, wc + th / 2 + 0.01], [0.098, wc + th / 2]], 32, HT);
    // ponytail: a ring of dark slots stands in for the vanes seen through the spokes; real vane geometry if a close-up ever needs it
    for (let k = 0; k < 36; k++) { const a = k * 2 * PI / 36; b.col = [0.2, 0.2, 0.2]; b.add(new T.PlaneGeometry(0.018, 0.0016).translate(rd - 0.03, 0, 0).rotateZ(a), M4(0, 0, wc + th / 2 + 0.0006)); }
    const ac = PI * 0.86, span = front ? 0.5 : 0.42, r0 = rd - (front ? 0.05 : 0.04), r1 = rd + 0.016, wz0 = wc - th / 2 - 0.026, wz1 = wc + th / 2 + 0.03;
    const sh = new T.Shape(); sh.absarc(0, 0, r1, ac - span / 2, ac + span / 2, false); sh.absarc(0, 0, r0, ac + span / 2, ac - span / 2, true);
    b.col = CA; b.add(new T.ExtrudeGeometry(sh, { depth: wz1 - wz0, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 10 }), M4(0, 0, wz0));
    return b.geo();
  }

  // ---- materials ----
  function iblFix(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', T.ShaderChunk.lights_fragment_maps.replace('iblIrradiance +=', 'iblIrradiance += 0.2 *')); }
  function paintFix(sh) {
    iblFix(sh); sh.fragmentShader = sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float pw = smoothstep( 0.55, 0.8, min( diffuse.r, min( diffuse.g, diffuse.b ) ) );\n\tvec4 diffuseColor = vec4( diffuse * ( 1.0 - ( 0.4 - 0.2 * pw ) * smoothstep( 0.15, 0.6, max( diffuse.r, max( diffuse.g, diffuse.b ) ) ) ), opacity );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= 1.0 - pw;')
      .replace('#include <lights_fragment_end>', 'irradiance *= 1.0 - 0.3 * pw; radiance *= 1.0 - 0.45 * pw;\n\t#ifdef CLEARCOAT\n\tclearcoatRadiance *= 1.0 - 0.45 * pw;\n\t#endif\n#include <lights_fragment_end>');
  }
  function pbr(o, e, fix) { const m = new (o.clearcoat || o.transmission ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)(o); m.envMapIntensity = m.userData.e = e; m.onBeforeCompile = fix || iblFix; return m; }
  // a small tiled canvas texture drawn by draw(ctx, w, h) (null outside a browser)
  function texture(w, h, draw, srgb) {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
    const t = new T.CanvasTexture(cv); if (srgb !== false) t.encoding = T.sRGBEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
  }
  // the shared material set; extra = { key: material } for the car's own; only body paint may carry the paint colour exactly (the
  // garage recolours by it)
  function materials(s, name, extra) {
    const D = T.DoubleSide, M = {
      paint: pbr({ color: lin(s.color), metalness: 0.45, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, side: D, vertexColors: true }, 1.1, paintFix),
      under: new T.MeshLambertMaterial({ color: lin(0x0b0b0c), side: D }),
      trim: pbr({ color: lin(0x0d0d0e), roughness: 0.55, metalness: 0.1, side: D }, 0.6),
      gloss: pbr({ color: lin(0x050506), roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, side: D }, 1.3),
      chrome: pbr({ color: lin(0xe9ebee), roughness: 0.07, metalness: 1, side: D }, 1.25),
      glass: pbr({ color: lin(0x0c1116), roughness: 0.02, metalness: 0, transmission: 0.45, transparent: true }, 1.05),
      hlens: pbr({ color: lin(0xffffff), roughness: 0.02, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }, 1.4),
      tlens: pbr({ color: lin(0x5a0306), roughness: 0.05, metalness: 0, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.03 }, 1.2),
      refl: pbr({ color: lin(0x8a0a0c), roughness: 0.25, metalness: 0.3 }, 0.8),
      liner: new T.MeshLambertMaterial({ color: lin(0x161617) }),
      inter: new T.MeshLambertMaterial({ vertexColors: true, side: D }),
      house: pbr({ vertexColors: true, roughness: 0.18, metalness: 0.9, side: D }, 1.1),
      lamp: new T.MeshBasicMaterial({ vertexColors: true }),
      lampN: new T.MeshBasicMaterial({ vertexColors: true }),
      brake: new T.MeshBasicMaterial({ color: 0x6a0a0a }),
      plate: pbr({ color: lin(0xd9dde2), roughness: 0.55, metalness: 0.05 }, 0.6),
      screen: pbr({ color: lin(0x020306), roughness: 0.05, metalness: 0, emissive: lin(0x0b1424) }, 1.0),
      tyre: pbr({ vertexColors: true, roughness: 0.88, metalness: 0 }, 0.5),
      rim: pbr({ vertexColors: true, roughness: 0.32, metalness: 0.8, side: D }, 1.1),
      disc: pbr({ vertexColors: true, roughness: 0.45, metalness: 0.75 }, 0.8),
    };
    Object.assign(M, extra || {});
    const fac = lin(s.color).getHex();
    for (const k in M) if (k !== 'paint' && M[k].color && M[k].color.getHex() === fac) M[k].color.r += 2 / 255;
    for (const k in M) M[k].name = name + '.' + k;
    return M;
  }

  // ---- assembly: meshes from cached geometry, wheels on the physics axles, lights, cockpit ----
  // G = { body: {key: geometry}, wheel: [front, rear] { tyre, rim, brake, w } }; o = { XN, XT, zo (tyre outer face from the centre line,
  // null = on the track), dim (materials dimmed at night), cockpit: { mount, eyeY, tilt, needles(body) -> [{ mesh, a0, span, of(car) }] }, shadow: [keys] }
  function assemble(s, driver, G, M, o) {
    const g = new T.Group(), body = new T.Group(); g.add(body); body.position.set(s.a, 0, 0);
    const hiddenInside = [], wheelKeys = o.driverHide || ['interWheel'];
    for (const k in G.body) {
      if (driver && wheelKeys.includes(k)) continue;
      const m = new T.Mesh(G.body[k], M[k === 'interWheel' ? 'inter' : k]);
      m.castShadow = (o.shadow || ['paint', 'trim', 'gloss']).includes(k); body.add(m);
      if (k === 'glass') hiddenInside.push(m);
    }
    const wheels = [], steer = [];
    for (let r = 0; r < 2; r++) for (const sd of [-1, 1]) {
      const W = G.wheel[r], piv = new T.Group(), spin = new T.Group(), zo = o.zo != null ? o.zo - W.w / 2 - s.track / 2 : 0;
      piv.position.set(r ? -s.b : s.a, s.R, sd * s.track / 2); piv.add(spin); g.add(piv); wheels.push(spin); if (!r) steer.push(piv);
      const ty = new T.Mesh(W.tyre, M.tyre), rm = new T.Mesh(W.rim, M.rim), br = new T.Mesh(W.brake, M.disc); ty.castShadow = true;
      for (const m of [ty, rm]) { m.position.z = sd * zo; if (sd < 0) m.rotation.y = PI; spin.add(m); }
      br.position.z = sd * zo; br.scale.z = sd; piv.add(br);
    }
    const dim = o.dim || ['paint', 'glass', 'chrome', 'gloss', 'trim', 'rim', 'hlens', 'tlens', 'house'];
    let beam = null; const setLights = (on, beams) => { if (beams && !beam && B.headBeam) beam = B.headBeam(g, s.a + o.XN); if (beam) beam.visible = !!beams; M.lampN.color.setScalar(on ? 1 : 0.07); for (const k of dim) if (M[k]) M[k].envMapIntensity = M[k].userData.e * (on ? 0.35 : 1); };
    setLights(false);
    let cockpit = null;
    if (driver) {
      const ck = o.cockpit; cockpit = B.makeCockpit(g, { mount: ck.mount.clone().add(body.position), eyeY: ck.eyeY, tilt: ck.tilt, hiddenInside, gauges: false });
      // the car's own dials: needles in the cluster follow speed and revs (cockpit.update runs every frame while driving)
      if (ck.needles) {
        const nd = ck.needles(body), up = cockpit.update;
        cockpit.update = function (car, angle) { up.call(this, car, angle); for (const q of nd) q.mesh.rotation.x = q.a0 + q.span * clamp(q.of(car), 0, 1); };
      }
    }
    return { group: g, wheels, steer, brake: M.brake, setLights, noseX: s.a + o.XN, tailX: s.a + o.XT, cockpit };
  }

  B.loftKit = { mono, smin, sstep, clamp, lerp, lin, sd2, sdLine, sdRBox, Bld, M4, nrm3, split, sweep, vPatch, mirror, mark, lathe, tyreGeo, rimGeo, brakeGeo, body, NR, RB, pbr, iblFix, paintFix, texture, materials, assemble };

  // ================================================================ Mazda3 shape ================================================================
  {
  const K = B.loftKit, { mono, sd2, sdLine, Bld, M4, nrm3, sweep, vPatch, mirror, mark, lathe } = K;
  // ---- measured shape (x forward from the front axle, y up from the ground, z right) ----
  const XN = 0.935, XT = -3.525, XL = 0.905, XLR = -3.462, YN = 0.68, YT = 0.6;
  // centreline faces: the nose leans forward (its tip is the grille top under the bonnet lip); the tail's tip is the bumper top
  const xf = mono([[0.16, 0.70], [0.20, 0.78], [0.25, 0.835], [0.30, 0.862], [0.36, 0.882], [0.42, 0.896], [0.48, 0.907], [0.55, 0.918], [0.62, 0.928], [YN, XN],
    [0.715, 0.931], [0.745, 0.921], [0.765, XL], [0.78, 0.90], [0.82, 0.88], [0.86, 0.84], [0.9, 0.7], [1.0, 0.2]]);
  const xr = mono([[0.20, -3.33], [0.25, -3.40], [0.30, -3.445], [0.38, -3.49], [0.46, -3.513], [0.54, -3.523], [YT, XT], [0.66, -3.522], [0.72, -3.512], [0.80, -3.495],
    [0.87, -3.481], [0.93, -3.472], [0.965, -3.466], [0.99, XLR], [1.03, -3.47], [1.1, -3.50]]);
  const fT = mono([[XN, YN], [0.931, 0.715], [0.921, 0.745], [XL, 0.765], [0.87, 0.781], [0.80, 0.795], [0.70, 0.812], [0.60, 0.828], [0.40, 0.857], [0.20, 0.882], [0.0, 0.903],
    [-0.2, 0.922], [-0.4, 0.940], [-0.52, 0.952], [-0.58, 0.962], [-0.62, 0.978], [-0.70, 1.022], [-0.80, 1.075], [-0.90, 1.127], [-1.0, 1.178], [-1.1, 1.228], [-1.2, 1.277],
    [-1.3, 1.324], [-1.38, 1.36], [-1.46, 1.39], [-1.56, 1.412], [-1.70, 1.430], [-1.85, 1.439], [-2.0, 1.44], [-2.2, 1.434], [-2.4, 1.42], [-2.6, 1.397], [-2.75, 1.373],
    [-2.88, 1.345], [-2.98, 1.318], [-3.05, 1.29], [-3.12, 1.248], [-3.20, 1.193], [-3.28, 1.138], [-3.35, 1.09], [-3.40, 1.058], [-3.425, 1.042], [-3.445, 1.022], [XLR, 0.99], [-3.466, 0.965], [-3.472, 0.93],
    [-3.482, 0.87], [-3.495, 0.80], [-3.512, 0.72], [-3.522, 0.66], [XT, YT]]);
  const fB = mono([[XN, YN], [0.928, 0.62], [0.918, 0.55], [0.907, 0.48], [0.896, 0.42], [0.882, 0.36], [0.862, 0.30], [0.835, 0.25], [0.78, 0.20], [0.70, 0.17], [0.55, 0.16],
    [0.0, 0.158], [-2.5, 0.158], [-2.85, 0.17], [-3.1, 0.19], [-3.33, 0.20], [-3.40, 0.25], [-3.445, 0.30], [-3.49, 0.38], [-3.513, 0.46], [-3.523, 0.54], [XT, YT]]);
  // side / top junction: wing top over the lamps, a soft shoulder down the doors, the tail-lamp tops, the tailgate lip
  const fyJ = mono([[XL, 0.765], [0.86, 0.757], [0.80, 0.752], [0.70, 0.752], [0.60, 0.758], [0.45, 0.772], [0.30, 0.79], [0.15, 0.805], [0.0, 0.818], [-0.3, 0.838], [-0.6, 0.86],
    [-1.0, 0.885], [-1.5, 0.905], [-2.0, 0.925], [-2.5, 0.945], [-2.8, 0.958], [-3.05, 0.966], [-3.2, 0.972], [-3.3, 0.978], [-3.38, 0.983], [-3.43, 0.987], [XLR, 0.99]]);
  const fzJ = mono([[0.85, 0.80], [0.70, 0.845], [0.50, 0.872], [0.30, 0.884], [0.10, 0.889], [-0.2, 0.89], [-0.6, 0.888], [-1.2, 0.884], [-1.8, 0.884], [-2.3, 0.889],
    [-2.7, 0.893], [-3.0, 0.89], [-3.2, 0.87], [-3.35, 0.83], [-3.45, 0.77]]);
  // fender tops / glass base (belt), roof rail
  const fzG = mono([[0.85, 0.70], [0.6, 0.755], [0.3, 0.78], [0.0, 0.785], [-0.4, 0.778], [-0.7, 0.772], [-1.0, 0.768], [-1.6, 0.76], [-2.2, 0.752], [-2.6, 0.748], [-2.9, 0.745],
    [-3.1, 0.73], [-3.3, 0.70], [-3.45, 0.66]]);
  const fyG = mono([[0.85, 0.79], [0.6, 0.82], [0.3, 0.852], [0.0, 0.873], [-0.3, 0.895], [-0.6, 0.925], [-0.8, 0.955], [-1.0, 0.965], [-1.5, 0.978], [-2.0, 0.992], [-2.4, 1.01],
    [-2.7, 1.035], [-2.95, 1.04], [-3.15, 1.03], [-3.35, 1.03], [-3.45, 1.035]]);
  const fzR = mono([[0.85, 0.50], [0.6, 0.56], [0.3, 0.60], [0.0, 0.62], [-0.4, 0.635], [-0.62, 0.64], [-0.9, 0.632], [-1.2, 0.62], [-1.5, 0.605], [-2.0, 0.59], [-2.4, 0.57],
    [-2.7, 0.54], [-2.95, 0.50], [-3.2, 0.48], [-3.45, 0.47]]);
  const fdR = mono([[0.85, 0.03], [0.3, 0.03], [-0.4, 0.028], [-0.62, 0.03], [-0.9, 0.035], [-1.3, 0.05], [-1.6, 0.065], [-2.0, 0.075], [-2.6, 0.075], [-3.0, 0.06], [-3.2, 0.045],
    [-3.45, 0.03]]);
  const fP = mono([[0.85, 2.0], [0.0, 2.1], [-0.6, 2.3], [-1.0, 2.8], [-1.6, 3.0], [-2.6, 3.0], [-3.1, 2.6], [-3.45, 2.2]]);
  const fyL = mono([[0.6, 0.55], [-3.4, 0.55]]), fcL = () => 0;
  // body widths at mid height (hips over the rear wheels) and at the sill
  const fzM = mono([[0.85, 0.80], [0.6, 0.86], [0.35, 0.888], [0.0, 0.896], [-0.35, 0.892], [-0.8, 0.884], [-1.6, 0.882], [-2.2, 0.888], [-2.55, 0.896], [-2.8, 0.8975],
    [-3.1, 0.893], [-3.35, 0.875], [-3.6, 0.84]]);
  const fzS = mono([[0.85, 0.80], [0.4, 0.85], [0.0, 0.86], [-0.5, 0.858], [-1.5, 0.856], [-2.4, 0.858], [-2.9, 0.86], [-3.3, 0.85], [-3.6, 0.82]]);
  const sstep = K.sstep, lerp = K.lerp;
  const QF = (y, o) => { const t = sstep(0.55, 0.76, y); o[0] = lerp(0.36, 0.52, t); o[1] = lerp(2.4, 0.6, t); o[2] = lerp(0.62, 0.55, t); return o; };
  const QR = (y, o) => { const t = sstep(0.70, 0.97, y); o[0] = lerp(0.30, 0.20, t); o[1] = lerp(2.0, 1.0, t); o[2] = 0.6; return o; };
  const D = { XN, XT, XL, XLR, xf, xr, fT, fB, fyJ, fzJ, fzG, fyG, fzR, fdR, fP, fyL, fcL, fzM, fzS, QF, QR,
    blendF: [0.40, 0.62], blendR: [-3.36, -3.22], sy: [0.10, 0.22, 0.30, 0.55],
    // the lower door is hollow (the S-shaped reflection), the upper door full; the sill tucks in under a black garnish
    side: (c) => [[0.10, c.zS - 0.12], [0.21, c.zS], [0.30, c.zS + 0.016], [0.42, c.zM - 0.012], [0.58, c.zM - 0.002], [0.72, c.zM]],
    rj: (x) => x > 0.45 ? 0.012 : x < -3.2 ? 0.012 : x > -0.5 ? 0.02 : 0.045, rb: () => 0.03, botK: 0.02, botW: 0.85, KF: 0.06, KR: 0.10,
    h: (x) => x > 0.86 ? 0.003 : x > 0.70 ? 0.006 : x > 0.35 ? 0.012 : x > -3.05 ? 0.026 : x > -3.38 ? 0.012 : 0.004, tipF: 0.0002, tipR: 0.0002, ao: [0.1, 0.5] };
  const E = K.body(D), { sideZ, topY, faceX, rearX, gradF, gradR } = E;

  // ---- outlines (side view x, y; front / rear view z, y; right side) ----
  const arch = (cx, r, x0, x1) => { const o = []; for (let k = 0; k <= 32; k++) { const a = PI * (0.06 + 0.88 * k / 32), sq = 1 - 0.05 * Math.sin(a) ** 4; o.push([cx + Math.cos(a) * r * 1.02, 0.325 + Math.sin(a) * r * sq]); } o.unshift([x1, 0.27]); o.push([x0, 0.27]); o.push([x0, -0.3]); o.push([x1, -0.3]); return o; };
  const OL = {
    archF: arch(0, 0.372, -0.385, 0.385), archR: arch(-2.725, 0.372, -3.11, -2.34),
    // window opening (outer edge of the bright surround): A-pillar, roof, the rear door's kick up into the C-pillar, belt
    dlo: [[-0.765, 0.985], [-0.84, 1.04], [-0.93, 1.10], [-1.02, 1.16], [-1.12, 1.218], [-1.22, 1.265], [-1.32, 1.30], [-1.42, 1.325], [-1.52, 1.34], [-1.65, 1.351], [-1.8, 1.357],
      [-1.95, 1.357], [-2.1, 1.35], [-2.22, 1.336], [-2.32, 1.313], [-2.41, 1.28], [-2.49, 1.237], [-2.56, 1.188], [-2.62, 1.14], [-2.665, 1.10], [-2.69, 1.075],
      [-2.675, 1.063], [-2.55, 1.04], [-2.4, 1.026], [-2.2, 1.014], [-2.0, 1.004], [-1.8, 0.997], [-1.6, 0.992], [-1.4, 0.988], [-1.2, 0.985], [-1.0, 0.983], [-0.85, 0.982], [-0.79, 0.982]],
    head: [[0.455, 0.716], [0.55, 0.728], [0.65, 0.739], [0.75, 0.748], [0.82, 0.752], [0.87, 0.748], [0.89, 0.735], [0.885, 0.716], [0.86, 0.705], [0.78, 0.70], [0.68, 0.692],
      [0.58, 0.68], [0.50, 0.667], [0.455, 0.662], [0.44, 0.69]],
    grille: [[0.45, 0.708], [0.25, 0.716], [0, 0.718], [-0.25, 0.716], [-0.45, 0.708], [-0.468, 0.66], [-0.47, 0.585], [-0.458, 0.535], [-0.39, 0.5], [-0.2, 0.472], [0, 0.465],
      [0.2, 0.472], [0.39, 0.5], [0.458, 0.535], [0.47, 0.585], [0.468, 0.66]],
    lower: [[0.56, 0.355], [0.3, 0.36], [0, 0.362], [-0.3, 0.36], [-0.56, 0.355], [-0.6, 0.33], [-0.56, 0.275], [-0.3, 0.27], [0, 0.268], [0.3, 0.27], [0.56, 0.275], [0.6, 0.33]],
    tail: [[0.30, 0.962], [0.42, 0.975], [0.55, 0.986], [0.68, 0.99], [0.78, 0.986], [0.845, 0.975], [0.875, 0.952], [0.87, 0.925], [0.82, 0.904], [0.72, 0.896], [0.60, 0.898],
      [0.50, 0.912], [0.40, 0.93], [0.30, 0.948]],
    mirror: null,
  };
  // regions: material, priority, box [x0, x1, y0, y1, z0, z1] and conditions [field, sign]
  function regions() {
    const R = [], fld = (f, cut = true) => ({ f, cut }), reg = (m, p, box, ...c) => R.push({ m, p, box, c: c.map((q) => (q.f ? [q, 1] : q)), fine: m === 'hlens' || m === 'tlens' });
    for (const a of [OL.archF, OL.archR]) { const g = sd2(a); reg(null, 9, [-3.2, 0.45, -0.1, 0.8, 0.5, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.6 - z, false)); }
    // side windows: bright surround 8 mm, gloss black seal 6 mm, glass; gloss black B-pillar
    const dl = sd2(OL.dlo), dlo = fld((x, y) => dl(x, y)), dlo1 = fld((x, y) => dl(x, y) + 0.008), dlo2 = fld((x, y) => dl(x, y) + 0.014), zs = fld((x, y, z) => 0.52 - z, false), bx = [-2.75, -0.7, 0.96, 1.38, 0.5, 1.0];
    reg('chrome', 4, bx, dlo, zs); reg('gloss', 5, bx, dlo1, zs); reg('glass', 6, bx, dlo2, zs);
    const bF = fld(sdLine(-1.575, 0.98, -1.61, 1.37)), bR = fld(sdLine(-1.69, 1.37, -1.655, 0.98));
    reg('gloss', 7, bx, dlo1, zs, [bF, -1], [bR, -1]);
    // windscreen (frit border) and the cowl
    const xb = (z) => -0.615 + 0.10 * (z / 0.64) ** 2, xtp = (z) => -1.43 - 0.035 * (z / 0.6) ** 2, up = fld((x, y) => 0.95 - y, false);
    const wB = fld((x, y, z) => x - xb(z)), wT = fld((x, y, z) => xtp(z) - x), wS = fld((x, y, z) => z - fzR(x) + 0.03);
    const wB2 = fld((x, y, z) => x - xb(z) + 0.03), wT2 = fld((x, y, z) => xtp(z) - x + 0.06), wS2 = fld((x, y, z) => z - fzR(x) + 0.055), wbx = [-1.6, -0.5, 0.95, 1.45, 0, 0.8];
    reg('gloss', 4, wbx, wB, wT, wS, up); reg('glass', 5, wbx, wB2, wT2, wS2, up);
    reg('trim', 4, [-0.7, -0.5, 0.93, 1.05, 0, 0.75], fld((x, y, z) => x - (-0.565 + 0.09 * (z / 0.66) ** 2)), [wB, -1], fld((x, y, z) => z - 0.7, false));
    // tailgate glass in its gloss black frame (the spoiler covers the top)
    const rT = fld((x, y, z) => x - (-2.97 + 0.03 * (z / 0.55) ** 2)), rB = fld((x, y, z) => (-3.418 + 0.04 * (z / 0.5) ** 2) - x), rS = fld((x, y, z) => z - fzR(x) + 0.02), rbx = [-3.46, -2.9, 1.0, 1.4, 0, 0.75];
    const rB2 = fld((x, y, z) => (-3.40 + 0.04 * (z / 0.5) ** 2) - x), rS2 = fld((x, y, z) => z - fzR(x) + 0.07), rT2 = fld((x, y, z) => x - (-3.0 + 0.03 * (z / 0.55) ** 2));
    reg('gloss', 4, rbx, rT, rB, rS, fld((x, y) => 1.0 - y, false)); reg('glass', 5, rbx, rT2, rB2, rS2, fld((x, y) => 1.0 - y, false));
    // lamps, grille, intake (front view); tail lamps (rear view)
    const fv = (poly, xmin) => { const g = sd2(poly); return [fld((x, y, z) => g(z, y)), fld((x) => xmin - x, false)]; };
    reg('hlens', 6, [0.4, 1.0, 0.64, 0.78, 0.42, 0.92], ...fv(OL.head, 0.4));
    reg(null, 6, [0.7, 1.0, 0.45, 0.73, 0, 0.47], ...fv(OL.grille, 0.75));
    reg(null, 6, [0.6, 1.0, 0.25, 0.37, 0, 0.62], ...fv(OL.lower, 0.6));
    reg('trim', 5, [0.5, 1.0, 0.14, 0.26, 0, 0.8], fld((x, y, z) => y - 0.235 - 0.02 * (z / 0.8) ** 2), fld((x) => 0.5 - x, false));
    const tl = sd2(OL.tail); reg('tlens', 6, [-3.6, -3.25, 0.88, 1.0, 0.28, 0.9], fld((x, y, z) => tl(z, y)), fld((x) => x + 3.3, false));
    // black lower rear bumper wrapping to the arches, black sill garnish between the arches
    const lowR = (z) => 0.47 - 0.07 * K.sstep(0.45, 0.9, z);
    reg('trim', 5, [-3.6, -3.1, 0.15, 0.5, 0, 0.95], fld((x, y, z) => y - lowR(z)), fld((x) => x + 3.13, false));
    reg('trim', 5, [-2.4, -0.35, 0.15, 0.3, 0.6, 0.95], fld((x, y) => y - 0.262 - 0.012 * (x + 0.4) / -2.0), fld((x) => x + 2.36, false), fld((x) => -0.38 - x, false));
    return R;
  }

  // ================================================================ parts ================================================================
  const archArc = (poly) => poly.filter((q) => q[1] > 0.26 && q[1] < 0.9);
  function parts(bl, info) {
    const { paint, under } = bl;
    // ---- wheel wells: dark liner from just inside the arch lip to the inner wall, a painted return at the lip ----
    for (const poly of [OL.archF, OL.archR]) {
      const arc = archArc(poly), cx = (arc[0][0] + arc[arc.length - 1][0]) / 2, cy = 0.33, [o, io] = mark(under), [o2, io2] = mark(paint);
      const path = arc.map((q) => [q[0], q[1], sideZ(q[0], q[1])]);
      for (const [b, z0, z1] of [[paint, 0, 0.02], [under, 0.018, 0.33]]) {
        const s0 = b.p.length / 3;
        for (const q of path) { const nx = cx - q[0], ny = cy - q[1], l = Math.hypot(nx, ny); if (b.c) b.col = [0.7, 0.7, 0.7]; b.v(q[0], q[1], q[2] - z0, nx / l, ny / l, 0); b.v(q[0], q[1], Math.min(q[2] - z1, 0.6), nx / l, ny / l, 0); }
        for (let i = 0; i < path.length - 1; i++) { const A = s0 + i * 2; b.tri(A, A + 2, A + 3); b.tri(A, A + 3, A + 1); }
      }
      const s0 = under.p.length / 3; under.v(cx, 0.33, 0.6, 0, 0, 1); for (const q of arc) under.v(q[0], q[1], 0.6, 0, 0, 1); for (let i = 1; i < arc.length; i++) under.tri(s0, s0 + i, s0 + i + 1);
      mirror(under, o, io); mirror(paint, o2, io2);
    }
    exterior(bl); cabin(bl);
  }
  const dens = (pts, n) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n; o.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]); } o.push(pts[pts.length - 1]); return o; };
  const TB = [5, 0.16, 0.1];
  function exterior(bl) {
    const { paint, trim, gloss, chrome, house, lamp, lampN, brake, under, plate, mesh, wing, refl } = bl;
    // ---- grille: dot-pattern mesh set back in a gloss black throat; lower intake mesh ----
    { const loop = [], g = OL.grille; for (let k = 0; k < g.length; k++) { const A = g[k], C = g[(k + 1) % g.length]; for (let t = 0; t < 1; t += 0.2) { const z = lerp(A[0], C[0], t), y = lerp(A[1], C[1], t); loop.push([faceX(z, y) + 0.002, y, z]); } }
      sweep(gloss, loop, [[0.002, 0.001], [-0.04, 0.001], [-0.04, -0.001], [0.002, -0.001]], () => [1, 0, 0], true);
      vPatch(mesh, OL.grille, (z, y) => faceX(z, y) - 0.032, 1, 0.02, 0.02, 34);
      const lo = [], l = OL.lower; for (let k = 0; k < l.length; k++) { const A = l[k], C = l[(k + 1) % l.length]; for (let t = 0; t < 1; t += 0.25) { const z = lerp(A[0], C[0], t), y = lerp(A[1], C[1], t); lo.push([faceX(z, y) + 0.002, y, z]); } }
      sweep(gloss, lo, [[0.002, 0.001], [-0.045, 0.001], [-0.045, -0.001], [0.002, -0.001]], () => [1, 0, 0], true);
      vPatch(mesh, OL.lower, (z, y) => faceX(z, y) - 0.04, 1, 0.02, 0.02, 34); }
    // ---- signature wing: a dark metal blade under each head lamp that runs into the grille and along its lower edge ----
    { const [o, io] = mark(wing), pts = dens([[0.875, 0.703], [0.78, 0.694], [0.66, 0.684], [0.55, 0.668], [0.47, 0.655], [0.462, 0.62], [0.466, 0.575], [0.452, 0.532], [0.40, 0.508], [0.3, 0.49], [0.18, 0.474], [0.0, 0.466]], 3);
      const path = pts.map((q) => { const x = faceX(q[0], q[1]); return [x + 0.004, q[1], Math.min(q[0], sideZ(x, q[1]) - 0.004)]; });
      sweep(wing, path, [[0.005, 0.009], [0.006, 0], [0.005, -0.009], [-0.004, -0.01], [-0.004, 0.01]], () => [1, 0, 0], false);
      mirror(wing, o, io); }
    // ---- head lamps: gunmetal housing behind the clear lens, projector with a chrome bezel, the LED guide along the top, amber marker ----
    { const [oh, ih] = mark(house), [ol, il] = mark(lamp), [on, inn] = mark(lampN), [oc, ic] = mark(chrome);
      const pz = 0.575, py = 0.701, px = faceX(pz, py) - 0.03;
      house.col = [0.02, 0.022, 0.03]; house.add(new T.SphereGeometry(0.024, 18, 10, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2), M4(px, py, pz));
      chrome.add(new T.TorusGeometry(0.031, 0.004, 6, 28).rotateY(PI / 2), M4(px + 0.004, py, pz)); house.col = [0.5, 0.52, 0.56]; house.add(new T.CylinderGeometry(0.036, 0.04, 0.022, 28, 1, true).rotateZ(PI / 2), M4(px - 0.008, py, pz));
      lampN.col = [1, 0.97, 0.9]; lampN.add(new T.CircleGeometry(0.018, 20).rotateY(PI / 2), M4(px + 0.026, py, pz));
      // second, smaller projector (high beam) outboard
      const qz = 0.70, qy = 0.716, qx = faceX(qz, qy) - 0.026; house.col = [0.02, 0.022, 0.03]; house.add(new T.SphereGeometry(0.017, 16, 8, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2), M4(qx, qy, qz)); chrome.add(new T.TorusGeometry(0.022, 0.003, 6, 24).rotateY(PI / 2), M4(qx + 0.003, qy, qz));
      const led = (pts, dz, r) => { const c = new T.CatmullRomCurve3(pts.map((q) => { const x = faceX(q[0], q[1]) - 0.009 - dz; return new T.Vector3(x, q[1], Math.min(q[0], sideZ(x, q[1]) - 0.01)); })); lamp.col = [0.94, 0.97, 1]; lamp.add(new T.TubeGeometry(c, 48, r, 6, false), new T.Matrix4()); };
      led([[0.47, 0.709], [0.56, 0.722], [0.66, 0.732], [0.76, 0.740], [0.83, 0.743], [0.873, 0.737]], 0, 0.0032);
      led([[0.62, 0.725], [0.62, 0.69], [0.64, 0.684], [0.76, 0.692], [0.85, 0.70]], 0.004, 0.0022);
      lampN.col = [4.5, 2.1, 0.25]; { const mz = 0.875, my = 0.722, mx = faceX(mz, my) - 0.012; lampN.add(new T.BoxGeometry(0.045, 0.012, 0.004), M4(mx, my, Math.min(mz, sideZ(mx, my) - 0.012), 0, -0.9, 0)); }
      mirror(house, oh, ih); mirror(lamp, ol, il); mirror(lampN, on, inn); mirror(chrome, oc, ic); }
    // ---- tail lamps: two LED rings (tail and brake) in each unit, a light bar running into the tailgate, reverse lamp in the bumper ----
    { const [on, inn] = mark(lampN), [ob, ib] = mark(brake), [oh, ih] = mark(house);
      for (const [cz, cy, r] of [[0.742, 0.944, 0.031], [0.612, 0.945, 0.031]]) {
        const ring = (rr, b, dx, tr) => { const pts = []; for (let k = 0; k <= 40; k++) { const a = k / 40 * 2 * PI, z = cz + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; pts.push(new T.Vector3(rearX(z, y) + dx, y, z)); } b.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 48, tr, 6, true), new T.Matrix4()); };
        ring(r, brake, 0.01, 0.0042); lampN.col = TB; ring(r * 0.55, lampN, 0.014, 0.003);
        // the lit band between the rings (tail lamp), turned to the face
        { const n = nrm3(gradR(cy, cz, [0, 0, 0])), ry = Math.atan2(n[2], -n[0]); lampN.col = [2.2, 0.07, 0.05]; lampN.add(new T.RingGeometry(r * 0.62, r * 0.92, 32).rotateY(-PI / 2), M4(rearX(cz, cy) + 0.013, cy, cz, 0, ry, 0)); }
        house.col = [0.06, 0.02, 0.02]; house.add(new T.CircleGeometry(r * 1.15, 28).rotateY(-PI / 2), M4(rearX(cz, cy) + 0.016, cy, cz));
      }
      lampN.col = TB; { const path = []; for (let i = 0; i <= 12; i++) { const z = lerp(0.335, 0.565, i / 12), y = lerp(0.958, 0.944, i / 12); path.push([rearX(z, y) + 0.008, y, z]); } sweep(lampN, path, [[0.002, 0.003], [0.002, -0.003], [-0.003, -0.003], [-0.003, 0.003]], () => [-1, 0, 0], false); }
      mirror(lampN, on, inn); mirror(brake, ob, ib); mirror(house, oh, ih); }
    // ---- rear: twin round exhaust tips, red reflectors in the black bumper, blank plate, third brake lamp under the spoiler ----
    { const [oc, ic] = mark(chrome), [ou, iu] = mark(under), [orf, irf] = mark(refl);
      const ez = 0.5, ey = 0.245, ex = rearX(ez, ey);
      chrome.add(new T.CylinderGeometry(0.043, 0.04, 0.09, 28, 1, true).rotateZ(PI / 2), M4(ex - 0.015, ey, ez)); under.add(new T.CircleGeometry(0.039, 24).rotateY(-PI / 2), M4(ex + 0.01, ey, ez));
      chrome.add(new T.TorusGeometry(0.0415, 0.004, 6, 28).rotateY(PI / 2), M4(ex - 0.06, ey, ez));
      vPatch(refl, [[0.66, 0.335], [0.82, 0.318], [0.82, 0.302], [0.66, 0.318]], (z, y) => rearX(z, y) - 0.002, -1, 0.02, 0.0, 1);
      mirror(chrome, oc, ic); mirror(under, ou, iu); mirror(refl, orf, irf);
      // US plate 12 x 6 in, blank, on the black lower bumper
      const P = (z, y) => [rearX(z, y) - 0.005, y, z], s1 = plate.p.length / 3;
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 6; i++) { const z = lerp(-0.1525, 0.1525, i / 6), y = lerp(0.29, 0.442, j / 4), q = P(z, y), n = nrm3(gradR(y, z, [0, 0, 0])); plate.v(q[0], q[1], q[2], n[0], n[1], n[2]); }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = s1 + j * 7 + i; plate.tri(a, a + 1, a + 8); plate.tri(a, a + 8, a + 7); }
      for (const z of [-0.09, 0.09]) { lampN.col = [1, 0.95, 0.85]; lampN.add(new T.BoxGeometry(0.004, 0.006, 0.03), M4(rearX(z, 0.455) - 0.002, 0.455, z)); } }
    // ---- roof spoiler over the tailgate glass (body colour, black underside, the third brake lamp in its trailing edge) ----
    { const path = []; for (let k = 0; k <= 24; k++) { const z = lerp(-0.6, 0.6, k / 24), x = -2.95 - 0.035 * (z / 0.6) ** 2; path.push([x, topY(x, Math.abs(z)) + 0.004, z]); }
      sweep(paint, path, [[0.006, -0.05], [0.012, 0.02], [0.008, 0.09], [-0.002, 0.125], [-0.008, 0.10]], () => [0, 1, 0], false, [1, 1, 1]);
      sweep(gloss, path, [[-0.008, 0.10], [-0.014, 0.05], [-0.008, -0.04]], () => [0, 1, 0], false);
      const bp = path.filter((q) => Math.abs(q[2]) < 0.26).map((q) => [q[0] - 0.115, q[1] - 0.004, q[2]]); sweep(brake, bp, [[0.003, 0.004], [-0.003, 0.004], [-0.003, -0.004], [0.003, -0.004]], () => [0, 1, 0], false); }
    // ---- door mirrors: gloss black caps (Turbo), black base on the door, indicator strip ----
    { const [og, ig] = mark(gloss), [ot, it] = mark(trim), [oc, ic] = mark(chrome), [oh, ih] = mark(house), cx = -0.90, cy = 1.05, cz = 0.905, m = M4(cx, cy, cz, 0, 0.05, 0.04, 0.095, 0.06, 0.1);
      gloss.add(new T.SphereGeometry(1, 28, 10, 0, 2 * PI, 0, 0.58 * PI), m); trim.add(new T.SphereGeometry(1, 28, 8, 0, 2 * PI, 0.58 * PI, 0.42 * PI), m);
      chrome.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.07, cy + 0.003, cz + 0.004, 0, 0.05, 0.04, 1, 0.044, 0.078));
      trim.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.068, cy + 0.003, cz + 0.004, 0, 0.05, 0.04, 1, 0.05, 0.088));
      const ip2 = []; for (let k = 0; k <= 14; k++) { const a = -0.1 + k / 14 * 1.6; ip2.push([cx + 0.095 * Math.cos(a) * 0.98, cy - 0.01 - 0.006 * Math.sin(a), cz + 0.1 * Math.sin(a) * 0.98]); }
      sweep(house, ip2, [[0.0025, 0.0025], [0.0025, -0.0025], [-0.0025, -0.0025], [-0.0025, 0.0025]], () => [0, 1, 0], false, [0.85, 0.62, 0.35]);
      trim.add(new T.BoxGeometry(0.12, 0.045, 0.1), M4(-0.85, 1.01, 0.80, 0, 0, 0.12));
      mirror(gloss, og, ig); mirror(trim, ot, it); mirror(chrome, oc, ic); mirror(house, oh, ih); }
    // ---- door handles: body-colour pull over a dark recess ----
    { const [op, ip] = mark(paint), [ou, iu] = mark(under);
      for (const [x0, x1] of [[-1.47, -1.29], [-2.43, -2.26]]) {
        const yh = 0.905, g = []; for (let k = 0; k <= 12; k++) { const x = lerp(x0, x1, k / 12), w = Math.sin(PI * (0.04 + 0.92 * k / 12)); g.push([x, yh, sideZ(x, yh) + 0.004 + 0.009 * w]); }
        sweep(paint, g, [[0.011, 0.004], [0.006, 0.011], [-0.004, 0.012], [-0.008, 0], [-0.004, -0.012], [0.006, -0.011]], () => [0, 0, 1], false, [1, 1, 1]);
        const cx = (x0 + x1) / 2, s0 = under.p.length / 3; under.v(cx, yh - 0.002, sideZ(cx, yh - 0.002) + 0.0012, 0, 0, 1);
        for (let k = 0; k <= 24; k++) { const a = k / 24 * 2 * PI, x = cx + Math.cos(a) * 0.095, y = yh - 0.002 + Math.sin(a) * 0.022; under.v(x, y, sideZ(x, y) + 0.0012, 0, 0, 1); if (k) under.tri(s0, s0 + k, s0 + k + 1); }
      }
      mirror(paint, op, ip); mirror(under, ou, iu); }
    // ---- shut lines: dark grooves riding just above the skin (doors, bonnet, tailgate, bumpers, fuel door) ----
    { const [ou, iu] = mark(under), W2 = 0.0017;
      const line = (pts, P, nrmOf) => sweep(under, pts.map(P), [[0.0015, W2], [0.0015, -W2], [0, -W2], [0, W2]], nrmOf, false);
      const sideP = (q) => [q[0], q[1], sideZ(q[0], q[1])], sideN = () => [0, 0, 1];
      line(dens([[-0.76, 0.975], [-0.735, 0.90], [-0.72, 0.80], [-0.715, 0.66], [-0.72, 0.50], [-0.73, 0.36], [-0.735, 0.28]], 3), sideP, sideN);
      line(dens([[-1.66, 0.985], [-1.655, 0.86], [-1.65, 0.70], [-1.645, 0.50], [-1.645, 0.28]], 3), sideP, sideN);
      line(dens([[-2.69, 1.06], [-2.685, 0.95], [-2.665, 0.86], [-2.62, 0.78], [-2.55, 0.72], [-2.46, 0.69], [-2.38, 0.66]], 3), sideP, sideN);
      line(dens([[-0.735, 0.282], [-1.2, 0.279], [-1.645, 0.277], [-2.0, 0.276], [-2.33, 0.28]], 5), sideP, sideN);
      line(dens([[0.42, 0.74], [0.415, 0.66], [0.405, 0.58], [0.40, 0.52]], 3), sideP, sideN);
      line(dens([[-3.13, 0.52], [-3.25, 0.555], [-3.36, 0.585]], 4), sideP, sideN);
      const topP = (q) => [q[0], topY(q[0], q[1]), q[1]], upN = () => [0, 1, 0];
      line(dens([[-0.57, 0.705], [-0.3, 0.725], [0.0, 0.745], [0.3, 0.763], [0.5, 0.775], [0.66, 0.79]], 6), topP, upN);
      const rearP = (q) => [rearX(q[0], q[1]) - 0.0005, q[1], q[0]], backN = () => [-1, 0, 0];
      line(dens([[0.665, 0.895], [0.66, 0.80], [0.645, 0.70], [0.6, 0.64], [0.45, 0.625], [0.2, 0.62], [0, 0.62]], 4), rearP, backN);
      mirror(under, ou, iu);
      // fuel door, right rear wing only
      line(dens([[-2.86, 0.86], [-2.86, 0.95], [-2.88, 0.965], [-3.02, 0.965], [-3.04, 0.95], [-3.04, 0.86], [-3.02, 0.845], [-2.88, 0.845], [-2.86, 0.86]], 2), sideP, sideN);
    }
    // ---- wipers (windscreen and tailgate), shark-fin antenna ----
    { for (const [z0, z1, dy] of [[-0.62, 0.02, 0.012], [-0.04, 0.5, 0.02]]) { const path = []; for (let k = 0; k <= 16; k++) { const z = lerp(z0, z1, k / 16), x = -0.615 + 0.10 * (z / 0.64) ** 2 - 0.04 - dy * 0.5; path.push([x, topY(x, Math.abs(z)) + 0.012 + dy * 0.3, z]); } sweep(trim, path, [[0.009, 0.004], [0.009, -0.004], [-0.004, -0.007], [-0.004, 0.007]], () => [0, 1, 0], false); }
      { const path = []; for (let k = 0; k <= 12; k++) { const t = k / 12, z = lerp(0.02, -0.36, t), x = lerp(-3.385, -3.30, t); path.push([x, topY(x, Math.abs(z)) + 0.012, z]); } sweep(trim, path, [[0.008, 0.004], [0.008, -0.004], [-0.004, -0.006], [-0.004, 0.006]], () => [0, 1, 0], false); }
      trim.add(new T.CylinderGeometry(0.018, 0.022, 0.02, 16), M4(-3.39, topY(-3.39, 0) + 0.008, 0, 0, 0, 0.9));
      const fin = new T.Shape(); fin.moveTo(0, 0); fin.lineTo(0.17, 0); fin.bezierCurveTo(0.163, 0.026, 0.146, 0.05, 0.122, 0.056); fin.bezierCurveTo(0.075, 0.052, 0.03, 0.026, 0, 0);
      const fx = -2.62, fg = new T.ExtrudeGeometry(fin, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.008, bevelSegments: 3, curveSegments: 12 }); fg.translate(0, 0, -0.016);
      paint.col = [1, 1, 1]; paint.add(fg, M4(fx, topY(fx, 0) - 0.008, 0, 0, PI, Math.atan2(topY(fx - 0.17, 0) - topY(fx, 0), 0.17) * -1)); }
  }
  // ================================================================ cabin ================================================================
  // driver (left-hand drive) at z = -0.37; the cockpit view's eye sits 0.58 m behind the wheel centre at 1.17 m
  const WHEEL = [-1.24, 0.865, -0.37];
  function cabin(bl) {
    const { inter, interWheel, chrome, screen, lamp } = bl;
    const C = (k, r, g, b) => { inter.col = [k * (r || 1), k * (g || 1), k * (b || 1.04)]; };
    const box = (x, y, z, sx, sy, sz, rz, ry) => inter.add(new T.BoxGeometry(sx, sy, sz), M4(x, y, z, 0, ry || 0, rz || 0));
    const rbox = (x, y, z, sx, sy, sz, r, rz, ry) => { const sh = new T.Shape(), a = sx / 2 - r, b = sy / 2 - r; sh.moveTo(-a, -sy / 2); sh.lineTo(a, -sy / 2); sh.quadraticCurveTo(sx / 2, -sy / 2, sx / 2, -b); sh.lineTo(sx / 2, b); sh.quadraticCurveTo(sx / 2, sy / 2, a, sy / 2); sh.lineTo(-a, sy / 2); sh.quadraticCurveTo(-sx / 2, sy / 2, -sx / 2, b); sh.lineTo(-sx / 2, -b); sh.quadraticCurveTo(-sx / 2, -sy / 2, -a, -sy / 2);
      const g = new T.ExtrudeGeometry(sh, { depth: sz - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.9, bevelSegments: 3, curveSegments: 4 }); g.translate(0, 0, -(sz - 2 * r) / 2); inter.add(g, M4(x, y, z, 0, ry || 0, rz || 0)); };
    // floor and tunnel
    C(0.025); box(-2.0, 0.24, 0, 2.6, 0.03, 1.42); box(-1.5, 0.33, 0, 1.4, 0.16, 0.26);
    // dash: one profile (side view) extruded across the cabin: top pad under the windscreen, the soft band, lower dash and footwell
    { const sh = new T.Shape(); sh.moveTo(-0.66, 0.975); sh.quadraticCurveTo(-0.9, 0.975, -1.03, 0.955); sh.quadraticCurveTo(-1.10, 0.94, -1.11, 0.90); sh.lineTo(-1.11, 0.86);
      sh.quadraticCurveTo(-1.10, 0.78, -1.03, 0.72); sh.lineTo(-0.92, 0.52); sh.lineTo(-0.80, 0.42); sh.lineTo(-0.66, 0.42); sh.lineTo(-0.66, 0.975);
      C(0.032); const g = new T.ExtrudeGeometry(sh, { depth: 1.42, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -0.71); inter.add(g, new T.Matrix4());
      // the trim band across the dash (stitched leatherette in the real car), and a thin gunmetal strip under it
      C(0.05, 1, 0.98, 0.96); box(-1.113, 0.895, 0.2, 0.008, 0.05, 0.98); C(0.16); box(-1.116, 0.866, 0.2, 0.004, 0.006, 0.98); }
    // driver's binnacle: a backing panel standing on the dash and a hood over the three dials
    { C(0.012); box(-1.09, 0.962, -0.37, 0.03, 0.13, 0.37, -0.12);
      const sh = new T.Shape(); sh.moveTo(-1.0, 0.95); sh.quadraticCurveTo(-1.06, 1.05, -1.155, 1.02); sh.lineTo(-1.14, 0.99); sh.quadraticCurveTo(-1.07, 1.01, -1.04, 0.94); sh.lineTo(-1.0, 0.95);
      C(0.03); const g = new T.ExtrudeGeometry(sh, { depth: 0.38, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 8 }); g.translate(0, 0, -0.19); inter.add(g, M4(0, 0, -0.37)); }
    // dials: analogue speedometer in the middle, a screen either side, white ticks (lit), chrome bezels
    { const tilt = -0.12, dx = -1.108;
      for (const [dz, r, an] of [[0, 0.05, true], [-0.108, 0.04, false], [0.108, 0.04, false]]) {
        const z = -0.37 + dz, y = 0.962, m = M4(dx, y, z, 0, 0, tilt); chrome.add(new T.TorusGeometry(r + 0.003, 0.0022, 6, 36).rotateY(PI / 2), m);
        if (an) { C(0.008); inter.add(new T.CircleGeometry(r, 36).rotateY(-PI / 2), M4(dx - 0.002, y, z, 0, 0, tilt));
          lamp.col = [0.75, 0.8, 0.85]; for (let k = 0; k <= 16; k++) { const a = -2.3 + k * 4.6 / 16, rr = r * 0.86; lamp.add(new T.BoxGeometry(0.001, k % 2 ? 0.003 : 0.006, 0.0015), new T.Matrix4().copy(m).multiply(M4(-0.003, Math.cos(a) * rr, Math.sin(a) * rr, -a, 0, 0))); }
          C(0.1); inter.add(new T.CylinderGeometry(0.006, 0.006, 0.004, 12).rotateZ(PI / 2), new T.Matrix4().copy(m).multiply(M4(-0.006, 0, 0)));
        } else { screen.add(new T.CircleGeometry(r, 32).rotateY(-PI / 2), M4(dx - 0.002, y, z, 0, 0, tilt)); lamp.col = [0.05, 0.09, 0.14]; lamp.add(new T.RingGeometry(r * 0.55, r * 0.62, 28, 1, 0.6, 5).rotateY(-PI / 2), M4(dx - 0.003, y, z, 0, 0, tilt)); }
      } }
    // centre display (8.8 in, set into the top of the dash), its hood; centre and side air vents
    { const sm = M4(-0.95, 1.035, 0.0, 0, 0, -0.18); C(0.025); inter.add(new T.BoxGeometry(0.03, 0.1, 0.25), sm); screen.add(new T.BoxGeometry(0.004, 0.084, 0.215), new T.Matrix4().copy(sm).multiply(M4(-0.016, 0, 0)));
      lamp.col = [0.03, 0.06, 0.1]; lamp.add(new T.PlaneGeometry(0.09, 0.06).rotateY(-PI / 2), new T.Matrix4().copy(sm).multiply(M4(-0.019, 0.004, -0.05)));
      lamp.col = [0.05, 0.035, 0.02]; lamp.add(new T.PlaneGeometry(0.07, 0.024).rotateY(-PI / 2), new T.Matrix4().copy(sm).multiply(M4(-0.019, -0.022, 0.06)));
      for (const [z, w, y] of [[-0.12, 0.17, 0.895], [0.12, 0.17, 0.895], [0.62, 0.1, 0.9], [-0.64, 0.08, 0.9]]) {
        const x = -1.115; C(0.008); box(x + 0.004, y, z, 0.01, 0.034, w); chrome.add(new T.BoxGeometry(0.006, 0.004, w + 0.006), M4(x - 0.002, y + 0.019, z)); chrome.add(new T.BoxGeometry(0.006, 0.004, w + 0.006), M4(x - 0.002, y - 0.019, z));
        C(0.06); for (let k = -1; k <= 1; k++) box(x - 0.002, y + k * 0.009, z, 0.012, 0.003, w - 0.01);
      }
      // climate panel: two knobs and a row of switches
      for (const z of [-0.16, 0.16]) { chrome.add(new T.CylinderGeometry(0.022, 0.022, 0.02, 24).rotateZ(PI / 2), M4(-1.10, 0.79, z, 0, 0, -0.5)); }
      C(0.05); box(-1.085, 0.79, 0, 0.012, 0.03, 0.2, -0.5); }
    // centre console: shifter, commander knob, armrest
    { C(0.03); rbox(-1.62, 0.5, 0, 0.95, 0.28, 0.24, 0.03); C(0.045); rbox(-1.98, 0.66, 0, 0.32, 0.05, 0.2, 0.02);
      C(0.02); inter.add(new T.CylinderGeometry(0.01, 0.012, 0.12, 10), M4(-1.42, 0.69, 0, 0, 0, 0.15)); C(0.04); inter.add(new T.SphereGeometry(0.03, 16, 12), M4(-1.43, 0.75, 0));
      chrome.add(new T.CylinderGeometry(0.03, 0.032, 0.025, 28), M4(-1.68, 0.655, 0)); C(0.03); inter.add(new T.CylinderGeometry(0.026, 0.028, 0.03, 24), M4(-1.68, 0.662, 0)); }
    // seats: sport buckets (cushion, backrest with bolsters, headrest), the rear bench
    { const seat = (z) => {
        C(0.03); rbox(-1.80, 0.48, z, 0.5, 0.11, 0.5, 0.04, 0.08); C(0.026); rbox(-1.80, 0.53, z - 0.2, 0.46, 0.06, 0.08, 0.025, 0.06); rbox(-1.80, 0.53, z + 0.2, 0.46, 0.06, 0.08, 0.025, 0.06);
        C(0.03); rbox(-2.11, 0.86, z, 0.11, 0.62, 0.5, 0.04, 0.24); C(0.026); for (const s of [-1, 1]) rbox(-2.08, 0.84, z + s * 0.21, 0.13, 0.5, 0.08, 0.03, 0.24);
        C(0.032); rbox(-2.21, 1.25, z, 0.1, 0.19, 0.28, 0.04, 0.2); C(0.08); for (const s of [-1, 1]) box(-2.17, 1.13, z + s * 0.07, 0.012, 0.08, 0.012, 0.2); };
      seat(-0.37); seat(0.37);
      C(0.03); rbox(-2.62, 0.47, 0, 0.5, 0.12, 1.3, 0.05, 0.05); rbox(-2.93, 0.80, 0, 0.12, 0.6, 1.3, 0.05, 0.3); C(0.032); for (const z of [-0.45, 0, 0.45]) rbox(-3.05, 1.12, z, 0.09, 0.13, 0.24, 0.035, 0.3);
      C(0.022); box(-3.2, 0.96, 0, 0.45, 0.02, 1.25, 0.05); }
    // doors: armrests, door-top trim, pulls
    { for (const s of [-1, 1]) { C(0.035); box(-1.2, 0.72, s * 0.70, 0.75, 0.05, 0.08); box(-2.15, 0.72, s * 0.70, 0.75, 0.05, 0.08); C(0.045); box(-1.2, 0.96, s * 0.735, 0.85, 0.03, 0.05); box(-2.15, 0.985, s * 0.725, 0.85, 0.03, 0.05);
        C(0.16); box(-1.0, 0.83, s * 0.715, 0.12, 0.02, 0.02); box(-1.95, 0.85, s * 0.705, 0.12, 0.02, 0.02); } }
    // rear-view mirror, sun visors, interior lamp
    { C(0.03); box(-1.37, 1.285, 0, 0.025, 0.065, 0.25); box(-1.39, 1.33, 0, 0.02, 0.06, 0.025, 0.4); C(0.05); for (const z of [-0.34, 0.34]) box(-1.5, 1.36, z, 0.17, 0.014, 0.33, -0.15);
      C(0.1); box(-1.5, 1.395, 0, 0.12, 0.01, 0.1); }
    // steering wheel for builds without the articulated cockpit wheel (the parked view): three spokes, plain hub
    { const wm = M4(WHEEL[0], WHEEL[1], WHEEL[2], 0, 0, -(PI / 2 - 0.38)), wq = new T.Matrix4();
      interWheel.col = [0.018, 0.018, 0.019]; interWheel.add(new T.TorusGeometry(0.183, 0.017, 8, 40).rotateY(PI / 2), wm);
      for (const a of [0, PI, -PI / 2]) { wq.copy(wm).multiply(M4(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1, a, 0, 0)); interWheel.col = [0.1, 0.1, 0.105]; interWheel.add(new T.BoxGeometry(0.016, 0.034, 0.15), wq); }
      wq.copy(wm); interWheel.col = [0.021, 0.021, 0.022]; interWheel.add(new T.CylinderGeometry(0.065, 0.07, 0.04, 24).rotateZ(PI / 2), wq); }
    // steering column shroud (both builds)
    C(0.025); box(-1.13, 0.84, -0.37, 0.18, 0.08, 0.1, -0.45);
  }

  // ================================================================ geometry (built once) ================================================================
  const BODY_KEYS = ['paint', 'under', 'trim', 'gloss', 'chrome', 'glass', 'hlens', 'tlens', 'refl', 'liner', 'inter', 'interWheel', 'house', 'lamp', 'lampN', 'brake', 'plate', 'screen', 'mesh', 'wing'];
  const HB = [0.025, 0.027, 0.032], TR = [0.32, 0.012, 0.016];
  let CACHE = null;
  function geometry(s) {
    const key = [s.a, s.R, s.track].join();
    if (CACHE && CACHE.key === key) return CACHE;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now(), info = {};
    const bl = {}; for (const k of BODY_KEYS) bl[k] = new Bld(k === 'paint' || k === 'inter' || k === 'interWheel' || k === 'lamp' || k === 'lampN' || k === 'house', k === 'mesh');
    E.skin(bl, info, B.mazda3NoCut ? [] : regions(), { cabin: [-3.3, -0.6, 0.2], fine: 0.02, house: (m, emit, cx, cy) => { if (m === 'hlens') emit(0.03, HB, [-1, 0, 0]); else if (m === 'tlens' && !B.noTH) emit(0.02, TR, [1, 0, 0]); } });
    parts(bl, info);
    const body = {}; for (const k of BODY_KEYS) if (bl[k].i.length) body[k] = bl[k].geo();
    // 215/45 R18 on 7J rims, all round
    const tw = 0.215, rb = 18 * 0.0127 + 0.006, RIM = { n: 5, spokes: [[-0.012, -0.03], [0.012, 0.03]], hw: [0.016, 0.011], face: [0.07, 0.072, 0.078], flank: [0.035, 0.036, 0.04], lip: [0.09, 0.09, 0.1], cap: [0.05, 0.05, 0.055], lugs: 5, dish: 0.016 };
    const wheel = [{ tyre: K.tyreGeo(s.R, tw, rb), rim: K.rimGeo(0.19, 18 * 0.0127, RIM), brake: K.brakeGeo(0.147, tw, true), w: tw }, { tyre: K.tyreGeo(s.R, tw, rb), rim: K.rimGeo(0.19, 18 * 0.0127, RIM), brake: K.brakeGeo(0.132, tw, false), w: tw }];
    info.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    CACHE = { key, body, wheel, info };
    return CACHE;
  }
  function build(s, driver) {
    const G = geometry(s), lin = K.lin;
    const M = K.materials(s, 'mazda3', {
      // Snowflake White Pearl: a pearl base (no metal flake) under clearcoat
      paint: K.pbr({ color: lin(s.color), metalness: 0.15, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.03, side: T.DoubleSide, vertexColors: true }, 1.1, K.paintFix),
      wing: K.pbr({ color: lin(0x3a3c40), roughness: 0.2, metalness: 0.9, side: T.DoubleSide }, 1.1),
      mesh: K.pbr({ color: lin(0x5a5a5a), map: pins(), roughness: 0.3, metalness: 0.3, side: T.DoubleSide }, 0.45),
    });
    return K.assemble(s, driver, G, M, { XN, XT, zo: null, cockpit: { mount: new T.Vector3(WHEEL[0], WHEEL[1], WHEEL[2]), eyeY: 1.17, tilt: 0.38, needles } });
  }
  // the speedometer needle (per build: it moves), 0-160 mph over 260 degrees
  function needles(body) {
    const g = new T.Group(); g.position.set(-1.112, 0.962, -0.37); g.rotation.z = -0.12; body.add(g);
    const n = new T.Mesh(new T.BoxGeometry(0.002, 0.042, 0.0025).translate(0, 0.018, 0), new T.MeshBasicMaterial({ color: 0xff5a2a })); g.add(n);
    return [{ mesh: n, a0: -2.27, span: 4.54, of: (car) => car.speed * 2.237 / 160 }];
  }
  // grille: rows of small raised pins, dark gloss, catching the light on their tops
  let PINS = null;
  function pins() {
    return PINS || (PINS = K.texture(64, 64, (g) => {
      g.fillStyle = '#060607'; g.fillRect(0, 0, 64, 64);
      for (const [cx, cy] of [[16, 16], [48, 16], [0, 48], [32, 48], [64, 48]]) {
        const gr = g.createLinearGradient(0, cy - 9, 0, cy + 9); gr.addColorStop(0, '#5b5f66'); gr.addColorStop(0.35, '#26282c'); gr.addColorStop(1, '#0c0c0e');
        g.fillStyle = gr; g.beginPath(); g.moveTo(cx - 11, cy - 7); g.lineTo(cx + 11, cy - 7); g.lineTo(cx + 13, cy + 7); g.lineTo(cx - 13, cy + 7); g.closePath(); g.fill();
      }
    }));
  }
  const prevBuild = B.buildCar;
  B.buildCar = function (s, driver) { return s && s.id === 'mazda3' ? build(s, driver) : prevBuild(s, driver); };
  B.mazda3Info = () => CACHE && CACHE.info; B.mazda3Body = E;
  // warm the geometry cache while the page is idle, so picking the car in the garage does not hitch
  if (typeof requestIdleCallback === 'function' && window.DriftPhysics) requestIdleCallback(() => {
    const e = DriftPhysics.CARS.find((c) => c.id === 'mazda3'); if (e && !CACHE) geometry(DriftPhysics.makeCar(e, false).spec);
  }, { timeout: 8500 });
  }
})();
