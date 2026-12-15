/* Bloomfield Drift — Mazda MX-5 Miata ND roadster (2016-2023, soft top closed), Club/Grand Touring style.
   What this file adds: the Miata's high-detail model. It wraps BD.buildCar: spec.id 'miata' gets this model, every other id still goes
   to the builders before it. Public surface (unchanged from cars.js): BD.buildCar(spec, driver) -> { group, wheels[FL,FR,RL,RR],
   steer[L,R], brake (MeshBasicMaterial the game recolours), setLights(on, beams), noseX, tailX, cockpit }; +X forward, +Y up, +Z right,
   origin = CG on the ground. Built with BD.loftKit from car_mazda3.js (which must load first; without it this file does nothing).
   How it is made (shape frame: x forward from the front axle, y up from the ground at static ride, z right, metres; dimensions from
   the spec in physics.js: wheelbase 2.31, track 1.50, length 3.92, width 1.74, height 1.24 top up, 205/45 R17 tyres; overhangs
   0.76 front / 0.85 rear):
   - Body: the loft of car_mazda3.js / car_e300.js (~250 stations x 49 rows per half-section): the long low bonnet sits in a valley
     between the front wings, whose peaks carry the head lamps; the door shoulder rolls over into the cockpit; the rear wings swell
     into round haunches around a short flat deck. Proportions traced over Wikimedia Commons photos used only as reference (an ND RF
     in pure side view, an ND soft top front three-quarter, rear three-quarter and its cabin).
   - The closed soft top is part of the same skin (header, crown, the fabric flanks behind the door glass, the small rear window);
     its cells take a woven black fabric material.
   - Panels and parts: frameless door glass, windscreen in a body-colour frame, slim LED head lamps behind clear lenses (projector,
     LED guides), the wide five-point mouth with its fin grille, round tail lamps with their inner bars, black diffuser, twin
     exhausts on the left, body-colour mirrors and handle, shut lines, wipers, the short mast antenna, blank plate; cabin with the
     body-colour door tops, three-dial binnacle (live tachometer), the free-standing centre screen, round vents with bright rings,
     buckets, roll hoops, mirror; 17-inch ten-spoke gunmetal wheels (4 studs) on 205/45 R17, discs and calipers.
   No logos, badges, lettering or numbers anywhere. Geometry is built once and cached (warmed when the page goes idle); every build
   gets fresh materials. Budget ~130k triangles, ~30 meshes. Materials are named 'miata.<part>'. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {}), K = B.loftKit;
  if (!T || !K || typeof B.buildCar !== 'function') return;      // cars.js and car_mazda3.js (the kit) must load first
  const PI = Math.PI, { mono, sd2, sdLine, sstep, lerp, Bld, M4, nrm3, sweep, vPatch, mirror, mark } = K;

  // ================================================================ measured shape ================================================================
  const XN = 0.76, XT = -3.155, XL = 0.69, XLR = -3.06, YN = 0.40, YT = 0.56;
  // centreline faces: a low pointed nose (the mouth under a short bonnet lip), a rounded tail
  const xf = mono([[0.15, 0.56], [0.18, 0.64], [0.22, 0.70], [0.28, 0.735], [0.34, 0.752], [YN, XN], [0.46, 0.755], [0.50, 0.742], [0.535, 0.72], [0.565, XL], [0.58, 0.68], [0.62, 0.66], [0.66, 0.60], [0.70, 0.45], [0.8, 0.0]]);
  const xr = mono([[0.24, -2.98], [0.28, -3.04], [0.33, -3.09], [0.40, -3.13], [0.48, -3.15], [YT, XT], [0.63, -3.15], [0.70, -3.138], [0.76, -3.12], [0.81, -3.095], [0.845, -3.075], [0.862, XLR], [0.90, -3.12], [0.95, -3.16]]);
  const fT = mono([[XN, YN], [0.755, 0.46], [0.742, 0.50], [0.72, 0.535], [XL, 0.565], [0.64, 0.585], [0.55, 0.61], [0.45, 0.632], [0.3, 0.66], [0.1, 0.69], [-0.1, 0.718], [-0.3, 0.745],
    [-0.5, 0.77], [-0.7, 0.795], [-0.80, 0.81], [-0.86, 0.84], [-0.92, 0.882], [-1.0, 0.934], [-1.1, 0.998], [-1.2, 1.06], [-1.28, 1.11], [-1.33, 1.145], [-1.38, 1.175], [-1.46, 1.205],
    [-1.58, 1.226], [-1.72, 1.235], [-1.86, 1.229], [-1.97, 1.212], [-2.07, 1.18], [-2.16, 1.135], [-2.25, 1.075], [-2.33, 1.01], [-2.40, 0.952], [-2.46, 0.918], [-2.54, 0.903],
    [-2.7, 0.896], [-2.86, 0.889], [-2.98, 0.878], [XLR, 0.862], [-3.075, 0.845], [-3.095, 0.81], [-3.12, 0.76], [-3.138, 0.70], [-3.15, 0.63], [XT, YT]]);
  const fB = mono([[XN, YN], [0.752, 0.34], [0.735, 0.28], [0.70, 0.22], [0.64, 0.18], [0.56, 0.15], [0.4, 0.14], [0.0, 0.135], [-2.2, 0.135], [-2.6, 0.15], [-2.85, 0.18],
    [-2.98, 0.24], [-3.04, 0.28], [-3.09, 0.33], [-3.13, 0.40], [-3.15, 0.48], [XT, YT]]);
  // side / top junction: under the head lamps, the wing's outer roll, the door shoulder, the rear wing, the deck lip
  const fyJ = mono([[XL, 0.565], [0.62, 0.57], [0.5, 0.585], [0.35, 0.60], [0.15, 0.615], [0.0, 0.625], [-0.2, 0.64], [-0.45, 0.675], [-0.7, 0.72], [-0.95, 0.765], [-1.3, 0.785],
    [-1.7, 0.795], [-2.0, 0.80], [-2.3, 0.805], [-2.6, 0.81], [-2.85, 0.815], [-2.98, 0.825], [-3.03, 0.84], [XLR, 0.862]]);
  const fzJ = mono([[0.65, 0.74], [0.5, 0.815], [0.3, 0.85], [0.1, 0.862], [-0.2, 0.862], [-0.5, 0.85], [-0.8, 0.835], [-1.2, 0.828], [-1.6, 0.83], [-1.95, 0.845], [-2.25, 0.862],
    [-2.55, 0.867], [-2.8, 0.858], [-2.98, 0.82], [-3.1, 0.74]]);
  // wing peaks (front), belt (cockpit), rear-wing ridge; the rail is the bonnet's edge, the top's edge, the deck's edge
  const fzG = mono([[0.65, 0.62], [0.45, 0.665], [0.2, 0.69], [0.0, 0.70], [-0.3, 0.70], [-0.6, 0.71], [-0.85, 0.74], [-1.2, 0.752], [-1.7, 0.755], [-2.1, 0.75], [-2.4, 0.735],
    [-2.7, 0.72], [-2.95, 0.70], [-3.08, 0.66]]);
  const fyG = mono([[0.65, 0.615], [0.45, 0.685], [0.25, 0.725], [0.05, 0.742], [-0.2, 0.752], [-0.45, 0.772], [-0.7, 0.80], [-0.9, 0.835], [-1.2, 0.845], [-1.7, 0.85], [-2.1, 0.86],
    [-2.4, 0.88], [-2.7, 0.89], [-2.95, 0.885], [-3.08, 0.87]]);
  const fzR = mono([[0.65, 0.40], [0.4, 0.43], [0.1, 0.45], [-0.3, 0.47], [-0.6, 0.50], [-0.86, 0.56], [-1.1, 0.58], [-1.4, 0.575], [-1.8, 0.565], [-2.1, 0.55], [-2.35, 0.53],
    [-2.5, 0.52], [-2.8, 0.52], [-3.05, 0.48]]);
  const fdR = mono([[0.65, 0.02], [0.2, 0.022], [-0.4, 0.02], [-0.7, 0.016], [-0.86, 0.02], [-1.1, 0.03], [-1.4, 0.045], [-1.8, 0.05], [-2.2, 0.04], [-2.45, 0.02], [-2.6, 0.012],
    [-3.05, 0.01]]);
  const fP = mono([[0.65, 2.0], [0.0, 2.2], [-0.86, 2.4], [-1.2, 3.0], [-2.2, 3.0], [-2.5, 2.4], [-3.05, 2.2]]);
  // the door's crisp line (concave below, full above) rising from behind the front wheel into the rear wing
  const fyL = mono([[0.3, 0.57], [-0.4, 0.585], [-0.9, 0.59], [-1.5, 0.60], [-2.0, 0.615], [-2.6, 0.64], [-3.1, 0.65]]);
  const fcL = mono([[-0.25, 0], [-0.55, 1], [-2.0, 1], [-2.35, 0]]);
  const fzM = mono([[0.65, 0.75], [0.45, 0.82], [0.2, 0.855], [0.0, 0.862], [-0.3, 0.855], [-0.7, 0.835], [-1.2, 0.826], [-1.6, 0.83], [-2.0, 0.848], [-2.3, 0.864], [-2.5, 0.8675],
    [-2.75, 0.86], [-2.95, 0.835], [-3.15, 0.78]]);
  const fzS = mono([[0.65, 0.72], [0.4, 0.80], [0.0, 0.81], [-0.5, 0.80], [-1.5, 0.80], [-2.3, 0.81], [-2.7, 0.81], [-3.0, 0.79], [-3.15, 0.75]]);
  const QF = (y, o) => { const t = sstep(0.42, 0.6, y); o[0] = lerp(0.42, 0.55, t); o[1] = lerp(1.6, 0.7, t); o[2] = lerp(0.52, 0.48, t); return o; };
  const QR = (y, o) => { const t = sstep(0.6, 0.85, y); o[0] = lerp(0.32, 0.28, t); o[1] = lerp(2.2, 1.6, t); o[2] = lerp(0.55, 0.5, t); return o; };
  const D = { XN, XT, XL, XLR, xf, xr, fT, fB, fyJ, fzJ, fzG, fyG, fzR, fdR, fP, fyL, fcL, fzM, fzS, QF, QR,
    blendF: [0.36, 0.56], blendR: [-2.98, -2.86], sy: [0.08, 0.20, 0.27, 0.45], sIn: 0.1, sOut: 0.016, creaseOut: 0.008, floorY: 0.26,
    // the wings stand above the bonnet: no G / R clamps ahead of the windscreen
    free: (x) => x > -0.82, bow: 0.008,
    rj: (x) => x > 0.45 ? 0.01 : x < -2.95 ? 0.008 : x > -0.75 ? 0.03 : 0.04, rb: () => 0.028, botK: 0.02, botW: 0.8, KF: 0.06, KR: 0.09,
    h: (x) => x > 0.66 ? 0.003 : x > 0.5 ? 0.006 : x > 0.3 ? 0.012 : x > -2.9 ? 0.024 : x > -3.05 ? 0.008 : 0.003, tipF: 0.0002, tipR: 0.0002, ao: [0.1, 0.45] };
  const E = K.body(D), { sideZ, topY, faceX, rearX, gradR } = E;
  // x of the skin at (z, y) near the tail (the side, clipped by the rear face): sideZ grows with x there
  const skinX = (z, y) => { let a = XT, b = XT + 0.45; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (sideZ(m, y) < z) a = m; else b = m; } return (a + b) / 2; };
  B.miataBody = E;

  // ---- outlines (side view x, y; front / rear view z, y; right side) ----
  const arch = (cx, r, x0, x1) => { const o = []; for (let k = 0; k <= 32; k++) { const a = PI * (0.04 + 0.92 * k / 32); o.push([cx + Math.cos(a) * r, 0.308 + Math.sin(a) * r]); } o.unshift([x1, 0.24]); o.push([x0, 0.24]); o.push([x0, -0.3]); o.push([x1, -0.3]); return o; };
  const OL = {
    archF: arch(0, 0.338, -0.345, 0.345), archR: arch(-2.31, 0.342, -2.66, -1.96),
    // frameless door glass: A-pillar, the top's edge, the rear edge, the belt
    dlo: [[-0.89, 0.85], [-0.97, 0.905], [-1.06, 0.968], [-1.15, 1.03], [-1.24, 1.088], [-1.31, 1.13], [-1.38, 1.158], [-1.5, 1.178], [-1.65, 1.188], [-1.8, 1.186], [-1.9, 1.17],
      [-1.97, 1.13], [-2.0, 1.06], [-2.01, 0.96], [-2.01, 0.87], [-1.9, 0.858], [-1.6, 0.852], [-1.3, 0.85], [-1.0, 0.85]],
    head: [[0.39, 0.566], [0.5, 0.59], [0.6, 0.611], [0.7, 0.628], [0.77, 0.64], [0.815, 0.637], [0.838, 0.615], [0.83, 0.588], [0.78, 0.572], [0.68, 0.56], [0.58, 0.548], [0.48, 0.538], [0.41, 0.54]],
    mouth: [[0.5, 0.43], [0.3, 0.445], [0, 0.45], [-0.3, 0.445], [-0.5, 0.43], [-0.575, 0.40], [-0.585, 0.34], [-0.55, 0.27], [-0.46, 0.225], [-0.25, 0.205], [0, 0.20],
      [0.25, 0.205], [0.46, 0.225], [0.55, 0.27], [0.585, 0.34], [0.575, 0.40]],
    tail: [[0.37, 0.765], [0.48, 0.772], [0.585, 0.79], [0.62, 0.81], [0.66, 0.818], [0.70, 0.812], [0.73, 0.792], [0.74, 0.765], [0.73, 0.738], [0.70, 0.718], [0.66, 0.712], [0.62, 0.718],
      [0.585, 0.735], [0.48, 0.748], [0.37, 0.752]],
  };
  const TAIL = [0.66, 0.765, 0.048];       // round tail lamp centre (z, y) and ring radius
  function regions() {
    const R = [], fld = (f, cut = true) => ({ f, cut }), reg = (m, p, box, ...c) => R.push({ m, p, box, c: c.map((q) => (q.f ? [q, 1] : q)), fine: m === 'hlens' || m === 'tlens' });
    for (const a of [OL.archF, OL.archR]) { const g = sd2(a); reg(null, 9, [-2.8, 0.4, -0.1, 0.72, 0.5, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.6 - z, false)); }
    // door glass with a black seal; the soft top everywhere above the belt from the header back to the deck; its rear window
    const dl = sd2(OL.dlo), dlo = fld((x, y) => dl(x, y)), dlo1 = fld((x, y) => dl(x, y) + 0.008), zs = fld((x, y, z) => 0.5 - z, false), bx = [-2.05, -0.85, 0.84, 1.2, 0.45, 1.0];
    reg('gloss', 6, bx, dlo, zs); reg('glass', 7, bx, dlo1, zs);
    const xtp = (z) => -1.305 - 0.03 * (z / 0.55) ** 2, xb = (z) => -0.862 + 0.045 * (z / 0.6) ** 2, deck = (z) => -2.43 - 0.06 * (z / 0.55) ** 2;
    reg('top', 4, [-2.6, -1.2, 0.84, 1.3, 0, 1.0], fld((x, y, z) => x - xtp(z)), fld((x, y, z) => deck(z) - x), fld((x, y) => 0.858 - y));
    reg('glass', 5, [-2.45, -2.05, 0.9, 1.25, 0, 0.45], fld((x, y, z) => z - 0.36 + 0.4 * (y - 1.1) * 0), fld((x) => x + 2.08), fld((x) => -2.36 - x), fld((x, y) => 0.98 - y, false));
    reg('gloss', 4.5, [-2.45, -2.05, 0.9, 1.25, 0, 0.45], fld((x, y, z) => z - 0.385), fld((x) => x + 2.06), fld((x) => -2.38 - x), fld((x, y) => 0.96 - y, false));
    // windscreen (frit border) in the body-colour frame, the cowl
    const up = fld((x, y) => 0.83 - y, false), wB = fld((x, y, z) => x - xb(z)), wT = fld((x, y, z) => xtp(z) + 0.035 - x), wS = fld((x, y, z) => z - fzR(x) + 0.045);
    const wB2 = fld((x, y, z) => x - xb(z) + 0.025), wT2 = fld((x, y, z) => xtp(z) + 0.07 - x), wS2 = fld((x, y, z) => z - fzR(x) + 0.07), wbx = [-1.4, -0.8, 0.83, 1.2, 0, 0.7];
    reg('gloss', 4, wbx, wB, wT, wS, up); reg('glass', 5, wbx, wB2, wT2, wS2, up);
    reg('trim', 4, [-0.9, -0.75, 0.79, 0.9, 0, 0.62], fld((x, y, z) => x - (-0.80 + 0.04 * (z / 0.6) ** 2)), [wB, -1], fld((x, y, z) => z - 0.58, false));
    // lamps, mouth (front view); tail lamps (rear view)
    const fv = (poly, xmin) => { const g = sd2(poly); return [fld((x, y, z) => g(z, y)), fld((x) => xmin - x, false)]; };
    reg('hlens', 6, [0.25, 0.85, 0.53, 0.65, 0.38, 0.88], ...fv(OL.head, 0.3));
    reg(null, 6, [0.5, 0.85, 0.18, 0.47, 0, 0.6], ...fv(OL.mouth, 0.55));
    reg('trim', 5, [0.45, 0.85, 0.12, 0.2, 0, 0.75], fld((x, y, z) => y - 0.178 - 0.02 * (z / 0.7) ** 2), fld((x) => 0.45 - x, false));
    // black diffuser across the bottom of the rear bumper; black sills
    reg('trim', 5, [-3.2, -2.85, 0.12, 0.36, 0, 0.9], fld((x, y, z) => y - 0.33 + 0.05 * sstep(0.4, 0.8, z)), fld((x) => x + 2.88, false));
    return R;
  }

  // ================================================================ parts ================================================================
  const dens = (pts, n) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n; o.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]); } o.push(pts[pts.length - 1]); return o; };
  const TB = [5, 0.16, 0.1], archArc = (poly) => poly.filter((q) => q[1] > 0.25 && q[1] < 0.9);
  function parts(bl) {
    const { paint, trim, gloss, chrome, house, lamp, lampN, brake, under, plate, mesh, refl } = bl;
    // ---- wheel wells ----
    for (const poly of [OL.archF, OL.archR]) {
      const arc = archArc(poly), cx = (arc[0][0] + arc[arc.length - 1][0]) / 2, cy = 0.31, [o, io] = mark(under), [o2, io2] = mark(paint);
      const path = arc.map((q) => [q[0], q[1], sideZ(q[0], q[1])]);
      for (const [b, z0, z1] of [[paint, 0, 0.02], [under, 0.018, 0.3]]) {
        const s0 = b.p.length / 3;
        for (const q of path) { const nx = cx - q[0], ny = cy - q[1], l = Math.hypot(nx, ny); if (b.c) b.col = [0.7, 0.7, 0.7]; b.v(q[0], q[1], q[2] - z0, nx / l, ny / l, 0); b.v(q[0], q[1], Math.min(q[2] - z1, 0.58), nx / l, ny / l, 0); }
        for (let i = 0; i < path.length - 1; i++) { const A = s0 + i * 2; b.tri(A, A + 2, A + 3); b.tri(A, A + 3, A + 1); }
      }
      const s0 = under.p.length / 3; under.v(cx, 0.31, 0.58, 0, 0, 1); for (const q of arc) under.v(q[0], q[1], 0.58, 0, 0, 1); for (let i = 1; i < arc.length; i++) under.tri(s0, s0 + i, s0 + i + 1);
      mirror(under, o, io); mirror(paint, o2, io2);
    }
    // ---- mouth: gloss black throat, horizontal fins over a dark mesh; small corner slots ----
    { const loop = [], g = OL.mouth; for (let k = 0; k < g.length; k++) { const A = g[k], C = g[(k + 1) % g.length]; for (let t = 0; t < 1; t += 0.2) { const z = lerp(A[0], C[0], t), y = lerp(A[1], C[1], t); loop.push([faceX(z, y) + 0.002, y, z]); } }
      sweep(gloss, loop, [[0.002, 0.001], [-0.06, 0.001], [-0.06, -0.001], [0.002, -0.001]], () => [1, 0, 0], true);
      vPatch(mesh, OL.mouth, (z, y) => faceX(z, y) - 0.055, 1, 0.02, 0.02, 30);
      const sd = sd2(OL.mouth), [o, io] = mark(gloss);
      for (let y = 0.235; y < 0.44; y += 0.034) { let za = 1, zb = 0; for (let z = 0; z < 0.6; z += 0.004) if (sd(z, y) < -0.012) { za = Math.min(za, z); zb = Math.max(zb, z); } if (zb <= za) continue; const path = []; for (let i = 0; i <= 14; i++) { const z = lerp(0, zb, i / 14); path.push([faceX(z, y) - 0.03, y, z]); } sweep(gloss, path, [[0.016, 0.004], [0.018, 0], [0.016, -0.004], [-0.016, -0.003], [-0.016, 0.003]], () => [1, 0, 0], false); }
      mirror(gloss, o, io); }
    // ---- head lamps: dark housing behind the clear lens, LED projector, two LED guides, amber marker ----
    { const [oh, ih] = mark(house), [ol, il] = mark(lamp), [on, inn] = mark(lampN), [oc, ic] = mark(chrome);
      const pz = 0.70, py = 0.598, px = faceX(pz, py) - 0.028;
      house.col = [0.02, 0.022, 0.03]; house.add(new T.SphereGeometry(0.022, 18, 10, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2), M4(px, py, pz));
      chrome.add(new T.TorusGeometry(0.028, 0.0035, 6, 28).rotateY(PI / 2), M4(px + 0.004, py, pz)); house.col = [0.45, 0.47, 0.5]; house.add(new T.CylinderGeometry(0.033, 0.036, 0.02, 28, 1, true).rotateZ(PI / 2), M4(px - 0.008, py, pz));
      lampN.col = [1, 0.97, 0.9]; lampN.add(new T.CircleGeometry(0.017, 20).rotateY(PI / 2), M4(px + 0.024, py, pz));
      const led = (pts, dz, r) => { const c = new T.CatmullRomCurve3(pts.map((q) => { const x = faceX(q[0], q[1]) - 0.008 - dz; return new T.Vector3(x, q[1], Math.min(q[0], sideZ(x, q[1]) - 0.009)); })); lamp.col = [0.94, 0.97, 1]; lamp.add(new T.TubeGeometry(c, 40, r, 6, false), new T.Matrix4()); };
      led([[0.43, 0.556], [0.52, 0.571], [0.62, 0.59], [0.72, 0.607], [0.79, 0.619], [0.818, 0.612]], 0, 0.0028);
      led([[0.47, 0.556], [0.56, 0.564], [0.64, 0.576]], 0.004, 0.0024);
      lampN.col = [4.5, 2.1, 0.25]; { const mz = 0.815, my = 0.596, mx = faceX(mz, my) - 0.01; lampN.add(new T.BoxGeometry(0.03, 0.01, 0.004), M4(mx, my, Math.min(mz, sideZ(mx, my) - 0.01), 0, -1.0, 0)); }
      mirror(house, oh, ih); mirror(lamp, ol, il); mirror(lampN, on, inn); mirror(chrome, oc, ic); }
    // ---- tail lamps: a round unit standing a little proud of the wing (dark body, outer ring brake, inner ring tail, red domed lens,
    //      bright bezel), the bar running in along the lid; reverse lamp in the bumper ----
    { const [on, inn] = mark(lampN), [ob, ib] = mark(brake), [oh, ih] = mark(house), [oc, ic] = mark(chrome), [ot, it] = mark(bl.tlens);
      const [cz, cy, r] = TAIL, X = (z, y, d) => skinX(z, y) + d;
      const disc = (b, rr, d, dome, seg) => { const s0 = b.p.length / 3; b.v(X(cz, cy, d + dome), cy, cz, -1, 0, 0); for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * PI, z = cz + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; b.v(X(z, y, d), y, z, -1, 0, 0); if (b.uv) b.uv.push(0, 0); if (k) b.tri(s0, s0 + k + 1, s0 + k); } if (b.uv) b.uv.push(0, 0); };
      house.col = [0.05, 0.015, 0.015]; disc(house, r * 1.12, -0.002, -0.004, 36);
      const ring = (rr, b, d, tr) => { const pts = []; for (let k = 0; k <= 40; k++) { const a = k / 40 * 2 * PI, z = cz + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; pts.push(new T.Vector3(X(z, y, d), y, z)); } b.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 48, tr, 6, true), new T.Matrix4()); };
      ring(r * 0.8, brake, -0.007, 0.0055); lampN.col = TB; ring(r * 0.4, lampN, -0.008, 0.0045); ring(r * 1.12, chrome, -0.004, 0.0035);
      { const n = nrm3(gradR(cy, cz, [0, 0, 0])), ry = Math.atan2(n[2], -n[0]), m = M4(X(cz, cy, -0.0045), cy, cz, 0, ry, 0); lampN.col = [2.2, 0.07, 0.05]; lampN.add(new T.RingGeometry(r * 0.18, r * 0.62, 32).rotateY(-PI / 2), m); brake.add(new T.RingGeometry(r * 0.7, r * 0.9, 32).rotateY(-PI / 2), m); }
      disc(bl.tlens, r * 1.1, -0.006, -0.008, 36);
      lampN.col = TB; { const path = []; for (let i = 0; i <= 12; i++) { const z = lerp(0.40, 0.61, i / 12), y = lerp(0.756, 0.762, i / 12); path.push([X(z, y, -0.003), y, z]); } sweep(lampN, path, [[0.003, 0.004], [0.003, -0.004], [-0.002, -0.004], [-0.002, 0.004]], () => [-1, 0, 0], false);
        sweep(house, path.map((q) => [q[0] + 0.0025, q[1], q[2]]), [[0.002, 0.009], [0.002, -0.009], [-0.002, -0.009], [-0.002, 0.009]], () => [-1, 0, 0], false, [0.05, 0.015, 0.015]); }
      lampN.col = [0.5, 0.5, 0.5]; lampN.add(new T.BoxGeometry(0.006, 0.02, 0.06), M4(rearX(0.55, 0.36) - 0.001, 0.36, 0.55));
      mirror(lampN, on, inn); mirror(brake, ob, ib); mirror(house, oh, ih); mirror(chrome, oc, ic); mirror(bl.tlens, ot, it); }
    // ---- rear: twin exhausts on the left, blank plate on the bumper, plate lamps, red reflectors ----
    { const [orf, irf] = mark(refl);
      for (const ez of [-0.47, -0.36]) { const ey = 0.24, ex = rearX(-ez, ey); chrome.add(new T.CylinderGeometry(0.032, 0.03, 0.08, 24, 1, true).rotateZ(PI / 2), M4(ex - 0.01, ey, ez)); under.add(new T.CircleGeometry(0.029, 20).rotateY(-PI / 2), M4(ex + 0.012, ey, ez)); chrome.add(new T.TorusGeometry(0.031, 0.003, 6, 24).rotateY(PI / 2), M4(ex - 0.05, ey, ez)); }
      vPatch(refl, [[0.62, 0.40], [0.74, 0.392], [0.74, 0.378], [0.62, 0.386]], (z, y) => rearX(z, y) - 0.002, -1, 0.02, 0.0, 1); mirror(refl, orf, irf);
      const P = (z, y) => [rearX(z, y) - 0.005, y, z], s1 = plate.p.length / 3;
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 6; i++) { const z = lerp(-0.1525, 0.1525, i / 6), y = lerp(0.40, 0.552, j / 4), q = P(z, y), n = nrm3(gradR(y, z, [0, 0, 0])); plate.v(q[0], q[1], q[2], n[0], n[1], n[2]); }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = s1 + j * 7 + i; plate.tri(a, a + 1, a + 8); plate.tri(a, a + 8, a + 7); }
      for (const z of [-0.09, 0.09]) { lampN.col = [1, 0.95, 0.85]; lampN.add(new T.BoxGeometry(0.004, 0.006, 0.03), M4(rearX(z, 0.565) - 0.002, 0.565, z)); }
      // third brake lamp on the deck lid's trailing edge
      const bp = []; for (let k = 0; k <= 10; k++) { const z = lerp(-0.12, 0.12, k / 10), x = -3.045; bp.push([x, topY(x, Math.abs(z)) + 0.004, z]); } sweep(brake, bp, [[0.003, 0.004], [-0.003, 0.004], [-0.003, -0.004], [0.003, -0.004]], () => [0, 1, 0], false); }
    // ---- door mirrors: body-colour caps on a black base, indicator strip ----
    { const [op, ip] = mark(paint), [ot, it] = mark(trim), [oc, ic] = mark(chrome), [oh, ih] = mark(house), cx = -1.0, cy = 0.93, cz = 0.865, m = M4(cx, cy, cz, 0, 0.06, 0.04, 0.085, 0.055, 0.092);
      paint.col = [1, 1, 1]; paint.add(new T.SphereGeometry(1, 28, 10, 0, 2 * PI, 0, 0.58 * PI), m); trim.add(new T.SphereGeometry(1, 28, 8, 0, 2 * PI, 0.58 * PI, 0.42 * PI), m);
      chrome.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.064, cy + 0.003, cz + 0.004, 0, 0.06, 0.04, 1, 0.04, 0.072));
      trim.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.062, cy + 0.003, cz + 0.004, 0, 0.06, 0.04, 1, 0.046, 0.08));
      const ip2 = []; for (let k = 0; k <= 14; k++) { const a = -0.1 + k / 14 * 1.6; ip2.push([cx + 0.085 * Math.cos(a) * 0.98, cy - 0.008 - 0.005 * Math.sin(a), cz + 0.092 * Math.sin(a) * 0.98]); }
      sweep(house, ip2, [[0.0025, 0.0025], [0.0025, -0.0025], [-0.0025, -0.0025], [-0.0025, 0.0025]], () => [0, 1, 0], false, [0.85, 0.62, 0.35]);
      trim.add(new T.BoxGeometry(0.11, 0.04, 0.09), M4(-0.96, 0.885, 0.775, 0, 0, 0.12));
      mirror(paint, op, ip); mirror(trim, ot, it); mirror(chrome, oc, ic); mirror(house, oh, ih); }
    // ---- door handle (body colour) near the rear of the door, over a dark recess ----
    { const [op, ip] = mark(paint), [ou, iu] = mark(under);
      const x0 = -1.86, x1 = -1.71, yh = 0.762, g = []; for (let k = 0; k <= 12; k++) { const x = lerp(x0, x1, k / 12), w = Math.sin(PI * (0.04 + 0.92 * k / 12)); g.push([x, yh, sideZ(x, yh) + 0.004 + 0.008 * w]); }
      sweep(paint, g, [[0.01, 0.004], [0.006, 0.01], [-0.004, 0.011], [-0.007, 0], [-0.004, -0.011], [0.006, -0.01]], () => [0, 0, 1], false, [1, 1, 1]);
      const cx = (x0 + x1) / 2, s0 = under.p.length / 3; under.v(cx, yh - 0.002, sideZ(cx, yh - 0.002) + 0.0012, 0, 0, 1);
      for (let k = 0; k <= 24; k++) { const a = k / 24 * 2 * PI, x = cx + Math.cos(a) * 0.08, y = yh - 0.002 + Math.sin(a) * 0.02; under.v(x, y, sideZ(x, y) + 0.0012, 0, 0, 1); if (k) under.tri(s0, s0 + k, s0 + k + 1); }
      mirror(paint, op, ip); mirror(under, ou, iu); }
    // ---- shut lines ----
    { const [ou, iu] = mark(under), W2 = 0.0017;
      const line = (pts, P, nrmOf) => sweep(under, pts.map(P), [[0.0015, W2], [0.0015, -W2], [0, -W2], [0, W2]], nrmOf, false);
      const sideP = (q) => [q[0], q[1], sideZ(q[0], q[1])], sideN = () => [0, 0, 1];
      line(dens([[-0.86, 0.84], [-0.835, 0.75], [-0.82, 0.62], [-0.82, 0.48], [-0.83, 0.34], [-0.84, 0.25]], 3), sideP, sideN);
      line(dens([[-2.02, 0.845], [-2.0, 0.74], [-1.99, 0.6], [-1.985, 0.45], [-1.98, 0.32], [-1.97, 0.25]], 3), sideP, sideN);
      line(dens([[-0.84, 0.25], [-1.4, 0.245], [-1.97, 0.25]], 5), sideP, sideN);
      line(dens([[0.36, 0.60], [0.355, 0.52], [0.35, 0.44]], 3), sideP, sideN);
      line(dens([[-2.72, 0.47], [-2.85, 0.49], [-2.97, 0.51]], 3), sideP, sideN);
      const topP = (q) => [q[0], topY(q[0], q[1]) + 0.0005, q[1]], upN = () => [0, 1, 0];
      line(dens([[-0.78, 0.53], [-0.5, 0.50], [-0.2, 0.47], [0.1, 0.455], [0.4, 0.44], [0.6, 0.42]], 6), topP, upN);
      line(dens([[-2.49, 0.0], [-2.495, 0.25], [-2.51, 0.45], [-2.56, 0.57], [-2.7, 0.62], [-2.9, 0.62], [-3.0, 0.6]], 4), topP, upN);
      const rearP = (q) => [rearX(q[0], q[1]) - 0.0005, q[1], q[0]], backN = () => [-1, 0, 0];
      line(dens([[0.6, 0.84], [0.58, 0.72], [0.5, 0.67], [0.3, 0.655], [0, 0.65]], 4), rearP, backN);
      mirror(under, ou, iu);
      // fuel door, right rear wing
      line(dens([[-2.62, 0.70], [-2.62, 0.77], [-2.64, 0.785], [-2.75, 0.785], [-2.77, 0.77], [-2.77, 0.70], [-2.75, 0.685], [-2.64, 0.685], [-2.62, 0.70]], 2), sideP, sideN); }
    // ---- wipers, mast antenna on the left rear wing ----
    { for (const [z0, z1, dy] of [[-0.56, 0.02, 0.01], [-0.02, 0.46, 0.016]]) { const path = []; for (let k = 0; k <= 16; k++) { const z = lerp(z0, z1, k / 16), x = -0.862 + 0.045 * (z / 0.6) ** 2 - 0.035 - dy * 0.5; path.push([x, topY(x, Math.abs(z)) + 0.01 + dy * 0.3, z]); } sweep(trim, path, [[0.008, 0.0035], [0.008, -0.0035], [-0.0035, -0.006], [-0.0035, 0.006]], () => [0, 1, 0], false); }
      const ax = -2.55, az = -0.72, ay = topY(ax, 0.72); trim.add(new T.CylinderGeometry(0.0022, 0.003, 0.34, 6), M4(ax - 0.06, ay + 0.165, az, 0, 0, 0.35)); trim.add(new T.CylinderGeometry(0.012, 0.014, 0.02, 12), M4(ax, ay + 0.005, az)); }
  }

  // ================================================================ cabin ================================================================
  // driver (left-hand drive) at z = -0.30; the cockpit view's eye sits 0.58 m behind the wheel centre at 0.99 m
  const WHEEL = [-1.27, 0.735, -0.30];
  function cabin(bl) {
    const { inter, interWheel, chrome, screen, lamp, paint } = bl;
    const C = (k, r, g, b) => { inter.col = [k * (r || 1), k * (g || 1), k * (b || 1.04)]; };
    const box = (x, y, z, sx, sy, sz, rz, ry) => inter.add(new T.BoxGeometry(sx, sy, sz), M4(x, y, z, 0, ry || 0, rz || 0));
    const rbox = (b, x, y, z, sx, sy, sz, r, rz, ry) => { const sh = new T.Shape(), a = sx / 2 - r, c = sy / 2 - r; sh.moveTo(-a, -sy / 2); sh.lineTo(a, -sy / 2); sh.quadraticCurveTo(sx / 2, -sy / 2, sx / 2, -c); sh.lineTo(sx / 2, c); sh.quadraticCurveTo(sx / 2, sy / 2, a, sy / 2); sh.lineTo(-a, sy / 2); sh.quadraticCurveTo(-sx / 2, sy / 2, -sx / 2, c); sh.lineTo(-sx / 2, -c); sh.quadraticCurveTo(-sx / 2, -sy / 2, -a, -sy / 2);
      const g = new T.ExtrudeGeometry(sh, { depth: sz - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.9, bevelSegments: 3, curveSegments: 4 }); g.translate(0, 0, -(sz - 2 * r) / 2); b.add(g, M4(x, y, z, 0, ry || 0, rz || 0)); };
    C(0.025); box(-1.65, 0.2, 0, 1.6, 0.03, 1.3); box(-1.45, 0.3, 0, 1.2, 0.18, 0.3);
    // dash: side profile extruded across; the binnacle hood on the driver's side
    { const sh = new T.Shape(); sh.moveTo(-0.84, 0.80); sh.quadraticCurveTo(-0.98, 0.83, -1.07, 0.83); sh.quadraticCurveTo(-1.12, 0.825, -1.13, 0.79); sh.lineTo(-1.13, 0.72);
      sh.quadraticCurveTo(-1.12, 0.65, -1.05, 0.6); sh.lineTo(-0.95, 0.4); sh.lineTo(-0.84, 0.36); sh.lineTo(-0.84, 0.80);
      C(0.03); const g = new T.ExtrudeGeometry(sh, { depth: 1.3, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -0.65); inter.add(g, new T.Matrix4());
      C(0.012); box(-1.115, 0.835, -0.30, 0.03, 0.12, 0.34, -0.14);
      const hd = new T.Shape(); hd.moveTo(-1.02, 0.83); hd.quadraticCurveTo(-1.07, 0.92, -1.16, 0.895); hd.lineTo(-1.145, 0.865); hd.quadraticCurveTo(-1.08, 0.885, -1.06, 0.82); hd.lineTo(-1.02, 0.83);
      C(0.03); const hg = new T.ExtrudeGeometry(hd, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 8 }); hg.translate(0, 0, -0.18); inter.add(hg, M4(0, 0, -0.30)); }
    // three dials: big tachometer in the middle (live needle), speedometer left, screen right
    { const tilt = -0.14, dx = -1.132;
      for (const [dz, r, kind] of [[0, 0.052, 2], [-0.105, 0.042, 1], [0.105, 0.042, 0]]) {
        const z = -0.30 + dz, y = 0.835, m = M4(dx, y, z, 0, 0, tilt); chrome.add(new T.TorusGeometry(r + 0.003, 0.0025, 6, 36).rotateY(PI / 2), m);
        if (kind) { C(0.008); inter.add(new T.CircleGeometry(r, 36).rotateY(-PI / 2), M4(dx - 0.002, y, z, 0, 0, tilt)); lamp.col = [0.8, 0.82, 0.85];
          for (let k = 0; k <= 16; k++) { const a = -2.2 + k * 4.4 / 16, rr = r * 0.86; lamp.add(new T.BoxGeometry(0.001, k % 2 ? 0.003 : 0.007, 0.0016), new T.Matrix4().copy(m).multiply(M4(-0.003, Math.cos(a) * rr, Math.sin(a) * rr, -a, 0, 0))); }
          if (kind === 2) { lamp.col = [0.9, 0.15, 0.1]; for (let k = 13; k <= 16; k++) { const a = -2.2 + k * 4.4 / 16, rr = r * 0.78; lamp.add(new T.BoxGeometry(0.001, 0.006, 0.004), new T.Matrix4().copy(m).multiply(M4(-0.003, Math.cos(a) * rr, Math.sin(a) * rr, -a, 0, 0))); } }
          C(0.1); inter.add(new T.CylinderGeometry(0.006, 0.006, 0.004, 12).rotateZ(PI / 2), new T.Matrix4().copy(m).multiply(M4(-0.006, 0, 0)));
        } else screen.add(new T.CircleGeometry(r, 32).rotateY(-PI / 2), M4(dx - 0.002, y, z, 0, 0, tilt));
      } }
    // free-standing 7 in centre screen, climate knobs, round vents with bright rings (two in the middle, one at each end)
    { const sm = M4(-1.0, 0.905, 0.0, 0, 0, -0.2); C(0.02); inter.add(new T.BoxGeometry(0.025, 0.105, 0.19), sm); screen.add(new T.BoxGeometry(0.004, 0.09, 0.175), new T.Matrix4().copy(sm).multiply(M4(-0.014, 0, 0)));
      lamp.col = [0.03, 0.06, 0.1]; lamp.add(new T.PlaneGeometry(0.08, 0.06).rotateY(-PI / 2), new T.Matrix4().copy(sm).multiply(M4(-0.017, 0, -0.04)));
      C(0.02); box(-0.99, 0.84, 0, 0.04, 0.04, 0.05);
      for (const [z, y, r] of [[-0.13, 0.745, 0.034], [0.13, 0.745, 0.034], [0.57, 0.77, 0.037], [-0.56, 0.77, 0.037]]) {
        const x = -1.125; chrome.add(new T.TorusGeometry(r, 0.006, 8, 28).rotateY(PI / 2), M4(x, y, z)); C(0.01); inter.add(new T.CircleGeometry(r, 24).rotateY(-PI / 2), M4(x + 0.006, y, z));
        C(0.06); for (let k = 0; k < 5; k++) inter.add(new T.BoxGeometry(0.003, 0.004, r * 1.8), M4(x + 0.002, y, z, k * PI / 5, 0, 0)); C(0.12); inter.add(new T.CylinderGeometry(0.008, 0.008, 0.01, 10).rotateZ(PI / 2), M4(x - 0.002, y, z));
      }
      for (const z of [-0.08, 0, 0.08]) chrome.add(new T.CylinderGeometry(0.021, 0.021, 0.022, 24).rotateZ(PI / 2), M4(-1.09, 0.665, z, 0, 0, -0.4)); }
    // centre tunnel and console: the short shifter, the commander knob, cup holders behind; door panels with body-colour tops
    { C(0.03); rbox(inter, -1.55, 0.42, 0, 0.75, 0.24, 0.26, 0.03); C(0.045); rbox(inter, -1.88, 0.56, 0, 0.26, 0.05, 0.22, 0.02);
      C(0.02); inter.add(new T.CylinderGeometry(0.009, 0.011, 0.1, 10), M4(-1.42, 0.58, 0, 0, 0, 0.1)); C(0.04); inter.add(new T.SphereGeometry(0.028, 16, 12), M4(-1.425, 0.64, 0));
      chrome.add(new T.TorusGeometry(0.06, 0.006, 8, 28).rotateX(PI / 2), M4(-1.42, 0.545, 0)); chrome.add(new T.CylinderGeometry(0.026, 0.028, 0.02, 24), M4(-1.66, 0.545, 0));
      for (const s of [-1, 1]) {
        paint.col = [0.9, 0.9, 0.9]; rbox(paint, -1.42, 0.835, s * 0.735, 0.95, 0.03, 0.1, 0.012);
        C(0.03); box(-1.42, 0.68, s * 0.735, 0.9, 0.06, 0.07); C(0.15); box(-1.2, 0.74, s * 0.725, 0.1, 0.018, 0.02); C(0.025); box(-1.42, 0.5, s * 0.755, 1.0, 0.3, 0.03);
      } }
    // buckets, roll hoops and the bulkhead behind them, rear-view mirror on the windscreen
    { const seat = (z) => {
        C(0.03); rbox(inter, -1.80, 0.30, z, 0.5, 0.1, 0.46, 0.04, 0.06); C(0.026); for (const s of [-1, 1]) rbox(inter, -1.80, 0.35, z + s * 0.19, 0.44, 0.06, 0.08, 0.025, 0.06);
        C(0.03); rbox(inter, -2.08, 0.66, z, 0.1, 0.62, 0.46, 0.04, 0.22); C(0.026); for (const s of [-1, 1]) rbox(inter, -2.05, 0.62, z + s * 0.19, 0.12, 0.48, 0.08, 0.03, 0.22);
        C(0.034); rbox(inter, -2.17, 1.03, z, 0.09, 0.2, 0.26, 0.04, 0.18); C(0.012); box(-2.2, 1.05, z - 0.0, 0.02, 0.06, 0.1, 0.18); };
      seat(-0.30); seat(0.30);
      C(0.02); box(-2.25, 0.62, 0, 0.04, 0.7, 1.3); for (const z of [-0.3, 0.3]) { C(0.03); inter.add(new T.TorusGeometry(0.17, 0.018, 8, 24, PI).rotateY(PI / 2), M4(-2.27, 0.92, z)); }
      C(0.03); box(-1.22, 1.07, 0, 0.025, 0.055, 0.22); box(-1.24, 1.11, 0, 0.02, 0.05, 0.02, 0.5); }
    // steering wheel for builds without the articulated cockpit wheel
    { const wm = M4(WHEEL[0], WHEEL[1], WHEEL[2], 0, 0, -(PI / 2 - 0.42)), wq = new T.Matrix4();
      interWheel.col = [0.018, 0.018, 0.019]; interWheel.add(new T.TorusGeometry(0.183, 0.018, 8, 40).rotateY(PI / 2), wm);
      for (const a of [0, PI, -PI / 2]) { wq.copy(wm).multiply(M4(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1, a, 0, 0)); interWheel.col = [0.12, 0.12, 0.125]; interWheel.add(new T.BoxGeometry(0.016, 0.032, 0.15), wq); }
      wq.copy(wm); interWheel.col = [0.021, 0.021, 0.022]; interWheel.add(new T.CylinderGeometry(0.06, 0.066, 0.04, 24).rotateZ(PI / 2), wq); }
    C(0.025); box(-1.17, 0.72, -0.30, 0.16, 0.07, 0.09, -0.5);
  }

  // ================================================================ geometry (built once) ================================================================
  const BODY_KEYS = ['paint', 'under', 'trim', 'gloss', 'chrome', 'glass', 'top', 'hlens', 'tlens', 'refl', 'liner', 'inter', 'interWheel', 'house', 'lamp', 'lampN', 'brake', 'plate', 'screen', 'mesh'];
  const HB = [0.025, 0.027, 0.032], TR = [0.32, 0.012, 0.016];
  let CACHE = null;
  function geometry(s) {
    const key = [s.a, s.R, s.track].join();
    if (CACHE && CACHE.key === key) return CACHE;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now(), info = {};
    const bl = {}; for (const k of BODY_KEYS) bl[k] = new Bld(k === 'paint' || k === 'inter' || k === 'interWheel' || k === 'lamp' || k === 'lampN' || k === 'house', k === 'mesh' || k === 'top');
    E.skin(bl, info, B.miataNoCut ? [] : regions(), { cabin: [-2.45, -0.86, 0.2], fine: 0.02, house: (m, emit) => { if (m === 'hlens') emit(0.026, HB, [-1, 0, 0]); else if (m === 'tlens') emit(0.02, TR, [1, 0, 0]); } });
    // the fabric's texture coordinates: along the car and across it (metres x 12)
    { const t = bl.top; t.uv.length = 0; for (let i = 0; i < t.p.length; i += 3) t.uv.push(t.p[i] * 12, t.p[i + 2] * 12); }
    parts(bl); cabin(bl);
    const body = {}; for (const k of BODY_KEYS) if (bl[k].i.length) body[k] = bl[k].geo();
    // 205/45 R17 on 7J rims, ten spokes in five pairs, four studs
    const tw = 0.205, rb = 17 * 0.0127 + 0.006, RIM = { n: 5, spokes: [[-0.009, -0.026], [0.009, 0.026]], hw: [0.012, 0.0085], face: [0.2, 0.205, 0.215], flank: [0.08, 0.082, 0.088], lip: [0.24, 0.245, 0.255], cap: [0.1, 0.1, 0.105], lugs: 4, pcd: 0.05, dish: 0.018 };
    const wheel = [{ tyre: K.tyreGeo(s.R, tw, rb), rim: K.rimGeo(0.178, 17 * 0.0127, RIM), brake: K.brakeGeo(0.129, tw, true), w: tw }, { tyre: K.tyreGeo(s.R, tw, rb), rim: K.rimGeo(0.178, 17 * 0.0127, RIM), brake: K.brakeGeo(0.14, tw, false), w: tw }];
    info.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    CACHE = { key, body, wheel, info };
    return CACHE;
  }
  // soft top: a fine black weave (canvas texture; none outside a browser)
  let WEAVE = null;
  const weave = () => WEAVE || (WEAVE = K.texture(32, 32, (g) => { g.fillStyle = '#1a1a1c'; g.fillRect(0, 0, 32, 32); for (let i = 0; i < 32; i += 2) { g.fillStyle = i % 4 ? '#222326' : '#141416'; g.fillRect(i, 0, 1, 32); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, i, 32, 1); } }));
  let FINS = null;
  const fins = () => FINS || (FINS = K.texture(32, 32, (g) => { g.fillStyle = '#050506'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#16171a'; for (let i = 0; i < 32; i += 8) for (let j = 0; j < 32; j += 8) g.fillRect(i + 1, j + 1, 6, 6); }));
  function build(s, driver) {
    const G = geometry(s), lin = K.lin;
    const M = K.materials(s, 'miata', {
      paint: K.pbr({ color: lin(s.color), metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, side: T.DoubleSide, vertexColors: true }, 1.1, K.paintFix),
      top: K.pbr({ color: lin(0xffffff), map: weave(), roughness: 0.92, metalness: 0, side: T.DoubleSide }, 0.25),
      mesh: K.pbr({ color: lin(0xffffff), map: fins(), roughness: 0.5, metalness: 0.1, side: T.DoubleSide }, 0.4),
    });
    return K.assemble(s, driver, G, M, { XN, XT, zo: null, dim: ['paint', 'glass', 'chrome', 'gloss', 'trim', 'rim', 'hlens', 'tlens', 'house', 'top'],
      cockpit: { mount: new T.Vector3(WHEEL[0], WHEEL[1], WHEEL[2]), eyeY: 0.99, tilt: 0.42, needles } });
  }
  // the tachometer needle (per build: it moves), 0 to 8000 rpm over 250 degrees
  function needles(body) {
    const g = new T.Group(); g.position.set(-1.136, 0.835, -0.30); g.rotation.z = -0.14; body.add(g);
    const n = new T.Mesh(new T.BoxGeometry(0.002, 0.044, 0.0025).translate(0, 0.019, 0), new T.MeshBasicMaterial({ color: 0xff4a1a })); g.add(n);
    return [{ mesh: n, a0: -2.2, span: 4.4, of: (car) => car.rpm / 8000 }];
  }
  const prevBuild = B.buildCar;
  B.buildCar = function (s, driver) { return s && s.id === 'miata' ? build(s, driver) : prevBuild(s, driver); };
  B.miataInfo = () => CACHE && CACHE.info;
  if (typeof requestIdleCallback === 'function' && window.DriftPhysics) requestIdleCallback(() => {
    const e = DriftPhysics.CARS.find((c) => c.id === 'miata'); if (e && !CACHE) geometry(DriftPhysics.makeCar(e, false).spec);
  }, { timeout: 9000 });
})();
