/* Bloomfield Drift — Dodge Dart (PF, 2013-2016 saloon, Rallye/GT look: black crosshair grille, projector headlamps with a light ring,
   full-width "racetrack" LED tail lamp, 17-inch five-spoke alloys), in the spec's white.
   What this file adds: the high-detail model of the Dart. It wraps BD.buildCar: spec.id 'dart' gets this model, every other id still goes
   to the builder before it. Public surface: BD.buildCar(spec, driver) -> { group, wheels[FL,FR,RL,RR], steer[L,R], brake,
   setLights(on, beams), noseX, tailX, cockpit }; +X forward, +Y up, +Z right, origin = CG on the ground.
   How it is made: car_kit.js (the car_e300.js machinery, generalised) lofts one skin through ~280 stations x 49 rows. Size from the
   physics spec (2,700 mm wheelbase, 4,670 mm long, 1,830 mm wide, 1,470 mm high, 225/45 R17), shapes traced by hand from photos and
   the published drawings: blunt nose with the trapezoid upper grille between swept-back headlamps, a big lower grille with fog-lamp
   pods, the fast windscreen and coupe-like roof falling to a short deck, the character line rising along the doors to the tail, the
   sculpted lower door crease, and the tail lamp running the whole width of the car as one racetrack loop.
   Paint is material 'paint' in the spec colour, so the garage paint chips recolour it.
   No logos, badges, emblems or lettering anywhere (the crosshair is a plain bar cross, the badge places are plain).
   Budget: ~130k triangles, ~28 draw calls; geometry built once and cached, fresh materials per build.
   Debug: BD.dartInfo(), BD.kitNormals; materials are named 'dart.<part>'. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {}), K = B.carKit;
  if (!T || !K || typeof B.buildCar !== 'function') return;
  const prevBuild = B.buildCar, PI = Math.PI;
  const { mono, sstep, lerp, lin, sd2, sdLine, M4, nrm3, Bld, fld, sweep, ring, vPatch, mirror, mark, slab, pbr, dens } = K;

  // ================================================================ shape (x forward from the front axle, y up from the ground, z right) ================================================================
  const RD = 0.317, WB = 2.70;
  const XN = 0.93, XT = -3.74, XL = 0.862, XLR = -3.64;
  const xf = mono([[0.19, 0.84], [0.24, 0.885], [0.30, 0.912], [0.37, 0.926], [0.44, XN], [0.52, 0.927], [0.58, 0.918], [0.64, 0.905], [0.70, 0.892], [0.75, 0.879],
    [0.775, 0.87], [0.79, XL], [0.82, 0.76], [0.88, 0.5], [1.0, -0.2]]);
  const xr = mono([[0.27, -3.55], [0.29, -3.64], [0.33, -3.70], [0.40, -3.728], [0.50, XT], [0.58, -3.737], [0.66, -3.732], [0.74, -3.725], [0.80, -3.715], [0.86, -3.70],
    [0.92, -3.685], [0.98, -3.665], [1.02, -3.65], [1.04, XLR], [1.06, -3.55], [1.12, -3.25]]);
  const fT = mono([[XN, 0.44], [0.927, 0.52], [0.918, 0.58], [0.905, 0.64], [0.892, 0.70], [0.879, 0.75], [0.87, 0.775], [XL, 0.79], [0.80, 0.80], [0.65, 0.822],
    [0.45, 0.85], [0.2, 0.88], [0.0, 0.90], [-0.2, 0.918], [-0.4, 0.935], [-0.5, 0.946], [-0.54, 0.957], [-0.60, 0.986], [-0.70, 1.035], [-0.80, 1.083],
    [-0.90, 1.13], [-1.0, 1.176], [-1.1, 1.22], [-1.2, 1.262], [-1.3, 1.30], [-1.4, 1.335], [-1.5, 1.365], [-1.62, 1.395], [-1.75, 1.42], [-1.9, 1.44],
    [-2.05, 1.452], [-2.2, 1.455], [-2.35, 1.45], [-2.48, 1.437], [-2.58, 1.418], [-2.68, 1.386], [-2.78, 1.338], [-2.88, 1.284], [-2.98, 1.228], [-3.08, 1.17],
    [-3.18, 1.11], [-3.26, 1.07], [-3.32, 1.054], [-3.40, 1.048], [-3.52, 1.046], [-3.60, 1.046], [XLR, 1.04], [-3.65, 1.02], [-3.665, 0.98], [-3.685, 0.92],
    [-3.70, 0.86], [-3.715, 0.80], [-3.725, 0.74], [-3.732, 0.66], [-3.737, 0.58], [XT, 0.50]]);
  const fB = mono([[XN, 0.44], [0.927, 0.38], [0.912, 0.30], [0.885, 0.24], [0.84, 0.19], [0.7, 0.17], [0.4, 0.155], [0.0, 0.15], [-2.7, 0.15], [-3.1, 0.165],
    [-3.35, 0.19], [-3.55, 0.27], [-3.64, 0.29], [-3.70, 0.33], [-3.728, 0.40], [XT, 0.50]]);
  // shoulder: the character line running from the headlamps up along the door handles to the tail lamps
  const fyJ = mono([[XL, 0.79], [0.8, 0.792], [0.7, 0.797], [0.5, 0.81], [0.25, 0.83], [0.0, 0.85], [-0.5, 0.868], [-1.0, 0.882], [-1.5, 0.893], [-2.0, 0.903],
    [-2.5, 0.914], [-3.0, 0.93], [-3.3, 0.95], [-3.45, 0.98], [-3.56, 1.02], [XLR, 1.04]]);
  const fzJ = mono([[0.9, 0.80], [0.7, 0.86], [0.45, 0.893], [0.0, 0.904], [-1.5, 0.907], [-2.7, 0.912], [-3.2, 0.905], [-3.5, 0.885], [-3.74, 0.855]]);
  const fzG = mono([[0.4, 0.74], [0.0, 0.78], [-0.5, 0.81], [-0.8, 0.825], [-1.5, 0.832], [-2.4, 0.83], [-2.8, 0.815], [-3.1, 0.78], [-3.4, 0.72], [-3.7, 0.68]]);
  const fyG = mono([[0.4, 0.84], [0.0, 0.89], [-0.5, 0.95], [-0.7, 0.975], [-0.9, 0.99], [-1.5, 0.995], [-2.4, 1.005], [-2.8, 1.02], [-3.1, 1.04], [-3.4, 1.05], [-3.7, 1.05]]);
  const fzR = mono([[0.6, 0.62], [0.0, 0.66], [-0.5, 0.70], [-0.56, 0.71], [-0.85, 0.69], [-1.2, 0.66], [-1.6, 0.632], [-2.0, 0.622], [-2.5, 0.615], [-2.8, 0.60],
    [-3.1, 0.585], [-3.35, 0.575], [-3.7, 0.56]]);
  const fdR = mono([[0.6, 0.028], [0.0, 0.022], [-0.5, 0.02], [-0.8, 0.026], [-1.2, 0.042], [-1.6, 0.058], [-2.2, 0.062], [-2.6, 0.058], [-3.0, 0.042], [-3.3, 0.024], [-3.7, 0.02]]);
  const fP = mono([[0.6, 2.0], [-0.55, 2.1], [-0.9, 2.8], [-1.5, 3.0], [-2.5, 3.0], [-3.0, 2.6], [-3.35, 2.2], [-3.74, 2.0]]);
  const fyL = mono([[1.0, 0.47], [0.0, 0.445], [-1.4, 0.435], [-2.7, 0.45], [-3.74, 0.48]]);
  const fcL = mono([[0.36, 0], [0.05, 1], [-2.32, 1], [-2.68, 0]]);
  const fzM = mono([[1.0, 0.85], [0.6, 0.888], [0.2, 0.898], [0.0, 0.90], [-1.4, 0.898], [-2.7, 0.903], [-3.3, 0.898], [-3.74, 0.868]]);
  const fzS = mono([[1.0, 0.83], [0.4, 0.868], [0.0, 0.874], [-2.7, 0.874], [-3.3, 0.87], [-3.74, 0.85]]);
  const QF = (y, o) => { const t = sstep(0.40, 0.72, y); o[0] = lerp(0.15, 0.13, t); o[1] = 2.6; o[2] = 0.66; return o; };
  const QR = (y, o) => { const t = sstep(0.96, 1.04, y); o[0] = lerp(0.10, 0.06, t); o[1] = lerp(2.4, 1.5, t); o[2] = lerp(0.70, 0.56, t); return o; };
  // the bonnet's two soft ridges either side of a lower centre (u = z / rail z)
  const dome = (x, u) => { const d = Math.abs(Math.abs(u) - 0.42) / 0.2; return d >= 1 ? 0 : 0.006 * 0.5 * (1 + Math.cos(PI * d)) * sstep(-0.52, -0.25, x) * (1 - sstep(0.7, 0.85, x)); };
  const D = {
    XN, XT, XL, XLR, xf, xr, fT, fB, fyJ, fzJ, fzG, fyG, fzR, fdR, fP, fyL, fcL, fzM, fzS, QF, QR, dome,
    wF: (x) => sstep(0.52, 0.78, x), wR: (x) => 1 - sstep(-3.60, -3.38, x),
    rj: (x) => x > 0.5 ? lerp(0.006, 0.018, sstep(0.5, 0.78, x)) : x < -3.35 ? lerp(0.006, 0.014, 1 - sstep(-3.6, -3.35, x)) : 0.006,
    rb: (x) => lerp(0.04, 0.035, sstep(0.3, 0.6, x)),
    h: (x) => x > XN - 0.05 ? 0.003 : x > XL + 0.02 ? 0.005 : x > XL - 0.02 ? 0.0015 : x > 0.5 ? 0.009 : x > -3.45 ? (x > -0.7 || x < -3.1 ? 0.026 : 0.032) : x > XLR + 0.03 ? 0.009 : x > XLR - 0.02 ? 0.002 : 0.004,
    botBow: 0.02, botW: 0.85, KF: 0.09, KR: 0.08, yM: 0.5, creaseOut: 0.008, glassBow: 0.012,
    sideKnots: (c) => [[0.10, c.zS - 0.12], [0.22, c.zS], [0.32, c.zS + 0.014], [0.50, c.zM]],
  };
  const BODY = K.body(D), { sideZ, topY, faceX, rearX, gradR } = BODY;

  // ================================================================ outlines ================================================================
  const arch = (cx, r) => { const o = []; for (let k = 0; k <= 30; k++) { const a = -0.26 + k / 30 * (PI + 0.52); o.push([cx + r * Math.cos(a), RD + r * Math.sin(a)]); } o.push([cx - r * Math.cos(0.26), -0.3], [cx + r * Math.cos(0.26), -0.3]); return o; };
  const OL = {
    archF: arch(0, 0.388), archR: arch(-WB, 0.388),
    dlo: [[-0.59, 0.975], [-0.70, 1.03], [-0.80, 1.08], [-0.90, 1.128], [-1.0, 1.174], [-1.1, 1.218], [-1.2, 1.258], [-1.3, 1.294], [-1.4, 1.326], [-1.5, 1.35],
      [-1.62, 1.368], [-1.8, 1.382], [-2.0, 1.386], [-2.2, 1.381], [-2.4, 1.367], [-2.55, 1.343], [-2.68, 1.305], [-2.80, 1.245], [-2.92, 1.165], [-3.01, 1.09],
      [-3.045, 1.052], [-3.045, 1.03], [-3.015, 1.02], [-2.5, 1.01], [-2.0, 1.0], [-1.4, 0.993], [-0.9, 0.985], [-0.66, 0.978]],
    head: [[0.45, 0.785], [0.62, 0.798], [0.76, 0.806], [0.83, 0.798], [0.865, 0.778], [0.876, 0.75], [0.866, 0.72], [0.83, 0.70], [0.70, 0.69], [0.55, 0.686],
      [0.46, 0.69], [0.442, 0.715], [0.442, 0.765]],
    headS: [[0.58, 0.84], [1.2, 0.84], [1.2, 0.6], [0.60, 0.6], [0.565, 0.72]],
    grille: [[0.40, 0.778], [0.2, 0.781], [0, 0.782], [-0.2, 0.781], [-0.40, 0.778], [-0.428, 0.765], [-0.42, 0.72], [-0.39, 0.672], [-0.36, 0.658], [-0.2, 0.655],
      [0, 0.654], [0.2, 0.655], [0.36, 0.658], [0.39, 0.672], [0.42, 0.72], [0.428, 0.765]],
    lower: [[0.40, 0.47], [0.2, 0.476], [0, 0.478], [-0.2, 0.476], [-0.40, 0.47], [-0.46, 0.44], [-0.48, 0.30], [-0.45, 0.275], [0, 0.27], [0.45, 0.275], [0.48, 0.30], [0.46, 0.44]],
    fog: [[0.57, 0.41], [0.74, 0.42], [0.79, 0.40], [0.80, 0.34], [0.77, 0.305], [0.60, 0.30], [0.565, 0.33]],
    // the racetrack: one loop across the whole rear (rear view), wrapping onto the quarters (side view)
    tailR: [[0, 1.0], [0.4, 1.0], [0.7, 0.998], [0.82, 0.99], [0.87, 0.975], [0.89, 0.95], [0.888, 0.92], [0.872, 0.90], [0.82, 0.888], [0.7, 0.884], [0.4, 0.882], [0, 0.882],
      [-0.4, 0.882], [-0.7, 0.884], [-0.82, 0.888], [-0.872, 0.90], [-0.888, 0.92], [-0.89, 0.95], [-0.87, 0.975], [-0.82, 0.99], [-0.7, 0.998], [-0.4, 1.0]],
    tailS: [[-3.44, 1.0], [-3.80, 1.0], [-3.80, 0.882], [-3.52, 0.882], [-3.48, 0.93]],
  };

  // ================================================================ regions ================================================================
  function regions() {
    const R = [], reg = K.region(R);
    for (const a of [OL.archF, OL.archR]) { const g = sd2(a); reg(null, 9, [-3.2, 0.5, -0.1, 0.8, 0.55, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.58 - z, false)); }
    // side windows: gloss black surround 14 mm, glass; black B-pillar; divider ahead of the C-pillar quarter glass
    const dl = sd2(OL.dlo), dlo = fld((x, y) => dl(x, y)), dlo2 = fld((x, y) => dl(x, y) + 0.014), zs = fld((x, y, z) => 0.55 - z, false), bx = [-3.12, -0.55, 0.95, 1.42, 0.5, 0.95];
    reg('gloss', 4, bx, dlo, zs); reg('glass', 6, bx, dlo2, zs);
    const bF = fld(sdLine(-1.555, 1.0, -1.565, 1.40)), bR = fld(sdLine(-1.665, 1.40, -1.655, 1.0)), qF = fld(sdLine(-2.715, 1.0, -2.69, 1.40)), qR = fld(sdLine(-2.66, 1.40, -2.685, 1.0));
    reg('gloss', 7, bx, dlo, zs, [bF, -1], [bR, -1]); reg('gloss', 7, bx, dlo, zs, [qF, -1], [qR, -1]);
    const xb = (z) => -0.54 + 0.09 * (z / 0.66) * (z / 0.66), xtp = (z) => -1.50 - 0.04 * (z / 0.58) * (z / 0.58), xbr = (z) => -0.48 + 0.05 * (z / 0.72) * (z / 0.72);
    const wB = fld((x, y, z) => x - xb(z)), wT = fld((x, y, z) => xtp(z) - x), wS = fld((x, y, z) => z - D.fzR(x) + 0.028), up = fld((x, y) => 0.93 - y, false);
    const wB2 = fld((x, y, z) => x - xb(z) + 0.03), wT2 = fld((x, y, z) => xtp(z) - x + 0.065), wS2 = fld((x, y, z) => z - D.fzR(x) + 0.052), wbx = [-1.62, -0.4, 0.93, 1.44, 0, 0.8];
    reg('gloss', 4, wbx, wB, wT, wS, up); reg('glass', 5, wbx, wB2, wT2, wS2, up);
    const cw = fld((x, y, z) => x - xbr(z)); reg('trim', 4, [-0.58, -0.38, 0.92, 1.02, 0, 0.78], cw, [wB, -1], up, fld((x, y, z) => z - 0.76, false));
    const xrt = (z) => -2.56 + 0.05 * (z / 0.55) * (z / 0.55), xrb = (z) => -3.29 + 0.07 * (z / 0.58) * (z / 0.58), rbx = [-3.38, -2.45, 1.02, 1.45, 0, 0.78];
    const rT = fld((x, y, z) => x - xrt(z)), rB = fld((x, y, z) => xrb(z) - x), rS = fld((x, y, z) => z - D.fzR(x) + 0.03);
    const rT2 = fld((x, y, z) => x - xrt(z) + 0.055), rB2 = fld((x, y, z) => xrb(z) - x + 0.03), rS2 = fld((x, y, z) => z - D.fzR(x) + 0.055);
    reg('gloss', 4, rbx, rT, rB, rS, up); reg('glass', 5, rbx, rT2, rB2, rS2, up);
    const fv = (poly, xmin) => { const g = sd2(poly); return [fld((x, y, z) => g(z, y)), fld((x) => xmin - x, false)]; };
    const hs = sd2(OL.headS); reg('hlens', 6, [0.5, 1.0, 0.6, 0.85, 0.4, 0.92], ...fv(OL.head, 0.5), fld((x, y) => hs(x, y)));
    reg(null, 6, [0.75, 1.0, 0.64, 0.8, 0, 0.45], ...fv(OL.grille, 0.75));
    reg(null, 6, [0.75, 1.0, 0.26, 0.49, 0, 0.5], ...fv(OL.lower, 0.75));
    reg('gloss', 6, [0.55, 1.0, 0.28, 0.44, 0.5, 0.84], ...fv(OL.fog, 0.55));
    const tr = sd2(OL.tailR), ts = sd2(OL.tailS);
    reg('tlens', 6, [-3.8, -3.4, 0.87, 1.02, 0, 0.92], fld((x, y, z) => tr(z, y)), fld((x) => x + 3.6, false));
    reg('tlens', 6, [-3.8, -3.4, 0.87, 1.02, 0.7, 0.92], fld((x, y) => ts(x, y)), fld((x, y, z) => 0.72 - z, false), fld((x) => -3.6 - x, false));
    const dtop = mono([[0, 0.31], [0.5, 0.305], [0.75, 0.29]]);
    reg('trim', 5, [-3.8, -3.4, 0.15, 0.32, 0, 0.8], fld((x, y, z) => y - dtop(z)), fld((x, y, z) => z - 0.78), fld((x) => x + 3.6, false));
    const rf = K.sdRBox(0.79, 0.45, 0.045, 0.01, 0.008); reg('refl', 6, [-3.8, -3.4, 0.42, 0.48, 0.7, 0.9], fld((x, y, z) => rf(z, y)), fld((x) => x + 3.6, false));
    return R;
  }

  // ================================================================ parts ================================================================
  const TB = [5, 0.16, 0.1], AMB = [4.5, 2.1, 0.25];
  function parts(bl) {
    const { paint, trim, gloss, chrome, house, lamp, lampN, brake, under, inter, mesh } = bl;
    for (const poly of [OL.archF, OL.archR]) K.archWells(paint, under, sideZ, poly.filter((q) => q[1] > 0.2), RD, 0.6);
    // ---- upper grille: black mesh, the crosshair (a satin-black horizontal bar and centre bar), thin dark surround ----
    { vPatch(mesh, OL.grille, (z, y) => faceX(z, y) - 0.035, 1, 0.02, 0.02, 34);
      const [og, ig] = mark(gloss), hb = []; for (let z = 0; z <= 0.41; z += 0.02) hb.push([faceX(z, 0.716) - 0.012, 0.716, z]); sweep(gloss, hb, [[0.008, 0.012], [0.012, 0], [0.008, -0.012], [-0.025, -0.012], [-0.025, 0.012]], () => [1, 0, 0], false);
      const loop = []; for (let k = 0; k < OL.grille.length; k++) { const A = OL.grille[k], C = OL.grille[(k + 1) % OL.grille.length]; if (A[0] < 0 || C[0] < 0) continue; for (let t = 0; t < 1; t += 0.25) { const z = lerp(A[0], C[0], t), y = lerp(A[1], C[1], t); loop.push([faceX(z, y) - 0.003, y, z]); } }
      sweep(gloss, loop, [[0.006, 0.006], [0.009, 0], [0.006, -0.006], [-0.02, -0.006], [-0.02, 0.006]], () => [1, 0, 0], false);
      mirror(gloss, og, ig);
      vPatch(gloss, [[-0.012, 0.656], [0.012, 0.656], [0.012, 0.78], [-0.012, 0.78]], (z, y) => faceX(z, y) - 0.012, 1, 0.006, 0, 1);
      // lower grille: honeycomb, a gloss-black frame; fog lamps in the pods
      const [om, iom] = mark(mesh); vPatch(mesh, OL.lower.filter((q) => q[0] >= -1e-6).concat([[0, 0.27]]), (z, y) => faceX(z, y) - 0.05, 1, 0.02, 0.02, 34); mirror(mesh, om, iom);
      const [o2, i2] = mark(gloss), lf = []; for (const q of OL.lower) if (q[0] >= 0) lf.push([faceX(q[0], q[1]) - 0.004, q[1], q[0]]);
      lf.sort((a, b) => Math.atan2(a[1] - 0.37, a[2]) - Math.atan2(b[1] - 0.37, b[2])); sweep(gloss, lf, [[0.006, 0.008], [0.008, 0], [0.006, -0.008], [-0.02, -0.008], [-0.02, 0.008]], () => [1, 0, 0], false); mirror(gloss, o2, i2);
      const [on, inn] = mark(lampN), [oc, ic] = mark(chrome), [oh, ih] = mark(house), z = 0.685, y = 0.358, x = faceX(z, y) - 0.012;
      house.col = [0.5, 0.5, 0.52]; house.add(new T.CircleGeometry(0.034, 20).rotateY(PI / 2), M4(x - 0.006, y, z, 0, -0.35, 0)); lampN.col = [0.6, 0.6, 0.58]; lampN.add(new T.CircleGeometry(0.02, 16).rotateY(PI / 2), M4(x - 0.004, y, z, 0, -0.35, 0));
      chrome.add(new T.TorusGeometry(0.035, 0.003, 6, 20).rotateY(PI / 2), M4(x - 0.004, y, z, 0, -0.35, 0));
      mirror(lampN, on, inn); mirror(chrome, oc, ic); mirror(house, oh, ih); }
    // ---- headlamps: projector with a light ring, a black inner bezel, amber turn strip along the top, amber side marker ----
    { const [oh, ih] = mark(house), [ol, il] = mark(lamp), [on, inn] = mark(lampN), [oc, ic] = mark(chrome);
      const z = 0.60, y = 0.742, px = faceX(z, y) - 0.04;
      house.col = [0.03, 0.035, 0.05]; house.add(new T.SphereGeometry(0.03, 18, 10, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2), M4(px, y, z));
      chrome.add(new T.TorusGeometry(0.036, 0.0045, 6, 28).rotateY(PI / 2), M4(px + 0.004, y, z)); house.col = [0.55, 0.56, 0.6]; house.add(new T.CylinderGeometry(0.042, 0.046, 0.03, 28, 1, true).rotateZ(PI / 2), M4(px - 0.012, y, z));
      lampN.col = [1, 0.97, 0.9]; lampN.add(new T.CircleGeometry(0.018, 20).rotateY(PI / 2), M4(px + 0.03, y, z));
      lamp.col = [0.9, 0.95, 1]; lamp.add(new T.TorusGeometry(0.052, 0.004, 6, 32).rotateY(PI / 2), M4(px + 0.012, y, z));
      house.col = [0.6, 0.62, 0.66]; house.add(new T.SphereGeometry(1, 20, 10, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2), M4(faceX(0.75, 0.75) - 0.05, 0.75, 0.75, 0, -0.4, 0, 0.03, 0.035, 0.05));
      lampN.col = AMB; { const p = []; for (let zz = 0.5; zz <= 0.84; zz += 0.02) { const yy = 0.783 + 0.016 * Math.sin(PI * (zz - 0.5) / 0.4); p.push([faceX(zz, yy) - 0.016, yy, zz]); } sweep(lampN, p, [[0.002, 0.004], [0.002, -0.004], [-0.004, -0.004], [-0.004, 0.004]], () => [1, 0, 0], false); }
      { const x = 0.68, yy = 0.74; lampN.add(new T.BoxGeometry(0.05, 0.014, 0.004), M4(x, yy, sideZ(x, yy) - 0.016)); }
      mirror(house, oh, ih); mirror(lamp, ol, il); mirror(lampN, on, inn); mirror(chrome, oc, ic); }
    // ---- the racetrack: an LED loop just inside the lens all the way round (tail), the brake field behind it, red side markers ----
    { const [on, inn] = mark(lampN);
      for (const y of [0.894, 0.988]) { const path = []; for (let i = 0; i <= 30; i++) { const z = lerp(0, 0.80, i / 30); path.push([rearX(z, y) + 0.012, y, z]); } lampN.col = TB; sweep(lampN, path, [[0.002, 0.0035], [0.002, -0.0035], [-0.004, -0.0035], [-0.004, 0.0035]], () => [-1, 0, 0], false); }
      for (const y of [0.894, 0.988]) { const path = []; for (let i = 0; i <= 8; i++) { const x = lerp(-3.50, -3.585, i / 8); path.push([x, y, sideZ(x, y) - 0.012]); } sweep(lampN, path, [[0.002, 0.0035], [0.002, -0.0035], [-0.004, -0.0035], [-0.004, 0.0035]], () => [0, 0, 1], false); }
      { const path = []; for (let i = 0; i <= 10; i++) { const y = lerp(0.894, 0.988, i / 10); path.push([-3.505, y, sideZ(-3.505, y) - 0.012]); } sweep(lampN, path, [[0.002, 0.0035], [0.002, -0.0035], [-0.004, -0.0035], [-0.004, 0.0035]], () => [0, 0, 1], false); }
      { const x = -3.66, y = 0.45; lampN.add(new T.BoxGeometry(0.05, 0.016, 0.004), M4(x, y, sideZ(x, y) - 0.002)); }
      mirror(lampN, on, inn);
    }
    // ---- door mirrors: body-colour cap over a black base, glass, indicator ----
    { const [op, ip] = mark(paint), [ot, it] = mark(trim), [oc, ic] = mark(chrome), [on, inn] = mark(lampN), cx = -0.72, cy = 1.03, cz = 0.965, m = M4(cx, cy, cz, 0, 0, 0.05, 0.082, 0.064, 0.105);
      paint.col = [1, 1, 1]; paint.add(new T.SphereGeometry(1, 28, 10, 0, 2 * PI, 0, 0.56 * PI), m); trim.add(new T.SphereGeometry(1, 28, 8, 0, 2 * PI, 0.56 * PI, 0.44 * PI), m);
      chrome.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.06, cy + 0.003, cz + 0.004, 0, 0, 0.05, 1, 0.044, 0.07));
      trim.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.058, cy + 0.003, cz + 0.004, 0, 0, 0.05, 1, 0.049, 0.078));
      lampN.col = AMB; const ip2 = []; for (let k = 0; k <= 14; k++) { const a = -0.1 + k / 14 * 1.7; ip2.push([cx + 0.082 * Math.cos(a) * 0.99, cy - 0.006, cz + 0.105 * Math.sin(a) * 0.99]); } sweep(lampN, ip2, [[0.003, 0.003], [0.003, -0.003], [-0.003, -0.003], [-0.003, 0.003]], () => [0, 1, 0], false);
      trim.add(new T.BoxGeometry(0.1, 0.035, 0.06), M4(-0.69, 0.985, 0.87, 0, 0, 0.1));
      mirror(paint, op, ip); mirror(trim, ot, it); mirror(chrome, oc, ic); mirror(lampN, on, inn); }
    // ---- door handles: body colour with a chrome strip ----
    { const [op, ip] = mark(paint), [oc, ic] = mark(chrome), [ou, iu] = mark(under);
      for (const [x0, x1] of [[-1.34, -1.53], [-2.40, -2.59]]) {
        const g = [], c = [], y = 0.892; for (let k = 0; k <= 12; k++) { const x = lerp(x0, x1, k / 12), w = Math.sin(PI * (0.04 + 0.92 * k / 12)); g.push([x, y, sideZ(x, y) + 0.006 + 0.009 * w]); c.push([x, y + 0.012, sideZ(x, y + 0.012) + 0.006 + 0.0105 * w]); }
        sweep(paint, g, [[0.012, 0.004], [0.006, 0.011], [-0.004, 0.012], [-0.008, 0], [-0.004, -0.012], [0.006, -0.011]], () => [0, 0, 1], false);
        sweep(chrome, c.slice(1, -1), [[0.003, 0.003], [0.003, -0.003], [-0.002, -0.003], [-0.002, 0.003]], () => [0, 0, 1], false);
        const cx = (x0 + x1) / 2, s0 = under.p.length / 3; under.v(cx, y - 0.002, sideZ(cx, y) + 0.0012, 0, 0, 1);
        for (let k = 0; k <= 24; k++) { const a = k / 24 * 2 * PI, xx = cx + Math.cos(a) * 0.1, yy = y - 0.002 + Math.sin(a) * 0.024; under.v(xx, yy, sideZ(xx, yy) + 0.0012, 0, 0, 1); if (k) under.tri(s0, s0 + k, s0 + k + 1); }
      }
      mirror(paint, op, ip); mirror(chrome, oc, ic); mirror(under, ou, iu); }
    // ---- shut lines ----
    { const [ou, iu] = mark(under), W2 = 0.0024;
      const line = (pts, P, nrmOf) => sweep(under, pts.map(P), [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], nrmOf, false);
      const sideP = (q) => [q[0], q[1], sideZ(q[0], q[1])], sideN = () => [0, 0, 1];
      line(dens([[-0.61, 0.968], [-0.585, 0.86], [-0.575, 0.70], [-0.585, 0.50], [-0.59, 0.25]], 4), sideP, sideN);
      line(dens([[-1.61, 0.99], [-1.60, 0.86], [-1.60, 0.60], [-1.605, 0.25]], 5), sideP, sideN);
      line(dens([[-3.03, 1.01], [-2.93, 0.88], [-2.85, 0.78], [-2.79, 0.70], [-2.71, 0.63], [-2.62, 0.56], [-2.53, 0.48], [-2.47, 0.38], [-2.44, 0.28]], 3), sideP, sideN);
      line(dens([[-0.59, 0.25], [-1.5, 0.245], [-2.44, 0.25]], 8), sideP, sideN);
      line(dens([[0.62, 0.69], [0.52, 0.63], [0.42, 0.58], [0.34, 0.55]], 4), sideP, sideN);
      line(dens([[-3.10, 0.85], [-3.30, 0.84], [-3.50, 0.85]], 4), sideP, sideN);
      const topN = () => [0, 1, 0];
      line(dens([[-0.50, 0.74], [-0.2, 0.745], [0.2, 0.745], [0.5, 0.735], [0.72, 0.72], [0.83, 0.70]], 6), (q) => [q[0], topY(q[0], q[1]) + 0.0004, q[1]], topN);
      line(dens([[-3.30, 0.70], [-3.46, 0.70], [-3.60, 0.69]], 5), (q) => [q[0], topY(q[0], q[1]) + 0.0004, q[1]], topN);
      const rearP = (q) => [rearX(q[0], q[1]) - 0.0005, q[1], q[0]], backN = () => [-1, 0, 0];
      line(dens([[0.60, 1.03], [0.60, 0.95], [0.60, 0.88], [0.585, 0.70], [0.45, 0.688], [0.2, 0.684], [0, 0.684]], 4), rearP, backN);
      line(dens([[0.86, 0.66], [0.7, 0.665], [0.5, 0.668], [0.2, 0.67], [0, 0.67]], 4), rearP, backN);
      const frontP = (q) => [faceX(q[0], q[1]) + 0.0005, q[1], q[0]], fwdN = () => [1, 0, 0];
      line(dens([[0, 0.628], [0.42, 0.632], [0.55, 0.66], [0.62, 0.68]], 4), frontP, fwdN);
      mirror(under, ou, iu);
      const fd = []; for (let k = 0; k <= 32; k++) { const a = k / 32 * 2 * PI, x = -3.18 + 0.08 * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.4), y = 0.78 + 0.07 * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.4); fd.push([x, y, -sideZ(x, y)]); }
      sweep(under, fd, [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], () => [0, 0, -1], true);
    }
    // ---- rear: blank plate on the boot lid, plate lamps, twin round exhaust tips, third brake lamp, wipers, antenna ----
    { const P = (z, y) => [rearX(z, y) - 0.004, y, z], s1 = inter.p.length / 3, y0 = 0.70, y1 = 0.852; inter.col = [0.8, 0.82, 0.85];
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 6; i++) { const z = lerp(-0.1525, 0.1525, i / 6), y = lerp(y0, y1, j / 4), q = P(z, y), n = nrm3(gradR(y, z, [0, 0, 0])); inter.v(q[0], q[1], q[2], n[0], n[1], n[2]); }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = s1 + j * 7 + i; inter.tri(a, a + 1, a + 8); inter.tri(a, a + 8, a + 7); }
      lampN.col = [1, 0.95, 0.85]; for (const z of [-0.08, 0.08]) lampN.add(new T.BoxGeometry(0.004, 0.006, 0.03), M4(rearX(z, 0.862) - 0.002, 0.862, z));
      const [oc, ic] = mark(chrome), [ou, iu] = mark(under);
      for (const z of [0.52]) { chrome.add(new T.CylinderGeometry(0.042, 0.044, 0.08, 24, 1, true).rotateZ(PI / 2), M4(-3.69, 0.255, z)); chrome.add(new T.TorusGeometry(0.042, 0.004, 6, 24).rotateY(PI / 2), M4(-3.73, 0.255, z)); under.add(new T.CircleGeometry(0.04, 18).rotateY(-PI / 2), M4(-3.715, 0.255, z)); }
      mirror(chrome, oc, ic); mirror(under, ou, iu);
      brake.add(new T.BoxGeometry(0.02, 0.016, 0.26), M4(-2.60, topY(-2.60, 0) - 0.03, 0, 0, 0, -0.45)); trim.add(new T.BoxGeometry(0.03, 0.022, 0.3), M4(-2.59, topY(-2.59, 0) - 0.038, 0, 0, 0, -0.45));
      for (const [z0, z1, dy] of [[-0.54, 0.03, 0.012], [-0.03, 0.5, 0.02]]) { const path = []; for (let k = 0; k <= 16; k++) { const z = lerp(z0, z1, k / 16), x = -0.54 + 0.09 * (z / 0.66) * (z / 0.66) - 0.03 - dy * 0.6; path.push([x, topY(x, Math.abs(z)) + 0.012 + dy * 0.3, z]); } sweep(trim, path, [[0.009, 0.004], [0.009, -0.004], [-0.004, -0.007], [-0.004, 0.007]], () => [0, 1, 0], false); }
      const ax = -2.45, ay = topY(ax, 0); trim.add(new T.CylinderGeometry(0.014, 0.018, 0.02, 12), M4(ax, ay + 0.006, 0)); trim.add(new T.CylinderGeometry(0.003, 0.0045, 0.34, 6), M4(ax - 0.06, ay + 0.15, 0, 0, 0, 0.35));
    }
    interior(bl);
  }

  // ================================================================ interior ================================================================
  const WHEEL = [-1.26, 0.94, -0.37], EYE_Y = 1.17;
  function interior(bl) {
    const { inter, interWheel, chrome, lamp } = bl;
    const C = (r, g, b) => { inter.col = [r, g, b === undefined ? r : b]; }, box = (x, y, z, sx, sy, sz, rz, ry) => inter.add(new T.BoxGeometry(sx, sy, sz), M4(x, y, z, 0, ry || 0, rz || 0));
    C(0.03); box(-1.8, 0.28, 0, 2.2, 0.03, 1.5); C(0.035); box(-1.5, 0.35, 0, 1.3, 0.12, 0.28);
    // dash: a sweeping upper pad, the floating touch screen in a hood, twin centre vents, lower dash with a contrast stitch line
    C(0.045); slab(inter, [[-0.56, 0.95], [-0.72, 0.975], [-0.88, 0.98], [-0.96, 0.965], [-0.99, 0.93], [-0.98, 0.88], [-0.92, 0.74], [-0.82, 0.57], [-0.66, 0.51], [-0.56, 0.61]], 1.44, 0.02, M4(0, 0, 0));
    C(0.07); box(-0.985, 0.905, 0, 0.008, 0.006, 1.36);
    C(0.02); slab(inter, [[-0.90, 0.99], [-0.98, 1.02], [-1.0, 0.95], [-0.97, 0.90]], 0.30, 0.01, M4(0, 0, 0)); lamp.col = [0.04, 0.09, 0.16]; lamp.add(new T.PlaneGeometry(0.24, 0.13).rotateY(-PI / 2).rotateZ(0.45), M4(-0.987, 0.955, 0));
    for (const z of [-0.07, 0.07]) { chrome.add(new T.TorusGeometry(0.028, 0.004, 6, 20).rotateY(PI / 2), M4(-0.99, 0.86, z)); C(0.015); inter.add(new T.CircleGeometry(0.028, 18).rotateY(-PI / 2), M4(-0.985, 0.86, z)); }
    C(0.025); box(-0.97, 0.78, 0, 0.03, 0.08, 0.22); lamp.col = [0.15, 0.05, 0.02]; for (const z of [-0.06, 0, 0.06]) lamp.add(new T.CircleGeometry(0.012, 12).rotateY(-PI / 2), M4(-0.987, 0.78, z));
    // cluster: hood and a screen behind the wheel (the live needles are the cockpit's)
    C(0.035); slab(inter, [[-0.90, 0.975], [-0.98, 1.012], [-1.06, 1.01], [-1.08, 0.99], [-1.03, 0.965]], 0.40, 0.012, M4(0, 0, WHEEL[2]));
    C(0.01); box(-1.0, 0.93, WHEEL[2], 0.012, 0.08, 0.36); lamp.col = [0.04, 0.06, 0.1]; lamp.add(new T.PlaneGeometry(0.32, 0.07).rotateY(-PI / 2), M4(-1.007, 0.93, WHEEL[2]));
    // console, shifter, armrest
    C(0.035); box(-1.5, 0.47, 0, 0.86, 0.2, 0.24); C(0.02); slab(inter, [[-0.98, 0.60], [-1.06, 0.64], [-1.52, 0.59], [-1.52, 0.55], [-1.04, 0.55]], 0.22, 0.01, M4(0, 0, 0));
    C(0.04); inter.add(new T.CylinderGeometry(0.01, 0.012, 0.1, 10), M4(-1.26, 0.65, 0)); C(0.05); inter.add(new T.SphereGeometry(0.028, 14, 10), M4(-1.26, 0.71, 0, 0, 0, 0, 1, 1.25, 0.9));
    C(0.05); box(-1.84, 0.61, 0, 0.34, 0.06, 0.2);
    for (const z of [-0.37, 0.37]) {
      C(0.045, 0.045, 0.05); slab(inter, [[-1.58, 0.52], [-2.06, 0.51], [-2.08, 0.42], [-1.61, 0.42], [-1.56, 0.46]], 0.46, 0.03, M4(0, 0, z));
      C(0.055, 0.055, 0.06); for (const s of [-1, 1]) slab(inter, [[-1.61, 0.55], [-2.04, 0.56], [-2.06, 0.48], [-1.63, 0.48]], 0.07, 0.025, M4(0, 0, z + s * 0.205));
      C(0.045, 0.045, 0.05); slab(inter, [[-2.02, 0.51], [-2.10, 0.51], [-2.26, 1.08], [-2.18, 1.10]], 0.46, 0.035, M4(0, 0, z));
      C(0.055, 0.055, 0.06); for (const s of [-1, 1]) slab(inter, [[-1.99, 0.57], [-2.09, 0.55], [-2.22, 1.0], [-2.12, 1.02]], 0.075, 0.025, M4(0, 0, z + s * 0.21));
      C(0.045, 0.045, 0.05); slab(inter, [[-2.21, 1.12], [-2.31, 1.11], [-2.33, 1.28], [-2.24, 1.29]], 0.25, 0.03, M4(0, 0, z));
    }
    C(0.045, 0.045, 0.05); slab(inter, [[-2.52, 0.53], [-2.95, 0.51], [-2.97, 0.41], [-2.54, 0.41]], 1.34, 0.04, M4(0, 0, 0)); slab(inter, [[-2.90, 0.51], [-3.0, 0.51], [-3.10, 0.96], [-3.02, 0.98]], 1.30, 0.04, M4(0, 0, 0));
    C(0.03); box(-3.21, 1.025, 0, 0.22, 0.02, 1.16, 0.08);
    C(0.035); box(-1.44, 1.30, 0, 0.03, 0.065, 0.25); box(-1.47, 1.335, 0, 0.02, 0.04, 0.03); C(0.16, 0.18, 0.2); inter.add(new T.PlaneGeometry(0.23, 0.05).rotateY(-PI / 2), M4(-1.456, 1.30, 0));
    C(0.08); for (const z of [-0.33, 0.33]) box(-1.60, 1.36, z, 0.15, 0.014, 0.28, 0.1);
    const wm = M4(WHEEL[0], WHEEL[1], WHEEL[2], 0, 0, -1.15), wq = new T.Matrix4();
    interWheel.col = [0.02, 0.02, 0.021]; interWheel.add(new T.TorusGeometry(0.18, 0.018, 8, 40).rotateY(PI / 2), wm);
    for (const a of [0, PI, -PI / 2]) { wq.copy(wm).multiply(M4(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1, a, 0, 0)); interWheel.col = [0.1, 0.1, 0.105]; interWheel.add(new T.BoxGeometry(0.016, 0.034, 0.15), wq); }
    wq.copy(wm); interWheel.col = [0.02, 0.02, 0.021]; interWheel.add(new T.CylinderGeometry(0.064, 0.07, 0.04, 24).rotateZ(PI / 2), wq);
  }

  // ================================================================ geometry (built once) ================================================================
  const BODY_KEYS = ['paint', 'under', 'trim', 'gloss', 'chrome', 'glass', 'hlens', 'tlens', 'refl', 'liner', 'inter', 'interWheel', 'house', 'lamp', 'lampN', 'brake', 'mesh'];
  const VC = ['paint', 'inter', 'interWheel', 'lamp', 'lampN', 'house'];
  let CACHE = null;
  function geometry(s) {
    const key = [s.a, s.track].join();
    if (CACHE && CACHE.key === key) return CACHE;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now(), info = {};
    const bl = {}; for (const k of BODY_KEYS) bl[k] = new Bld(VC.includes(k), k === 'mesh');
    BODY.buildSkin(bl, B.dartNoCut ? [] : regions(), info, {
      cabin: (x, y) => x > -3.3 && x < -0.52 && y > 0.3, noLiner: ['glass', 'hlens', 'tlens'],
      lens: { hlens: ['house', (cx) => (cx < 0.7 ? [0, 0, -0.03] : [-0.03, 0, 0]), (cy, cz) => (cz > 0.8 ? [0.6, 0.62, 0.66] : [0.02, 0.022, 0.026])],
        tlens: ['brake', (cx) => (cx > -3.6 ? [0, 0, -0.022] : [0.022, 0, 0]), null] },
    });
    parts(bl);
    const body = {}; for (const k of BODY_KEYS) if (bl[k].i.length) body[k] = bl[k].geo();
    // 225/45 R17 on 7.5J five-spoke alloys; 305 mm front, 264 mm rear discs
    const rim = K.rimSpokes(0.19, 0.89, { n: 5, pair: 1, lat0: 0, lat1: 0, hw0: 0.03, hw1: 0.022, face: [0.8, 0.81, 0.83], flank: [0.45, 0.46, 0.48], dish: 0.016, dep: 0.04 });
    const wheel = [{ tyre: K.tyreGeo(RD, 0.222, 0.222, { seg: 64 }), rim, brake: K.brakeGeo(0.152, 0.222, true, { caliper: [0.06, 0.06, 0.065] }), w: 0.222 },
      { tyre: K.tyreGeo(RD, 0.222, 0.222, { seg: 64 }), rim, brake: K.brakeGeo(0.132, 0.222, false, { caliper: [0.06, 0.06, 0.065] }), w: 0.222 }];
    info.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    CACHE = { key, body, wheel, info };
    return CACHE;
  }

  // ================================================================ materials ================================================================
  function materials(s) {
    const D2 = T.DoubleSide, M = {
      paint: pbr({ color: lin(s.color), metalness: 0.1, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, side: D2, vertexColors: true }, 1.0, K.paintFix),
      under: new T.MeshLambertMaterial({ color: lin(0x0b0b0c), side: D2 }),
      trim: pbr({ color: lin(0x111113), roughness: 0.6, metalness: 0.05, side: D2 }, 0.5),
      gloss: pbr({ color: lin(0x050506), roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, side: D2 }, 1.2),
      chrome: pbr({ color: lin(0xe9ebee), roughness: 0.07, metalness: 1, side: D2 }, 1.25),
      glass: pbr({ color: lin(0x0c1116), roughness: 0.02, metalness: 0, transmission: 0.45, transparent: true }, 1.05),
      hlens: pbr({ color: lin(0xffffff), roughness: 0.02, metalness: 0, transparent: true, opacity: 0.15, depthWrite: false }, 1.4),
      tlens: pbr({ color: lin(0x5a0306), roughness: 0.05, metalness: 0, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.03 }, 1.2),
      refl: pbr({ color: lin(0x8a0a0c), roughness: 0.25, metalness: 0.3 }, 0.8),
      liner: new T.MeshLambertMaterial({ color: lin(0x1b1b1c) }),
      inter: new T.MeshLambertMaterial({ vertexColors: true, side: D2 }),
      house: pbr({ vertexColors: true, roughness: 0.18, metalness: 0.9, side: D2 }, 1.1),
      lamp: new T.MeshBasicMaterial({ vertexColors: true }),
      lampN: new T.MeshBasicMaterial(Object.assign({ vertexColors: true }, K.PO)),
      brake: new T.MeshBasicMaterial({ color: 0x6a0a0a }),
      mesh: pbr({ color: lin(0xffffff), map: K.honeycomb(), roughness: 0.4, metalness: 0.2, side: D2 }, 0.4),
      tyre: pbr({ vertexColors: true, roughness: 0.88, metalness: 0 }, 0.5),
      rim: pbr({ vertexColors: true, roughness: 0.28, metalness: 0.85, side: D2 }, 1.15),
      disc: pbr({ vertexColors: true, roughness: 0.45, metalness: 0.75 }, 0.8),
    };
    return K.finishMaterials(M, s, 'dart', ['paint']);
  }

  function build(s, driver) {
    const G = geometry(s), M = materials(s);
    return K.assemble(s, {
      G, M, driver, yOff: s.R - RD, wheelZ: [0.882, 0.882], noseX: XN, tailX: XT, skipDriver: ['interWheel'], matOf: { interWheel: 'inter' },
      hidden: ['glass'], shadow: ['paint', 'trim', 'gloss'],
      mount: new T.Vector3(WHEEL[0], WHEEL[1], WHEEL[2]), eyeY: EYE_Y, tilt: 0.4, gauges: true,
    });
  }
  B.buildCar = function (s, driver) { return s && s.id === 'dart' ? build(s, driver) : prevBuild(s, driver); };
  B.dartInfo = () => CACHE && CACHE.info; B.dartBody = BODY;
  if (typeof requestIdleCallback === 'function' && window.DriftPhysics) requestIdleCallback(() => {
    const e = DriftPhysics.CARS.find((c) => c.id === 'dart'); if (e && !CACHE) geometry(DriftPhysics.makeCar(e, false).spec);
  }, { timeout: 11000 });
})();
