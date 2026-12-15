/* Bloomfield Drift — Ford Ranger Splash (1993-97 regular cab, short Flareside bed, colour-keyed front bumper and grille).
   What this file adds: the Ranger's high-detail model. It wraps BD.buildCar like car_e300.js: spec.id 'ranger' gets this model, every
   other id falls through. Built with BD.fordKit from car_mustang.js (which must load first; without it the previous builder is kept).
   Public surface: BD.buildCar(spec, driver) -> { group, wheels[FL,FR,RL,RR], steer[L,R], brake, setLights(on, beams), noseX, tailX,
   cockpit }; +X forward, +Y up, +Z right, origin = CG on the ground. BD.rangerInfo() (build statistics). Materials 'ranger.<part>'.
   How it is made (shape frame: x forward from the front axle, y up from the ground, z right, metres; 1993-97 regular cab short bed:
   2.74 m wheelbase, 4.69 m long, 1.76 m wide, 1.62 m high on the Splash's lowered springs; traced from photos, reference only):
   - Cab and front clip: one lofted skin (ten section keys: floor, rocker, bumper / lower body, body-side crease, shoulder, belt,
     roof rail, crown edge, top) with a squared front cap (bumper, grille face, hood lip) and a short back cap (the cab's back wall).
     Windows, aero head lamps, wrap-round amber corner lamps, grille, back glass and wheel arches are outlines cut into the skin.
   - Flareside bed: a narrow box (walls with rolled top rails, front wall, tailgate between corner posts that carry the tail lamps,
     painted floor with ribs) and two step-side fenders lofted round the rear wheels, with the step pads ahead of them.
   - Chassis: a boxed ladder frame with its kick-up over the axle, crossmembers, the solid rear axle with the differential, leaf
     springs, shackles and shocks, Twin I-Beam front axles with coil springs, driveshaft, exhaust and muffler, spare under the bed.
   - Cabin: dash with the round-gauge hood, centre stack, glovebox, vents, split bench, floor shifter, mirror; cockpit eye ~1.40 m.
   - Wheels: 15-inch five-spoke alloys on 215/65 R15 tyres, front discs with single-piston calipers, rear drums.
   No logos, badges or lettering: the grille's oval, the tailgate's lettering and the Splash decals are left out.
   Budget: ~110k triangles, ~30 meshes; built once and cached, warmed when the page idles. */
(function () {
  'use strict';
  const T = window.THREE, B = window.BD, K = B && B.fordKit;
  if (!T || !K || typeof B.buildCar !== 'function') return;
  const PI = Math.PI, { mono, lerp, clamp, sstep, lin, Bld, M4, sd2, sdLine, rounded, sweep, vPatch, mirror, mark, loft, probe, tyreGeo, rimGeo, brakeGeo, pbr, paintFix, honeycomb, assemble, withDriver, rbox, slab } = K;

  // ================================================================ shape (shape frame) ================================================================
  const R0 = 0.33, AXR = -2.74, XF = 0.43, XB = -1.60, NOSE = XF + 0.36, TAIL = -3.915;
  const yF = mono([[XF, 0.40], [0.25, 0.445], [XB, 0.45]]);
  const zS = mono([[XF, 0.80], [0.2, 0.82], [-0.45, 0.805], [XB, 0.80]]), yS = mono([[XF, 0.40], [0.28, 0.455], [-0.45, 0.47], [XB, 0.47]]);
  const zM = mono([[XF, 0.858], [0, 0.862], [-0.45, 0.85], [XB, 0.848]]), yM = mono([[XF, 0.585], [0.25, 0.61], [XB, 0.625]]);
  const yL = mono([[XF, 0.84], [0, 0.83], [XB, 0.83]]);
  const yJ = mono([[XF, 0.955], [0.1, 0.99], [-0.25, 1.052], [-0.45, 1.068], [XB, 1.075]]), zJ = mono([[XF, 0.835], [0, 0.845], [-0.45, 0.84], [XB, 0.835]]);
  const zG = mono([[XF, 0.74], [-0.2, 0.75], [-0.42, 0.80], [XB, 0.80]]), yG = mono([[XF, 0.965], [0.1, 1.0], [-0.25, 1.066], [-0.45, 1.082], [XB, 1.088]]);
  const zR = mono([[XF, 0.40], [0, 0.42], [-0.22, 0.55], [-0.36, 0.72], [-0.5, 0.71], [-1.0, 0.665], [-1.25, 0.67], [XB, 0.68]]);
  const yR = mono([[XF, 0.972], [0, 1.012], [-0.22, 1.058], [-0.36, 1.092], [-0.5, 1.19], [-0.98, 1.55], [-1.2, 1.565], [XB, 1.56]]);
  const yT = mono([[XF, 0.982], [0, 1.022], [-0.26, 1.062], [-0.30, 1.085], [-0.6, 1.31], [-0.95, 1.572], [-1.05, 1.605], [-1.25, 1.62], [-1.5, 1.616], [XB, 1.606]]);
  const zQ = mono([[XF, 0.25], [-0.3, 0.27], [-0.6, 0.32], [XB, 0.32]]);
  function keys(x) {
    const t = yT(x), r = zR(x), ry = Math.min(yR(x), t - 0.004), m = zM(x), j = zJ(x), gy = Math.min(yG(x), ry - 0.003);
    return [[0, yF(x), 0, 1, 0], [zS(x) - 0.06, yF(x) + 0.01], [zS(x), yS(x)], [m, yM(x), 1], [Math.max(m, j) + 0.006, yL(x), 1], [j, yJ(x), 1], [zG(x), gy, 1], [r, ry], [zQ(x), lerp(ry, t, 0.85)], [0, t, 0, -1, 0]];
  }
  const ROWS = [2, 3, 5, 6, 7, 3, 8, 6, 8];
  const skinStations = () => { const S = []; for (let x = XF; x > XB + 0.005; x -= x > 0.2 ? 0.012 : x > -0.5 ? 0.016 : 0.02) S.push(x); S.push(XB); return S; };
  const CAPF = { n: 18, D: [0.17, 0.22, 0.345, 0.36, 0.318, 0.292, 0.285, 0.28, 0.28, 0.28], P: [3, 3, 3.6, 3.8, 3.4, 3.0, 3.0, 3.0, 3.0, 3.0],
    DY: [0, 0, -0.015, 0, 0, -0.022, -0.022, -0.022, -0.022, -0.022], CY: [0, 0, 0, 0, 0, -0.004, -0.008, -0.01, -0.01, -0.01] };
  const CAPR = { n: 8, D: [0.03, 0.035, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04], P: [4, 4, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5], DY: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], CY: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };

  const arch = (cx, r) => { const p = []; for (let k = 0; k <= 24; k++) { const a = PI * (-0.06 + 1.12 * k / 24); p.push([cx + Math.cos(a) * r, R0 + Math.sin(a) * r]); } p.push([cx - r, -0.3], [cx + r, -0.3]); return p.reverse(); };
  const OL = {
    archF: arch(0, 0.415),
    dlo: rounded([[-0.43, 1.103], [-0.97, 1.535], [-1.46, 1.537], [-1.485, 1.103]], [0.02, 0.06, 0.05, 0.02], 5),
    head: rounded([[0.40, 0.935], [0.75, 0.935], [0.75, 0.80], [0.40, 0.80]], [0.02, 0.01, 0.01, 0.02], 3),
    corner: rounded([[0.75, 0.935], [0.90, 0.935], [0.90, 0.80], [0.75, 0.80]], [0.01, 0.02, 0.02, 0.01], 3),
    grille: rounded([[0, 0.94], [0.385, 0.94], [0.385, 0.785], [0, 0.785], [-0.385, 0.785], [-0.385, 0.94]], [0.01, 0.02, 0.02, 0.01, 0.02, 0.02], 3),
    archR: arch(AXR, 0.44),
    tailB: rounded([[0.715, 1.065], [0.84, 1.065], [0.84, 0.80], [0.715, 0.80]], 0.012, 2),
    back: rounded([[0, 1.475], [0.52, 1.47], [0.54, 1.18], [0, 1.175], [-0.54, 1.18], [-0.52, 1.47]], [0.01, 0.05, 0.05, 0.01, 0.05, 0.05], 4),
  };
  function regions() {
    const R = [], fld = (f, cut = true) => ({ f, cut }), reg = (m, p, box, ...c) => R.push({ m, p, box, c: c.map((q) => (q.f ? [q, 1] : q)) });
    { const g = sd2(OL.archF); reg(null, 9, [-0.5, 0.5, -0.1, 0.8, 0.5, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.62 - z, false)); }
    const dl = sd2(OL.dlo), zs = fld((x, y, z) => 0.5 - z, false), bx = [-1.55, -0.38, 1.08, 1.56, 0.5, 0.9];
    reg('gloss', 5, bx, fld((x, y) => dl(x, y))); reg('glass', 6, bx, fld((x, y) => dl(x, y) + 0.012), zs);
    // windscreen, cowl panel (black, with the vent slots as a part), back glass
    const xb = (z) => -0.30 - 0.07 * (z / 0.7) * (z / 0.7), xtp = (z) => -0.955 - 0.04 * (z / 0.6) * (z / 0.6), up = fld((x, y) => 1.04 - y, false);
    const wB = fld((x, y, z) => x - xb(z)), wT = fld((x, y, z) => xtp(z) - x), wS = fld((x, y, z) => z - zR(x) + 0.02), wbx = [-1.05, -0.25, 1.04, 1.62, 0, 0.75];
    reg('gloss', 4, wbx, wB, wT, wS, up); reg('glass', 5, wbx, fld((x, y, z) => x - xb(z) + 0.028), fld((x, y, z) => xtp(z) - x + 0.03), fld((x, y, z) => z - zR(x) + 0.045), up);
    reg('trim', 4, [-0.45, -0.18, 1.03, 1.1, 0, 0.76], fld((x, y, z) => x - (xb(z) + 0.075)), [wB, -1], fld((x, y, z) => z - zR(x) + 0.01));
    const bk = sd2(OL.back), back = fld((x, y, z) => bk(z, y)), behind = fld((x) => x + 1.605, false);
    reg('gloss', 5, [-1.7, -1.55, 1.15, 1.5, 0, 0.6], back, behind); reg('glass', 6, [-1.7, -1.55, 1.15, 1.5, 0, 0.6], fld((x, y, z) => bk(z, y) + 0.012), behind);
    // front: head lamps, wrap-round corner lamps (front view, and the side view part ahead of the arch), grille, rub strip, valance
    const fv = (poly, xmin) => { const g = sd2(poly); return [fld((x, y, z) => g(z, y)), fld((x) => xmin - x, false)]; };
    reg('hlens', 6, [0.5, 0.9, 0.78, 0.95, 0.38, 0.77], ...fv(OL.head, 0.6));
    reg('alens', 6, [0.45, 0.9, 0.78, 0.95, 0.7, 0.9], ...fv(OL.corner, 0.45), fld((x, y, z) => 0.6 - z, false));
    reg(null, 6, [0.6, 0.9, 0.76, 0.96, 0, 0.4], ...fv(OL.grille, 0.62));
    reg('trim', 5, [0.4, 0.9, 0.52, 0.575, 0, 0.9], fld((x, y) => Math.abs(y - 0.548) - 0.017), fld((x) => 0.46 - x, false));
    reg('trim', 5, [0.4, 0.9, 0.3, 0.43, 0, 0.9], fld((x, y) => y - 0.415), fld((x) => 0.43 - x, false));
    return R;
  }

  // ================================================================ parts ================================================================
  const TB = [6, 0.2, 0.12];
  // ---- Flareside bed: a second lofted skin, full cab width, flares moulded round the rear wheels, a step recess ahead of them ----
  const BX0 = -1.665, BX1 = -3.80, BY1 = 1.10, BZI = 0.772, FLOOR = 0.80, AX = -2.74;
  const flare = (x) => sstep(AX - 0.66, AX - 0.5, x) * (1 - sstep(AX + 0.5, AX + 0.66, x)), stepR = (x) => sstep(-1.775, -1.80, x) * (1 - sstep(-2.10, -2.125, x));
  function bedKeys(x) {
    const f = flare(x), st = stepR(x), zs = 0.80 + 0.075 * f - 0.10 * st, zm = 0.838 + 0.085 * f - 0.10 * st, zl = 0.848 + 0.065 * f, zj = 0.836 + 0.022 * f;
    return [[0, 0.545, 0, 1, 0], [zs - 0.05, 0.55], [zs, 0.565], [zm, 0.70, st], [zl, 0.835, 1], [zj, 1.07, 1], [zj - 0.02, 1.094, 1], [0.785, 1.10], [0.4, 1.10], [0, 1.10, 0, -1, 0]];
  }
  const BED_ROWS = [2, 2, 4, 3, 6, 3, 3, 4, 6];
  const bedStations = () => { const S = []; for (let x = BX0 - 0.035; x > BX1 + 0.04; x -= 0.015) S.push(x); S.push(BX1 + 0.035); return S; };
  const BCAP = { n: 6, D: [0.03, 0.033, 0.035, 0.035, 0.035, 0.035, 0.035, 0.035, 0.035, 0.035], P: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], DY: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], CY: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  function bedRegions() {
    const R = [], fld = (f, cut = true) => ({ f, cut }), reg = (m, p, box, ...c) => R.push({ m, p, box, c: c.map((q) => (q.f ? [q, 1] : q)) });
    { const g = sd2(OL.archR); reg(null, 9, [AX - 0.6, AX + 0.6, -0.1, 0.85, 0.6, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.62 - z, false)); }
    reg(null, 8, [BX1, BX0, 1.08, 1.2, 0, 0.8], fld((x, y, z) => z - BZI), fld((x) => x - (BX0 - 0.036)), fld((x) => (BX1 + 0.036) - x), fld((x, y) => 1.085 - y, false));
    const tl = sd2(OL.tailB); reg('tlens', 6, [BX1 - 0.05, BX1 + 0.1, 0.78, 1.08, 0.65, 0.9], fld((x, y, z) => tl(z, y)), fld((x) => x - (BX1 + 0.03), false));
    return R;
  }
  let bf = null;
  function parts(bl, sf) {
    const { paint, trim, gloss, chrome, house, lamp, lampN, brake, under, dark, inter, interWheel, plate, mesh, tlens } = bl;
    const { sideZ, topY, faceX } = sf;
    // ---- front wheel well ----
    { const arc = OL.archF.filter((q) => q[1] > 0.42), cx = 0, [o, io] = mark(under), [o2, io2] = mark(paint), path = arc.map((q) => [q[0], q[1], sideZ(q[0], q[1], 0.86)]);
      for (const [b, z0, z1] of [[paint, 0, 0.02], [under, 0.018, 0.3]]) {
        const s0 = b.p.length / 3;
        for (const q of path) { const nx = cx - q[0], ny = R0 - q[1], l = Math.hypot(nx, ny); if (b.c) b.col = [0.7, 0.7, 0.7]; b.v(q[0], q[1], q[2] - z0, nx / l, ny / l, 0); b.v(q[0], q[1], b === paint ? q[2] - z1 : 0.6, nx / l, ny / l, 0); }
        for (let i = 0; i < path.length - 1; i++) { const A = s0 + i * 2; b.tri(A, A + 2, A + 3); b.tri(A, A + 3, A + 1); }
      }
      const s0 = under.p.length / 3; under.v(cx, R0, 0.6, 0, 0, 1); for (const q of arc) under.v(q[0], q[1], 0.6, 0, 0, 1); for (let i = 1; i < arc.length; i++) under.tri(s0, s0 + i, s0 + i + 1);
      mirror(under, o, io); mirror(paint, o2, io2); }
    // ---- grille: recessed black egg-crate, two body-colour bars across, plain centre (no oval) ----
    { const [om, im] = mark(mesh), [op, ip] = mark(trim);
      vPatch(mesh, OL.grille, 2, 1, (z, y) => faceX(z, y, 0.75) - 0.04, [1, 0, 0], 0.02, 0.02, 26);
      for (const y of [0.835, 0.89]) { const path = []; for (let k = 0; k <= 10; k++) { const z = 0.385 * k / 10; path.push([faceX(z, y, 0.75) - 0.012, y, z]); } sweep(trim, path, [[0.01, 0.008], [0.01, -0.008], [-0.02, -0.008], [-0.02, 0.008]], () => [0, 1, 0], false); }
      mirror(trim, op, ip); void om; void im; }
    // ---- head lamps (reflector bowl, bulb), amber corner lamps (bulb glows at night), side reflectors ----
    { const [oh, ih] = mark(house), [on, inn] = mark(lampN);
      for (const z of [0.5, 0.65]) { const y = 0.865, x = faceX(z, y, 0.75) - 0.045; house.col = [0.75, 0.76, 0.78]; house.add(new T.SphereGeometry(0.075, 20, 8, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2).scale(0.3, 0.85, 0.95), M4(x + 0.012, y, z)); lampN.col = [1, 0.96, 0.88]; lampN.add(new T.SphereGeometry(0.012, 10, 8), M4(x + 0.02, y, z)); }
      lampN.col = [4.5, 2.1, 0.25]; lampN.add(new T.BoxGeometry(0.03, 0.04, 0.05), M4(faceX(0.8, 0.865, 0.7) - 0.05, 0.865, 0.8));
      lampN.add(new T.BoxGeometry(0.05, 0.02, 0.004), M4(0.5, 0.70, sideZ(0.5, 0.7, 0.85) + 0.001));
      mirror(house, oh, ih); mirror(lampN, on, inn); }
    // ---- mirrors (black, on an arm from the door's front corner), door handles, wipers, antenna ----
    { const [ot, it] = mark(trim), [oc, ic] = mark(chrome);
      trim.add(rbox(0.06, 0.2, 0.13, 0.02), M4(-0.56, 1.2, 0.98, 0, 0.1, 0)); trim.add(new T.BoxGeometry(0.03, 0.025, 0.16), M4(-0.52, 1.16, 0.88));
      chrome.add(new T.PlaneGeometry(0.11, 0.17).rotateY(-PI / 2), M4(-0.592, 1.2, 0.98, 0, 0.1, 0));
      const hx = -1.32, hy = 0.99, hz = sideZ(hx, hy, 0.84); trim.add(rbox(0.16, 0.035, 0.02, 0.008), M4(hx, hy, hz + 0.004));
      mirror(trim, ot, it); mirror(chrome, oc, ic);
      for (const [z0, z1] of [[-0.62, -0.02], [0.02, 0.56]]) { const path = []; for (let k = 0; k <= 12; k++) { const z = lerp(z0, z1, k / 12), x = -0.31 - 0.07 * (z / 0.7) * (z / 0.7); path.push([x, topY(x, Math.abs(z), 1.08) + 0.01, z]); } sweep(trim, path, [[0.006, 0.003], [0.006, -0.003], [-0.003, -0.005], [-0.003, 0.005]], () => [0, 1, 0], false); }
      chrome.add(new T.CylinderGeometry(0.0022, 0.003, 0.72, 5), M4(-0.17, 1.40, 0.79, -0.04, 0, 0.14)); }
    // ---- shut lines (doors, hood, cowl vent slots) ----
    { const [ou, iu] = mark(under), W2 = 0.0022;
      const line = (pts, P, nrmOf) => sweep(under, pts.map(P), [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], nrmOf, false);
      const sideP = (q) => [q[0], q[1], sideZ(q[0], q[1], 0.85)], sideN = () => [0, 0, 1], topP = (q) => [q[0], topY(q[0], q[1], 1.0), q[1]], upN = () => [0, 1, 0];
      const dens = (pts, n) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n; o.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]); } o.push(pts[pts.length - 1]); return o; };
      line(dens([[-0.43, 1.10], [-0.45, 0.9], [-0.46, 0.7], [-0.46, 0.48]], 5), sideP, sideN);
      line(dens([[-1.50, 1.10], [-1.51, 0.9], [-1.51, 0.7], [-1.50, 0.48]], 5), sideP, sideN);
      line(dens([[-0.46, 0.485], [-1.0, 0.485], [-1.50, 0.485]], 6), sideP, sideN);
      line(dens([[-0.22, 0.73], [0.1, 0.72], [0.45, 0.70], [0.56, 0.69]], 6), topP, upN);
      line(dens([[0.32, 0.56], [0.35, 0.62], [0.37, 0.72]], 3), sideP, sideN);
      mirror(under, ou, iu);
      line(dens([[-0.225, -0.73], [-0.222, 0], [-0.225, 0.73]], 14), (q) => [q[0], topY(q[0], Math.abs(q[1]), 1.0), q[1]], upN);
      for (let k = -6; k <= 6; k++) { const z = k * 0.05; line([[-0.24, z], [-0.27, z]], (q) => [q[0], topY(q[0], Math.abs(q[1]), 1.06) + 0.001, q[1]], upN); }
    }
    // ---- cab underside: floor pan ----
    under.add(new T.BoxGeometry(2.0, 0.02, 1.5), M4(-0.6, 0.445, 0));
    // ---- Flareside bed: inside of the box (walls hanging from the rails' inner edge, front wall, tailgate), painted floor with ribs ----
    { const [op, ip] = mark(paint), x0 = BX0 - 0.04, x1 = BX1 + 0.045, zi = BZI;
      paint.col = [1, 1, 1];
      { const s0 = paint.p.length / 3; for (const x of [x0, x1]) for (const y of [BY1 - 0.005, FLOOR]) paint.v(x, y, zi, 0, 0, -1); paint.tri(s0, s0 + 1, s0 + 3); paint.tri(s0, s0 + 3, s0 + 2); }
      mirror(paint, op, ip);
      for (const [x, nx] of [[x0, -1], [x1, 1]]) { const s0 = paint.p.length / 3; for (const z of [-zi, zi]) for (const y of [BY1 - 0.005, FLOOR]) paint.v(x, y, z, nx, 0, 0); paint.tri(s0, s0 + 1, s0 + 3); paint.tri(s0, s0 + 3, s0 + 2); }
      paint.add(new T.BoxGeometry(x0 - x1, 0.012, 2 * zi), M4((x0 + x1) / 2, FLOOR - 0.006, 0));
      for (let k = -6; k <= 6; k++) paint.add(new T.BoxGeometry(x0 - x1 - 0.1, 0.012, 0.035), M4((x0 + x1) / 2, FLOOR + 0.004, k * 0.115));
      // stake-pocket caps on the rails, tailgate handle, step treads in the recesses
      const [ot, it] = mark(trim); for (const x of [BX0 - 0.13, BX1 + 0.13]) trim.add(new T.BoxGeometry(0.07, 0.006, 0.035), M4(x, BY1 + 0.003, 0.80));
      trim.add(rbox(0.28, 0.016, 0.13, 0.006), M4(-1.955, 0.568, 0.79)); mirror(trim, ot, it);
      trim.add(rbox(0.014, 0.045, 0.24, 0.008), M4(bf.rearX(0, 1.05, BX1) - 0.002, 1.05, 0)); }
    // ---- flare lips round the rear wheel openings, side reflectors ----
    { const [op, ip] = mark(paint), [ou, iu] = mark(under), arc = OL.archR.filter((q) => q[1] > 0.5), path = arc.map((q) => [q[0], q[1], bf.sideZ(q[0], q[1], 0.88)]);
      for (const [b, z0, z1] of [[paint, 0, 0.025], [under, 0.022, 0.22]]) {
        const s0 = b.p.length / 3;
        for (const q of path) { const nx = AX - q[0], ny = R0 - q[1], l = Math.hypot(nx, ny); if (b.c) b.col = [0.7, 0.7, 0.7]; b.v(q[0], q[1], q[2] - z0, nx / l, ny / l, 0); b.v(q[0], q[1], q[2] - z1, nx / l, ny / l, 0); }
        for (let i = 0; i < path.length - 1; i++) { const A = s0 + i * 2; b.tri(A, A + 2, A + 3); b.tri(A, A + 3, A + 1); }
      }
      const [ol, il] = mark(lampN); lampN.col = [4.5, 2.1, 0.25]; lampN.add(new T.BoxGeometry(0.06, 0.02, 0.004), M4(-2.12, 0.78, bf.sideZ(-2.12, 0.78, 0.86) + 0.001));
      lampN.col = [1.6, 0.05, 0.03]; lampN.add(new T.BoxGeometry(0.06, 0.02, 0.004), M4(-3.62, 0.78, bf.sideZ(-3.62, 0.78, 0.86) + 0.001));
      // inner wheelhouse: a dark half drum from the flare to the inner wall, closed at the inside
      under.add(new T.CylinderGeometry(0.455, 0.455, 0.26, 24, 1, true, -PI / 2, PI).rotateX(PI / 2), M4(AX, R0, 0.75, 0, 0, PI / 2));
      under.add(new T.CircleGeometry(0.455, 24, 0, PI), M4(AX, R0, 0.62));
      mirror(paint, op, ip); mirror(under, ou, iu); mirror(lampN, ol, il); }
    // ---- tail lamps in the bed's rear corners (lens cut in the skin; tail glow, brake core and reverse lamp behind it), high-mount stop lamp ----
    { const [ol, il] = mark(lampN), [ob, ib] = mark(brake), z = 0.77;
      lampN.col = TB; lampN.add(new T.BoxGeometry(0.006, 0.15, 0.09), M4(bf.rearX(z, 0.98, BX1) + 0.014, 0.98, z));
      brake.add(new T.BoxGeometry(0.006, 0.09, 0.06), M4(bf.rearX(z, 0.98, BX1) + 0.009, 0.985, z));
      lampN.col = [1.5, 1.5, 1.5]; lampN.add(new T.BoxGeometry(0.006, 0.045, 0.08), M4(bf.rearX(z, 0.85, BX1) + 0.012, 0.85, z));
      mirror(lampN, ol, il); mirror(brake, ob, ib);
      brake.add(new T.BoxGeometry(0.02, 0.025, 0.24), M4(XB - 0.03, 1.605, 0)); trim.add(rbox(0.04, 0.04, 0.28, 0.01), M4(XB - 0.025, 1.6, 0)); }
    // ---- shut lines on the bed: tailgate (between the lamp corners) ----
    { const W2 = 0.0022, line = (pts) => sweep(under, pts.map((q) => [bf.rearX(q[0], q[1], BX1) - 0.0005, q[1], q[0]]), [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], () => [-1, 0, 0], false);
      const dens = (a, c, n) => { const o = []; for (let k = 0; k <= n; k++) o.push([lerp(a[0], c[0], k / n), lerp(a[1], c[1], k / n)]); return o; };
      for (const sd of [-1, 1]) line(dens([sd * 0.69, 0.78], [sd * 0.69, 1.085], 8)); line(dens([-0.69, 0.78], [0.69, 0.78], 20)); }
    // ---- rear bumper: body colour, mounted under the tailgate on two brackets; black step pad, plate in the recess ----
    { const bx = TAIL + 0.065; paint.col = [1, 1, 1]; paint.add(rbox(0.11, 0.155, 1.56, 0.028), M4(bx + 0.01, 0.535, 0)); trim.add(rbox(0.07, 0.012, 0.5, 0.004), M4(bx + 0.005, 0.617, 0));
      under.add(new T.BoxGeometry(0.012, 0.168, 0.325), M4(TAIL - 0.003, 0.52, 0));
      plate.add(new T.PlaneGeometry(0.305, 0.152).rotateY(-PI / 2), M4(TAIL - 0.011, 0.52, 0));
      lampN.col = [1, 0.95, 0.85]; lampN.add(new T.BoxGeometry(0.01, 0.008, 0.04), M4(TAIL + 0.0, 0.604, 0));
      for (const sd of [-1, 1]) dark.add(new T.BoxGeometry(0.2, 0.08, 0.06), M4(BX1 + 0.02, 0.53, sd * 0.42)); }
    // ---- chassis: boxed ladder frame with the kick-up over the axle, crossmembers ----
    { const [od, id] = mark(dark), FZ = 0.42;
      const rail = []; for (let k = 0; k <= 40; k++) { const x = lerp(0.62, -3.80, k / 40), up = sstep(-1.75, -2.2, x) * (1 - sstep(-3.25, -3.55, x)); rail.push([x, 0.43 + 0.13 * up, FZ]); }
      sweep(dark, rail, [[0.07, 0.025], [0.07, -0.025], [-0.07, -0.025], [-0.07, 0.025]], () => [0, 1, 0], false);
      mirror(dark, od, id);
      for (const [x, y] of [[0.6, 0.43], [-0.05, 0.40], [-0.8, 0.43], [-1.65, 0.43], [-2.3, 0.55], [-3.3, 0.55], [-3.78, 0.45]]) dark.add(new T.BoxGeometry(0.08, 0.1, 2 * FZ), M4(x, y, 0));
      // engine sump and gearbox (dark masses seen from low), driveshaft, differential, axle tubes
      dark.add(rbox(0.6, 0.18, 0.42, 0.05), M4(0.15, 0.36, 0)); dark.add(rbox(0.7, 0.16, 0.3, 0.06), M4(-0.6, 0.40, 0)); dark.add(new T.BoxGeometry(1.5, 0.05, 1.3), M4(0.0, 0.52, 0));
      const ds = new T.Vector3(-0.95, 0.40, 0), de = new T.Vector3(AX + 0.12, R0 + 0.02, 0.06); { const len = ds.distanceTo(de); dark.add(new T.CylinderGeometry(0.036, 0.036, len, 12).rotateZ(PI / 2), M4((ds.x + de.x) / 2, (ds.y + de.y) / 2, 0.03, 0, 0, Math.atan2(de.y - ds.y, de.x - ds.x))); }
      dark.add(new T.SphereGeometry(0.13, 16, 12).scale(0.8, 1, 0.9), M4(AX, R0, 0.06)); dark.add(new T.CylinderGeometry(0.05, 0.06, 0.14, 12).rotateZ(PI / 2), M4(AX + 0.14, R0 + 0.01, 0.06));
      dark.add(new T.CylinderGeometry(0.042, 0.042, 1.30, 12).rotateX(PI / 2), M4(AX, R0, 0));
      // leaf springs (four leaves), shackles, shocks
      const [o2, i2] = mark(dark);
      for (let leaf = 0; leaf < 4; leaf++) { const path = [], L = 0.62 - leaf * 0.12; for (let k = 0; k <= 16; k++) { const t = k / 16 * 2 - 1, x = AX + t * L; path.push([x, R0 + 0.07 + 0.012 * leaf - 0.06 * (1 - t * t) * 0 + 0.09 * t * t * (L / 0.62) + 0.002 * leaf, 0.46]); } sweep(dark, path, [[0.03, 0.006], [0.03, -0.006], [-0.03, -0.006], [-0.03, 0.006]], () => [0, 1, 0], false); }
      dark.add(new T.BoxGeometry(0.03, 0.1, 0.05), M4(AX - 0.64, 0.47, 0.46)); dark.add(new T.BoxGeometry(0.06, 0.05, 0.06), M4(AX + 0.62, 0.50, 0.46));
      { const a = new T.Vector3(AX - 0.12, R0 - 0.02, 0.38), c = new T.Vector3(AX - 0.3, 0.58, 0.36), len = a.distanceTo(c); dark.add(new T.CylinderGeometry(0.03, 0.03, len, 10), M4((a.x + c.x) / 2, (a.y + c.y) / 2, 0.37, 0, 0, Math.atan2(c.y - a.y, c.x - a.x) - PI / 2)); }
      // Twin I-Beam front axles: each beam from its wheel to a pivot on the far side, coil spring on top
      { const a = new T.Vector3(0, R0 - 0.02, 0.62), c = new T.Vector3(0.05, 0.36, -0.22), len = a.distanceTo(c); dark.add(new T.BoxGeometry(0.07, 0.09, len), M4((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 0, Math.atan2(a.x - c.x, a.z - c.z), 0)); }
      const hel = []; for (let k = 0; k <= 60; k++) { const a = k / 60 * 2 * PI * 5; hel.push(new T.Vector3(-0.02 + Math.cos(a) * 0.065, R0 + 0.06 + k / 60 * 0.26, 0.5 + Math.sin(a) * 0.065)); }
      dark.add(new T.TubeGeometry(new T.CatmullRomCurve3(hel), 120, 0.011, 5, false), new T.Matrix4());
      mirror(dark, o2, i2);
      // exhaust: pipe along the right, muffler, tail pipe out behind the right rear wheel; spare wheel under the bed
      const ex = [[-0.3, 0.38, 0.22], [-1.2, 0.40, 0.25], [-1.6, 0.40, 0.25]]; sweep(dark, ex, [[0.026, 0], [0, 0.026], [-0.026, 0], [0, -0.026]].map((q) => q), () => [0, 1, 0], false);
      dark.add(rbox(0.6, 0.14, 0.24, 0.06), M4(-1.95, 0.42, 0.25)); sweep(dark, [[-2.25, 0.42, 0.25], [-2.5, 0.48, 0.3], [-3.0, 0.52, 0.3], [-3.3, 0.48, 0.5], [-3.5, 0.44, 0.56]], [[0.024, 0], [0, 0.024], [-0.024, 0], [0, -0.024]], () => [0, 1, 0], false);
      chrome.add(new T.CylinderGeometry(0.03, 0.03, 0.08, 14, 1, true).rotateZ(PI / 2), M4(-3.53, 0.44, 0.56));
      dark.add(new T.CylinderGeometry(0.3, 0.3, 0.2, 20).scale(1, 1, 1), M4(-3.42, 0.42, 0)); }
    // ---- cabin: dash with the round-gauge hood, centre stack, glovebox, vents, split bench, floor shifter, rear-view mirror ----
    { const C = (k) => { inter.col = [k * 0.62, k * 0.6, k * 0.58]; }, rb = (x, y, z, sx, sy, sz, r, rz, ry) => inter.add(rbox(sx, sy, sz, r), M4(x, y, z, 0, ry || 0, rz || 0));
      C(0.035); inter.add(new T.BoxGeometry(1.4, 0.03, 1.5), M4(-0.95, 0.48, 0)); inter.add(new T.BoxGeometry(0.03, 0.4, 1.5), M4(-0.30, 0.66, 0, 0, 0, 0.45));
      C(0.05); inter.add(slab([[-0.30, 1.08], [-0.42, 1.10], [-0.58, 1.10], [-0.64, 1.06], [-0.63, 0.92], [-0.55, 0.78], [-0.42, 0.74], [-0.32, 0.78]], -0.78, 0.78, 0.02), new T.Matrix4());
      C(0.06); inter.add(slab([[-0.50, 1.09], [-0.56, 1.16], [-0.66, 1.17], [-0.70, 1.13], [-0.66, 1.08]], -0.58, -0.16, 0.02), new T.Matrix4());          // gauge hood
      C(0.015); inter.add(new T.PlaneGeometry(0.36, 0.1).rotateY(-PI / 2), M4(-0.655, 1.09, -0.37, 0, 0, -0.2));
      chrome.add(new T.TorusGeometry(0.045, 0.004, 6, 22).rotateY(PI / 2), M4(-0.652, 1.10, -0.45)); chrome.add(new T.TorusGeometry(0.045, 0.004, 6, 22).rotateY(PI / 2), M4(-0.652, 1.10, -0.29));
      C(0.045); rb(-0.6, 0.86, 0.0, 0.14, 0.32, 0.36, 0.02, -0.15);                                                                   // centre stack
      inter.col = [0.02, 0.02, 0.025]; rb(-0.675, 0.95, 0, 0.01, 0.05, 0.18, 0.004); rb(-0.665, 0.84, 0, 0.01, 0.06, 0.22, 0.004);     // radio, heater panel
      C(0.055); rb(-0.63, 0.92, 0.42, 0.04, 0.14, 0.34, 0.015, -0.1);                                                                  // glovebox lid
      for (const z of [-0.70, -0.08, 0.08, 0.70]) { C(0.012); rb(-0.645, 1.03, z, 0.02, 0.06, 0.11, 0.008); }                        // vents
      C(0.03); rb(-0.95, 0.52, 0, 0.42, 0.08, 0.3, 0.03); C(0.02); inter.add(new T.CylinderGeometry(0.008, 0.01, 0.3, 8), M4(-0.88, 0.68, 0, 0, 0, -0.25)); C(0.06); inter.add(new T.SphereGeometry(0.03, 12, 8), M4(-0.92, 0.82, 0));   // tunnel, shifter
      for (const [z, w] of [[-0.31, 0.82], [0.47, 0.5]]) { C(0.055); rb(-1.22, 0.70, z, 0.48, 0.12, w - 0.02, 0.04, 0.05); rb(-1.48, 1.0, z, 0.12, 0.58, w - 0.02, 0.04, 0.18); }   // 60/40 bench
      C(0.06); rb(-1.52, 1.34, -0.37, 0.08, 0.16, 0.26, 0.03, 0.15); rb(-1.52, 1.34, 0.37, 0.08, 0.16, 0.26, 0.03, 0.15);
      C(0.04); for (const sd of [-1, 1]) { rb(-0.97, 0.80, sd * 0.79, 1.0, 0.56, 0.05, 0.02); C(0.06); rb(-1.0, 0.93, sd * 0.76, 0.35, 0.05, 0.09, 0.02); C(0.04); }
      C(0.04); rb(-0.99, 1.51, 0, 0.025, 0.06, 0.22, 0.012); chrome.add(new T.PlaneGeometry(0.2, 0.045).rotateY(-PI / 2), M4(-1.004, 1.51, 0));
      const wm = M4(-0.70, 1.10, -0.37, 0, 0, -1.0), wq = new T.Matrix4();
      interWheel.col = [0.02, 0.02, 0.021]; interWheel.add(new T.TorusGeometry(0.19, 0.016, 8, 36).rotateY(PI / 2), wm);
      for (const a of [0, PI]) { wq.copy(wm).multiply(M4(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1, a, 0, 0)); interWheel.col = [0.05, 0.05, 0.05]; interWheel.add(new T.BoxGeometry(0.02, 0.05, 0.15), wq); }
      wq.copy(wm); interWheel.col = [0.04, 0.04, 0.04]; interWheel.add(new T.CylinderGeometry(0.075, 0.08, 0.05, 22).rotateZ(PI / 2), wq);
    }
    void gloss; void lamp; void sdLine;
  }

  // ================================================================ geometry cache, materials, build ================================================================
  const BODY_KEYS = ['paint', 'under', 'dark', 'trim', 'gloss', 'chrome', 'glass', 'hlens', 'alens', 'tlens', 'liner', 'inter', 'interWheel', 'house', 'lamp', 'lampN', 'brake', 'plate', 'mesh'];
  let CACHE = null;
  function geometry(s) {
    const key = [s.a, s.R, s.track].join();
    if (CACHE && CACHE.key === key) return CACHE;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now(), info = {};
    const bl = {}; for (const k of BODY_KEYS) bl[k] = new Bld(k === 'paint' || k === 'inter' || k === 'interWheel' || k === 'lamp' || k === 'lampN' || k === 'house', k === 'mesh');
    const skin = loft({ keys, rows: ROWS, skin: skinStations(), capF: CAPF, capR: CAPR, regions: regions(), under: 2, ao: [0.42, 0.75, 0.55],
      cabin: (x, y) => x < -0.28 && y > 0.5,
      house: { hlens: ['house', 0.03, () => [0.72, 0.73, 0.76]], alens: ['house', 0.025, () => [0.75, 0.42, 0.06]] } }, bl, info);
    const bed = loft({ keys: bedKeys, rows: BED_ROWS, skin: bedStations(), capF: BCAP, capR: BCAP, regions: bedRegions(), under: 2, ao: [0.5, 0.8, 0.6],
      house: { tlens: ['house', 0.02, () => [0.3, 0.02, 0.02]] } }, bl, {});
    bf = probe(bed); parts(bl, probe(skin)); bf = null;
    const body = {}; for (const k of BODY_KEYS) if (bl[k].i.length) body[k] = bl[k].geo();
    // 215/65 R15 on 15 x 7 five-spoke alloys (polished faces, grey pockets); front discs, rear drums
    const rim = () => rimGeo({ rr: 0.2025, rw: 0.178, n: 5, sw: [0.034, 0.03], dish: 0.03, depth: 0.05, face: [0.78, 0.79, 0.81], flank: [0.45, 0.46, 0.48], lip: [0.85, 0.86, 0.88], barrel: [0.4, 0.41, 0.43], hub: 0.072, hubC: [0.7, 0.71, 0.73], cap: [0.75, 0.76, 0.78] });
    const wheel = [
      { tyre: tyreGeo(s.R, 0.215, 0.1905, [-0.5, -0.17, 0.17, 0.5]), rim: rim(), brake: brakeGeo(0.13, 0.215, { cal: [0.25, 0.25, 0.26], cw: 0.04, span: 0.55, th: 0.024 }), w: 0.215, zo: 0.835 },
      { tyre: tyreGeo(s.R, 0.215, 0.1905, [-0.5, -0.17, 0.17, 0.5]), rim: rim(), brake: brakeGeo(0.14, 0.215, { drum: true }), w: 0.215, zo: 0.835 },
    ];
    info.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    CACHE = { key, body, wheel, info };
    return CACHE;
  }
  function materials(s) {
    const D = T.DoubleSide, M = {
      paint: pbr({ color: lin(s.color), metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, side: D, vertexColors: true }, 1.1, paintFix),
      under: new T.MeshLambertMaterial({ color: lin(0x0d0d0e), side: D }),
      dark: pbr({ color: lin(0x141415), roughness: 0.75, metalness: 0.2, side: D }, 0.4),
      trim: pbr({ color: lin(0x121213), roughness: 0.65, metalness: 0.05, side: D }, 0.5),
      gloss: pbr({ color: lin(0x070708), roughness: 0.12, metalness: 0, side: D }, 1.0),
      chrome: pbr({ color: lin(0xe2e4e7), roughness: 0.08, metalness: 1, side: D }, 1.2),
      glass: pbr({ color: lin(0x0e1418), roughness: 0.02, metalness: 0, transmission: 0.5, transparent: true }, 1.0),
      hlens: pbr({ color: lin(0xffffff), roughness: 0.02, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false }, 1.4),
      alens: pbr({ color: lin(0xd77a12), roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false }, 1.2),
      tlens: pbr({ color: lin(0x7a0508), roughness: 0.08, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false }, 1.2),
      liner: new T.MeshLambertMaterial({ color: lin(0x2a2826) }),
      inter: new T.MeshLambertMaterial({ vertexColors: true, side: D }),
      house: pbr({ vertexColors: true, roughness: 0.15, metalness: 0.9, side: D }, 1.1),
      lamp: new T.MeshBasicMaterial({ vertexColors: true }),
      lampN: new T.MeshBasicMaterial({ vertexColors: true }),
      brake: new T.MeshBasicMaterial({ color: 0x6a0a0a }),
      plate: pbr({ color: lin(0xd9dde2), roughness: 0.55, metalness: 0.05, side: D }, 0.6),
      tyre: pbr({ vertexColors: true, roughness: 0.9, metalness: 0 }, 0.5),
      rim: pbr({ vertexColors: true, roughness: 0.25, metalness: 0.85, side: D }, 1.2),
      disc: pbr({ vertexColors: true, roughness: 0.5, metalness: 0.6 }, 0.7),
      mesh: pbr({ color: lin(0xffffff), map: honeycomb(), roughness: 0.5, metalness: 0.1, side: D }, 0.4),
    };
    M.interWheel = M.inter;
    const fac = lin(s.color).getHex();
    for (const k in M) if (k !== 'paint' && M[k].color && M[k].color.getHex() === fac) M[k].color.r += 2 / 255;
    for (const k in M) M[k].name = 'ranger.' + k;
    return M;
  }
  function build(s, driver) {
    const G = geometry(s), M = materials(s);
    return withDriver(driver, () => assemble(s, G, M, { R0, nose: NOSE, tail: TAIL, mount: [-0.70, 1.10, -0.37], eyeY: 1.40, gauges: true, tilt: 0.5,
      hide: ['glass'], skipDriver: ['interWheel'], shadow: ['paint', 'trim', 'dark', 'chrome'], env: ['paint', 'glass', 'chrome', 'gloss', 'trim', 'rim', 'hlens', 'alens', 'tlens', 'house'] }));
  }
  const prevBuild = B.buildCar;
  B.buildCar = function (s, driver) { return s && s.id === 'ranger' ? build(s, driver) : prevBuild(s, driver); };
  B.rangerInfo = () => CACHE && CACHE.info;
  if (typeof requestIdleCallback === 'function' && window.DriftPhysics) requestIdleCallback(() => {
    const e = DriftPhysics.CARS.find((c) => c.id === 'ranger'); if (e && !CACHE) geometry(DriftPhysics.makeCar(e, false).spec);
  }, { timeout: 10000 });
})();
