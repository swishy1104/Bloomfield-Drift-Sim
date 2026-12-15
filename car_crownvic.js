/* Bloomfield Drift — Ford Crown Victoria Police Interceptor (P71, 2003-2011 body, 17-inch police steel wheels), black-and-white livery.
   What this file adds: the high-detail model of the Crown Victoria. It wraps BD.buildCar: spec.id 'crownvic' gets this model, every
   other id still goes to the builder before it. Public surface: BD.buildCar(spec, driver) -> { group, wheels[FL,FR,RL,RR], steer[L,R],
   brake, setLights(on, beams), noseX, tailX, cockpit }; +X forward, +Y up, +Z right, origin = CG on the ground.
   Also BD.policeLights = { on, toggle() }: the roof light bar of the player's Crown Victoria flashes red (driver side) and blue while on;
   the L key toggles it when driving (game.js, sim-controls.js, player.js, radio.js and challenges.js do not use L; golf.js takes it for
   its partner board only on foot or in the cart).
   At Medium and High quality two coloured point lights flash with the bar and light the street; at Low the bar glows on its own.
   How it is made: car_kit.js (the car_e300.js machinery, generalised) lofts one skin through ~300 stations x 49 rows from the curves
   below (measured from the real car: 2,913 mm wheelbase, 5,385 mm long, 1,986 mm wide, 1,481 mm high, 235/55 R17 on 17 x 7.5 steel
   wheels; profile and outlines traced by hand from Commons photos and the published dimensions). The white doors and roof, the
   windows, lamp lenses, grille and intakes are regions cut into the skin along their outlines. The paint chips of the garage recolour
   the dark panels (material 'paint', the spec colour); the white panels are 'paint2'.
   Parts: honeycomb grille in a black surround, composite headlamps (two reflector bowls each, amber turn reflector behind the clear
   lens), wrap-round tail lamps with clear reverse sections, push bar with rubber pads, driver's A-pillar spotlight, low-profile LED light
   bar on roof straps, black body-side mouldings, black mirrors and flap handles, antennas, blank plate, dual tailpipes, interior with
   the two-tier dash, column shifter, police console and laptop on a pole, bucket seats, prisoner partition and moulded rear bench.
   No agency names, crests, numbers, logos, badges or lettering anywhere: badge places are left plain.
   Budget: ~130k triangles, ~33 draw calls (body 21 meshes, 4 x 3 per wheel); geometry built once and cached, fresh materials per build.
   Debug: BD.cvInfo() (build statistics), BD.kitNormals (normal shading); materials are named 'cv.<part>'. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {}), K = B.carKit;
  if (!T || !K || typeof B.buildCar !== 'function') return;
  const prevBuild = B.buildCar, PI = Math.PI;
  const { mono, sstep, lerp, clamp, lin, sd2, sdLine, M4, nrm3, Bld, fld, sweep, ring, vPatch, mirror, mark, slab, pbr } = K;

  // ================================================================ shape (shape frame: x forward from the front axle, y up from the ground, z right) ================================================================
  const RD = 0.345, WB = 2.913;                                     // design tyre radius (235/55 R17) and wheelbase
  const XN = 1.07, XT = -4.315, XL = 0.962, XLR = -4.20;           // bumper nose, bumper tail, bonnet leading edge, boot lip
  const xf = mono([[0.19, 0.90], [0.23, 0.975], [0.28, 1.028], [0.34, 1.055], [0.40, 1.066], [0.47, XN], [0.54, 1.066], [0.59, 1.054], [0.625, 1.034], [0.645, 1.012],
    [0.66, 1.006], [0.72, 1.0], [0.78, 0.993], [0.815, 0.985], [0.835, 0.975], [0.85, XL], [0.875, 0.90], [0.93, 0.6], [1.0, 0.0]]);
  const xr = mono([[0.27, -4.08], [0.29, -4.20], [0.33, -4.27], [0.40, -4.303], [0.50, XT], [0.60, -4.311], [0.66, -4.302], [0.70, -4.29], [0.75, -4.275],
    [0.85, -4.255], [0.95, -4.232], [1.00, -4.218], [1.03, -4.207], [1.045, XLR], [1.07, -4.10], [1.12, -3.85]]);
  // greenhouse placement: on the Panther the windscreen starts just behind the front wheel and the B-pillar stands near mid-wheelbase;
  // the cabin outlines below were drawn 30 cm further back, so their x goes through GW (bonnet compressed, cabin moved forward,
  // boot deck stretched); GWy blends that shift out towards the sill so door lines still wrap the wheel arches
  const GW = (x) => x >= 0.3 ? x : x >= -0.80 ? 0.3 + (x - 0.3) * (0.80 / 1.10) : x >= -3.36 ? x + 0.30 : x >= -4.20 ? -3.06 + (x + 3.36) * (1.14 / 0.84) : x;
  const GWy = (x, y) => lerp(x, GW(x), sstep(0.55, 0.95, y));
  const gw = (k) => k.map((q) => [GW(q[0]), q[1], q[2]]);
  const fT = mono(gw([[XN, 0.47], [1.066, 0.54], [1.054, 0.59], [1.034, 0.625], [1.012, 0.645], [1.006, 0.66], [1.0, 0.72], [0.993, 0.78], [0.985, 0.815], [0.975, 0.835], [XL, 0.85],
    [0.93, 0.858], [0.85, 0.868], [0.70, 0.882], [0.50, 0.897], [0.25, 0.911], [0.0, 0.924], [-0.25, 0.936], [-0.50, 0.950], [-0.66, 0.962], [-0.74, 0.975],
    [-0.80, 0.998], [-0.90, 1.044], [-1.00, 1.093], [-1.10, 1.143], [-1.20, 1.192], [-1.30, 1.240], [-1.40, 1.286], [-1.50, 1.330], [-1.58, 1.364], [-1.64, 1.39],
    [-1.70, 1.415], [-1.78, 1.437], [-1.88, 1.455], [-2.00, 1.468], [-2.15, 1.477], [-2.30, 1.480], [-2.45, 1.478], [-2.60, 1.471], [-2.70, 1.461],
    [-2.78, 1.447], [-2.84, 1.424], [-2.92, 1.386], [-3.02, 1.333], [-3.12, 1.276], [-3.22, 1.218], [-3.28, 1.178], [-3.32, 1.140], [-3.36, 1.108], [-3.42, 1.094],
    [-3.55, 1.086], [-3.80, 1.076], [-3.95, 1.070], [-4.10, 1.062], [-4.17, 1.054], [XLR, 1.045], [-4.207, 1.03], [-4.218, 1.0], [-4.232, 0.95], [-4.255, 0.85], [-4.275, 0.75],
    [-4.29, 0.70], [-4.302, 0.66], [-4.311, 0.60], [XT, 0.50]]));
  const fB = mono([[XN, 0.47], [1.066, 0.40], [1.055, 0.34], [1.028, 0.28], [0.975, 0.23], [0.90, 0.19], [0.75, 0.178], [0.5, 0.172], [0.0, 0.168], [-2.9, 0.168],
    [-3.3, 0.18], [-3.7, 0.215], [-3.95, 0.245], [-4.08, 0.27], [-4.20, 0.29], [-4.27, 0.33], [-4.303, 0.40], [XT, 0.50]]);
  const fyJ = mono([[XL, 0.85], [0.93, 0.846], [0.86, 0.842], [0.75, 0.844], [0.55, 0.855], [0.30, 0.870], [0.0, 0.888], [-0.30, 0.908], [-0.55, 0.930], [-0.75, 0.952],
    [-0.95, 0.968], [-1.3, 0.978], [-1.8, 0.984], [-2.3, 0.99], [-2.8, 0.998], [-3.2, 1.008], [-3.6, 1.022], [-3.9, 1.032], [-4.1, 1.04], [-4.17, 1.043], [XLR, 1.045]]);
  const fzJ = mono([[1.0, 0.90], [0.8, 0.93], [0.5, 0.948], [0.0, 0.956], [-1.0, 0.958], [-2.0, 0.959], [-3.0, 0.958], [-3.6, 0.955], [-4.0, 0.948], [-4.3, 0.935]]);
  const fzG = mono(gw([[0.4, 0.80], [0.0, 0.84], [-0.5, 0.865], [-0.8, 0.88], [-1.0, 0.888], [-2.0, 0.89], [-2.7, 0.888], [-2.95, 0.878], [-3.25, 0.85], [-3.6, 0.80], [-4.2, 0.78]]));
  const fyG = mono(gw([[0.4, 0.872], [0.0, 0.905], [-0.5, 0.94], [-0.8, 0.975], [-1.0, 0.993], [-1.5, 0.998], [-2.0, 1.002], [-2.5, 1.006], [-2.8, 1.012], [-3.05, 1.03], [-3.35, 1.07], [-4.0, 1.075]]));
  const fzR = mono(gw([[0.6, 0.70], [0.0, 0.72], [-0.5, 0.74], [-0.78, 0.752], [-1.0, 0.735], [-1.3, 0.71], [-1.6, 0.685], [-2.0, 0.672], [-2.6, 0.672], [-2.8, 0.668],
    [-3.05, 0.66], [-3.4, 0.66], [-3.8, 0.665], [-4.2, 0.665]]));
  const fdR = mono(gw([[0.6, 0.026], [0.0, 0.024], [-0.6, 0.024], [-0.85, 0.03], [-1.2, 0.045], [-1.6, 0.062], [-2.0, 0.07], [-2.6, 0.07], [-2.8, 0.066], [-3.15, 0.05],
    [-3.4, 0.03], [-4.2, 0.026]]));
  const fP = mono(gw([[0.6, 2.0], [-0.7, 2.1], [-1.0, 2.6], [-1.6, 3.1], [-2.5, 3.1], [-2.95, 2.8], [-3.45, 2.2], [-4.2, 2.0]]));
  const fyL = mono([[1.0, 0.60], [0.0, 0.60], [-1.5, 0.598], [-3.0, 0.60], [-4.3, 0.60]]);
  const fcL = mono([[0.4, 0], [0.0, 0.5], [-3.3, 0.5], [-3.7, 0]]);
  const fzM = mono([[1.0, 0.94], [0.7, 0.975], [0.4, 0.984], [0.0, 0.987], [-1.5, 0.99], [-2.9, 0.99], [-3.6, 0.986], [-4.0, 0.978], [-4.3, 0.962]]);
  const fzS = mono([[1.0, 0.90], [0.5, 0.945], [0.0, 0.952], [-1.5, 0.955], [-2.9, 0.955], [-3.6, 0.95], [-4.3, 0.92]]);
  // plan sweeps of the faces: nearly flat across the grille and bumper, corners rolling back past 0.72 m (the lamps wrap the corner)
  const QF = (y, o) => { const t = sstep(0.62, 0.70, y); o[0] = lerp(0.06, 0.05, t); o[1] = lerp(2.4, 2.0, t); o[2] = lerp(0.76, 0.78, t); return o; };
  const QR = (y, o) => { const t = sstep(0.96, 1.04, y); o[0] = lerp(0.04, 0.03, t); o[1] = lerp(2.2, 1.4, t); o[2] = lerp(0.78, 0.66, t); return o; };
  // the hood's raised centre section: a low wide bump over the middle third (the Panther hood is flat with a soft centre crown)
  const dome = (x, u) => { const d = Math.abs(u) / 0.55; return d >= 1 ? 0 : 0.006 * 0.5 * (1 + Math.cos(PI * d)) * sstep(-0.70, -0.45, x) * (1 - sstep(0.75, 0.93, x)); };
  const D = {
    XN, XT, XL, XLR, xf, xr, fT, fB, fyJ, fzJ, fzG, fyG, fzR, fdR, fP, fyL, fcL, fzM, fzS, QF, QR, dome,
    wF: (x) => sstep(0.66, 0.86, x), wR: (x) => 1 - sstep(-4.08, -3.90, x),
    rj: (x) => x > 0.6 ? lerp(0.012, 0.022, sstep(0.6, 0.85, x)) : x < -3.9 ? lerp(0.012, 0.02, 1 - sstep(-4.12, -3.9, x)) : 0.012,
    rb: (x) => lerp(0.05, 0.04, sstep(0.3, 0.7, x)),
    h: (x) => x > XN - 0.05 ? 0.003 : x > XL + 0.03 ? 0.006 : x > XL - 0.025 ? 0.0016 : x > 0.55 ? 0.009 : x > -3.95 ? (x > -0.9 || x < -3.3 ? 0.026 : 0.034) : x > XLR + 0.03 ? 0.009 : x > XLR - 0.02 ? 0.002 : 0.004,
    botBow: 0.018, botW: 0.9, KF: 0.06, KR: 0.06, yM: 0.5, creaseOut: 0.003, glassBow: 0.01,
    sideKnots: (c) => [[0.13, c.zS - 0.07], [0.25, c.zS], [0.36, c.zS + 0.014], [0.50, c.zM]],
  };
  const BODY = K.body(D), { sideZ, topY, faceX, rearX, gradF, gradR } = BODY;

  // ================================================================ outlines ================================================================
  // wheel openings (side view): round arches a little larger than the tyre, open to below the sill
  const arch = (cx, r) => { const o = []; for (let k = 0; k <= 30; k++) { const a = -0.28 + k / 30 * (PI + 0.56); o.push([cx + r * Math.cos(a), RD + r * Math.sin(a)]); } o.push([cx - r * Math.cos(0.28), -0.3], [cx + r * Math.cos(0.28), -0.3]); return o; };
  const OL = {
    archF: arch(0, 0.445), archR: arch(-WB, 0.442),
    // side glass: A-pillar, roof rail, the rear door's slanted rear edge, beltline
    dlo: gw([[-0.868, 0.992], [-0.95, 1.042], [-1.05, 1.103], [-1.15, 1.163], [-1.25, 1.222], [-1.35, 1.276], [-1.45, 1.322], [-1.53, 1.355], [-1.60, 1.376], [-1.68, 1.388],
      [-1.80, 1.396], [-2.00, 1.401], [-2.25, 1.402], [-2.50, 1.396], [-2.60, 1.388], [-2.67, 1.374], [-2.72, 1.348], [-2.77, 1.29], [-2.82, 1.22], [-2.87, 1.14], [-2.905, 1.07],
      [-2.92, 1.035], [-2.912, 1.016], [-2.88, 1.012], [-2.6, 1.008], [-2.2, 1.004], [-1.8, 1.0], [-1.4, 0.997], [-1.0, 0.994], [-0.90, 0.993]]),
    // headlamp unit (front view z, y): clear lens from the grille end round the corner
    head: [[0.47, 0.818], [0.60, 0.824], [0.75, 0.826], [0.88, 0.822], [0.935, 0.812], [0.975, 0.79], [0.992, 0.75], [0.99, 0.70], [0.975, 0.672], [0.94, 0.662],
      [0.80, 0.659], [0.62, 0.66], [0.49, 0.664], [0.472, 0.674], [0.465, 0.70], [0.462, 0.785], [0.464, 0.808]],
    headS: [[0.80, 0.85], [1.2, 0.85], [1.2, 0.6], [0.80, 0.6], [0.785, 0.70]],
    // grille opening (both sides): wider at the top, rounded corners
    grille: [[0.408, 0.815], [0.2, 0.82], [0, 0.82], [-0.2, 0.82], [-0.408, 0.815], [-0.432, 0.80], [-0.44, 0.76], [-0.425, 0.69], [-0.405, 0.668], [-0.38, 0.662],
      [-0.2, 0.660], [0, 0.66], [0.2, 0.660], [0.38, 0.662], [0.405, 0.668], [0.425, 0.69], [0.44, 0.76], [0.432, 0.80]],
    lower: [[0.56, 0.392], [0.3, 0.398], [0, 0.40], [-0.3, 0.398], [-0.56, 0.392], [-0.575, 0.375], [-0.57, 0.33], [-0.55, 0.315], [-0.3, 0.31], [0, 0.31], [0.3, 0.31], [0.55, 0.315], [0.57, 0.33], [0.575, 0.375]],
    // tail lamp (rear view z, y) and its wrap onto the quarter panel (side view x, y)
    tailR: [[0.52, 0.992], [0.70, 0.996], [0.88, 0.996], [0.94, 0.99], [0.972, 0.97], [0.985, 0.93], [0.99, 0.86], [0.985, 0.79], [0.972, 0.758], [0.94, 0.745],
      [0.70, 0.744], [0.545, 0.746], [0.522, 0.758], [0.516, 0.78], [0.516, 0.97]],
    tailS: [[-4.05, 0.995], [-4.30, 0.995], [-4.30, 0.745], [-4.10, 0.745], [-4.07, 0.80], [-4.05, 0.88]],
    rev: [[0.54, 0.85], [0.64, 0.85], [0.646, 0.844], [0.646, 0.768], [0.64, 0.762], [0.548, 0.762], [0.54, 0.77]],
    // the white door panels (side view): front door shut line to the rear door's rear edge round the arch
    doors: [[-0.50, 1.06], [-0.492, 0.80], [-0.485, 0.55], [-0.49, 0.24], [-2.40, 0.24], [-2.43, 0.33], [-2.49, 0.45], [-2.57, 0.55], [-2.67, 0.63], [-2.79, 0.69],
      [-2.90, 0.735], [-2.935, 0.80], [-2.95, 0.95], [-2.955, 1.06]].map((q, i) => (i < 4 ? q : [GWy(q[0], q[1]), q[1]])),
  };

  // ================================================================ regions ================================================================
  function regions() {
    const R = [], reg = K.region(R), side = (poly) => { const g = sd2(poly); return (x, y) => g(x, y); };
    for (const a of [OL.archF, OL.archR]) { const g = side(a); reg(null, 9, [-3.45, 0.55, -0.1, 0.85, 0.55, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.62 - z, false)); }
    // side windows: gloss black frame 14 mm, glass; black B-pillar; the rear door's divider bar and fixed quarter glass
    const dl = sd2(OL.dlo), dlo = fld((x, y) => dl(x, y)), dlo2 = fld((x, y) => dl(x, y) + 0.014), zs = fld((x, y, z) => 0.6 - z, false), bx = [-2.75, -0.54, 0.95, 1.44, 0.55, 1.0];
    reg('gloss', 4, bx, dlo, zs); reg('glass', 6, bx, dlo2, zs);
    const bF = fld(sdLine(-1.685, 1.0, -1.675, 1.41)), bR = fld(sdLine(-1.785, 1.41, -1.795, 1.0)), dF = fld(sdLine(-2.256, 1.0, -2.251, 1.40)), dR = fld(sdLine(-2.233, 1.40, -2.238, 1.0));
    reg('gloss', 7, bx, dlo, zs, bF, bR); reg('gloss', 7, bx, dlo, zs, dF, dR);
    // windscreen (black frit border), cowl panel; rear screen
    const xb = (z) => GW(-0.790 + 0.085 * (z / 0.75) * (z / 0.75)), xtp = (z) => GW(-1.64 - 0.035 * (z / 0.62) * (z / 0.62)), xbr = (z) => GW(-0.715 + 0.06 * (z / 0.78) * (z / 0.78));
    const wB = fld((x, y, z) => x - xb(z)), wT = fld((x, y, z) => xtp(z) - x), wS = fld((x, y, z) => z - fzR(x) + 0.03), up = fld((x, y) => 0.94 - y, false);
    const wB2 = fld((x, y, z) => x - xb(z) + 0.03), wT2 = fld((x, y, z) => xtp(z) - x + 0.06), wS2 = fld((x, y, z) => z - fzR(x) + 0.06), wbx = [-1.45, -0.38, 0.9, 1.46, 0, 0.86];
    reg('gloss', 4, wbx, wB, wT, wS, up); reg('glass', 5, wbx, wB2, wT2, wS2, up);
    const cw = fld((x, y, z) => x - xbr(z)); reg('trim', 4, [-0.56, -0.38, 0.9, 1.05, 0, 0.84], cw, [wB, -1], up, fld((x, y, z) => z - 0.82, false));
    const xrt = (z) => GW(-2.80 + 0.05 * (z / 0.58) * (z / 0.58)), xrb = (z) => GW(-3.335 + 0.07 * (z / 0.64) * (z / 0.64)), rbx = [-3.2, -2.4, 1.05, 1.47, 0, 0.82];
    const rT = fld((x, y, z) => x - xrt(z)), rB = fld((x, y, z) => xrb(z) - x), rS = fld((x, y, z) => z - fzR(x) + 0.03);
    const rT2 = fld((x, y, z) => x - xrt(z) + 0.05), rB2 = fld((x, y, z) => xrb(z) - x + 0.03), rS2 = fld((x, y, z) => z - fzR(x) + 0.055);
    reg('gloss', 4, rbx, rT, rB, rS, up); reg('glass', 5, rbx, rT2, rB2, rS2, up);
    // livery: white doors (to the window frames) and white roof panel down to the drip rails
    const dr = sd2(OL.doors); reg('paint2', 3, [-3.05, -0.45, 0.2, 1.1, 0.6, 1.1], fld((x, y) => dr(x, y)), fld((x, y, z) => 0.62 - z, false));
    reg('paint2', 3, [-2.75, -1.2, 1.37, 1.5, 0, 0.9], fld((x, y) => 1.392 - y), fld((x, y, z) => x - xtp(z) - 0.01), fld((x, y, z) => xrt(z) - x - 0.01));
    // lamps, grille and intakes (front view), tail lamps (rear and side view)
    const fv = (poly, xmin) => { const g = sd2(poly); return [fld((x, y, z) => g(z, y)), fld((x) => xmin - x, false)]; };
    const hs = sd2(OL.headS); reg('hlens', 6, [0.7, 1.1, 0.6, 0.86, 0.42, 1.0], ...fv(OL.head, 0.7), fld((x, y) => hs(x, y)));
    reg(null, 6, [0.85, 1.1, 0.64, 0.84, 0, 0.46], ...fv(OL.grille, 0.85));
    reg(null, 6, [0.9, 1.1, 0.29, 0.42, 0, 0.6], ...fv(OL.lower, 0.9));
    const tr = sd2(OL.tailR), ts = sd2(OL.tailS), rv = sd2(OL.rev);
    reg('tlens', 6, [-4.35, -4.0, 0.72, 1.01, 0.5, 1.0], fld((x, y, z) => tr(z, y)), fld((x) => x + 4.16, false));
    reg('tlens', 6, [-4.35, -4.0, 0.72, 1.01, 0.8, 1.0], fld((x, y) => ts(x, y)), fld((x, y, z) => 0.8 - z, false), fld((x) => -4.16 - x, false));
    reg('hlens', 7, [-4.35, -4.15, 0.74, 0.86, 0.5, 0.66], fld((x, y, z) => rv(z, y)), fld((x) => x + 4.16, false));
    return R;
  }

  // ================================================================ parts ================================================================
  const TB = [5, 0.16, 0.1], AMB = [4.5, 2.1, 0.25];
  function parts(bl) {
    const { paint, trim, gloss, chrome, house, lampN, brake, under, inter, mesh, hlens } = bl, rubber = trim, plate = inter;
    const dens = (pts, n) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n; o.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]); } o.push(pts[pts.length - 1]); return o; };
    // ---- wheel wells: dark liner from just inside the arch lip to the inner wall, a painted return at the lip ----
    for (const poly of [OL.archF, OL.archR]) {
      const arc = poly.filter((q) => q[1] > 0.2), cx = (arc[0][0] + arc[arc.length - 1][0]) / 2, cy = RD, [o, io] = mark(under), [o2, io2] = mark(paint);
      const path = arc.map((q) => [q[0], q[1], sideZ(q[0], q[1])]);
      for (const [b, z0, z1] of [[paint, 0, 0.024], [under, 0.022, 0.34]]) {
        const s0 = b.p.length / 3;
        for (const q of path) { const nx = cx - q[0], ny = cy - q[1], l = Math.hypot(nx, ny); if (b.c) b.col = [0.7, 0.7, 0.7]; b.v(q[0], q[1], q[2] - z0, nx / l, ny / l, 0); b.v(q[0], q[1], b === under ? 0.64 : q[2] - z1, nx / l, ny / l, 0); }
        for (let i = 0; i < path.length - 1; i++) { const A = s0 + i * 2; b.tri(A, A + 2, A + 3); b.tri(A, A + 3, A + 1); }
      }
      const s0 = under.p.length / 3; under.v(cx, RD, 0.64, 0, 0, 1); for (const q of arc) under.v(q[0], q[1], 0.64, 0, 0, 1); for (let i = 1; i < arc.length; i++) under.tri(s0, s0 + i, s0 + i + 1);
      mirror(under, o, io); mirror(paint, o2, io2);
    }
    // ---- grille: thick black surround, honeycomb insert set back, a plain flat centre bar (no badge) ----
    {
      const loop = []; for (let k = 0; k < OL.grille.length; k++) { const A = OL.grille[k], C = OL.grille[(k + 1) % OL.grille.length]; for (let t = 0; t < 1; t += 0.25) { const z = lerp(A[0], C[0], t), y = lerp(A[1], C[1], t); loop.push([faceX(z, y) - 0.004, y, z]); } }
      sweep(gloss, loop, [[0.018, -0.016], [0.022, 0], [0.018, 0.016], [-0.03, 0.018], [-0.03, -0.018]], () => [1, 0, 0], true);
      vPatch(mesh, OL.grille, (z, y) => faceX(z, y) - 0.045, 1, 0.02, 0.02, 34);
      const [o1, io1] = mark(gloss); vPatch(gloss, [[0.0, 0.66], [0.008, 0.66], [0.008, 0.82], [0.0, 0.82]], (z, y) => faceX(z, y) - 0.04, 1, 0.004, 0, 1); mirror(gloss, o1, io1);
      // lower intake: black mesh behind the bumper slot, black lip below
      const [om, iom] = mark(mesh); vPatch(mesh, OL.lower.filter((q) => q[0] >= -1e-6).concat([[0, 0.31]]), (z, y) => faceX(z, y) - 0.05, 1, 0.02, 0.02, 34); mirror(mesh, om, iom);
      const [ot, it] = mark(trim); const lip = []; for (let k = 0; k <= 16; k++) { const z = lerp(0, 0.80, k / 16), y = 0.215 + 0.03 * Math.pow(z / 0.8, 3); lip.push([faceX(z, y) - 0.01, y, z]); }
      sweep(trim, lip, [[0.012, 0.012], [0.012, -0.012], [-0.04, -0.012], [-0.04, 0.012]], () => [0, -1, 0], false); mirror(trim, ot, it);
    }
    // ---- headlamps: two reflector bowls (low and high beam) and an amber turn reflector inside the clear lens; amber side marker ----
    { const [oh, ih] = mark(house), [on, inn] = mark(lampN), [oc, ic] = mark(chrome);
      // low beam: a wide multi-facet reflector bowl; high beam: a smaller round bowl; a chrome bar across the top of both
      for (const [z, y, rz, ry, dep] of [[0.575, 0.742, 0.088, 0.062, 0.05], [0.745, 0.742, 0.055, 0.055, 0.042]]) {
        const px = faceX(z, y) - 0.05, g = new T.SphereGeometry(1, 28, 12, 0, 2 * PI, 0, PI / 2).rotateZ(PI / 2);
        house.col = [0.7, 0.71, 0.74]; house.add(g, M4(px, y, z, 0, 0, 0, dep, ry, rz));
        house.col = [0.25, 0.25, 0.27]; house.add(new T.CylinderGeometry(0.012, 0.012, 0.03, 12).rotateZ(PI / 2), M4(px - dep * 0.35, y, z));
        lampN.col = [1, 0.95, 0.86]; lampN.add(new T.SphereGeometry(0.008, 10, 6), M4(px - dep * 0.2, y, z)); lampN.add(new T.CircleGeometry(Math.min(ry, rz) * 0.62, 24).rotateY(PI / 2), M4(px - dep * 0.55, y, z));
      }
      house.col = [0.8, 0.81, 0.84]; { const path = []; for (let z = 0.50; z <= 0.82; z += 0.02) path.push([faceX(z, 0.808) - 0.03, 0.808, z]); sweep(house, path, [[0.004, 0.006], [0.004, -0.006], [-0.01, -0.006], [-0.01, 0.006]], () => [1, 0, 0], false); }
      // amber turn lamp: an amber bulb in the amber reflector section at the corner (the reflector colour comes from the lens housing)
      lampN.col = AMB; lampN.add(new T.SphereGeometry(0.011, 10, 6), M4(faceX(0.86, 0.73) - 0.05, 0.73, 0.86));
      { const x = 0.86, y = 0.73; lampN.add(new T.BoxGeometry(0.05, 0.018, 0.004), M4(x, y, sideZ(x, y) - 0.03)); }
      mirror(house, oh, ih); mirror(lampN, on, inn); mirror(chrome, oc, ic); }
    // ---- tail lamps: red ribs (tail, lit at night), the brake field behind them, chrome reverse reflector; red side marker ----
    { const [oh, ih] = mark(house), [on, inn] = mark(lampN), sdT = sd2(OL.tailR);
      for (const y of [0.80, 0.94]) {
        let za = 1, zb2 = 0; for (let z = 0.66; z < 0.905; z += 0.002) if (sdT(z, y) < -0.015) { za = Math.min(za, z); zb2 = Math.max(zb2, z); }
        const path = []; for (let i = 0; i <= 12; i++) { const z = lerp(za, zb2, i / 12); path.push([rearX(z, y) + 0.02, y, z]); }
        lampN.col = TB; sweep(lampN, path, [[0.002, 0.007], [0.002, -0.007], [-0.004, -0.007], [-0.004, 0.007]], () => [-1, 0, 0], false);
      }
      mirror(lampN, on, inn);
      // divider between the reverse lamp and the red section
      house.col = [0.08, 0.02, 0.02]; { const path = []; for (let y = 0.75; y <= 0.99; y += 0.02) path.push([rearX(0.656, y) + 0.008, y, 0.656]); sweep(house, path, [[0.003, 0.006], [0.003, -0.006], [-0.016, -0.006], [-0.016, 0.006]], () => [-1, 0, 0], false); }
      mirror(house, oh, ih); }
    // ---- door mirrors: black housing on a sail, rear-facing glass ----
    { const [ot, it] = mark(trim), [oc, ic] = mark(chrome), x = -0.685, y = 1.08, z = 1.005;
      slab(trim, K.superPoly(0, 0, 0.10, 0.066, 0.45, 32), 0.075, 0.018, M4(x, y, z, 0, -PI / 2 + 0.06, 0));
      chrome.add(new T.PlaneGeometry(0.17, 0.105).rotateY(-PI / 2), M4(x - 0.039, y, z - 0.002, 0, 0.06, 0));
      slab(trim, [[-0.06, -0.04], [0.06, -0.04], [0.03, 0.035], [-0.04, 0.03]], 0.12, 0.01, M4(-0.655, 1.035, 0.935, 0, 0, 0)); slab(trim, [[0, 0], [0.12, 0], [0.12, 0.03], [0, 0.03]], 0.04, 0.008, M4(-0.72, 1.06, 0.975, 0, -PI / 2, 0));
      mirror(trim, ot, it); mirror(chrome, oc, ic); }
    // ---- flap door handles in black pockets; key lock on the front doors ----
    { const [ot, it] = mark(trim), [ou, iu] = mark(under);
      for (const [x0, x1] of [[-1.39, -1.565], [-2.30, -2.475]]) {
        const g = [], y = 0.915; for (let k = 0; k <= 10; k++) { const x = lerp(x0, x1, k / 10), w = Math.sin(PI * (0.05 + 0.9 * k / 10)); g.push([x, y, sideZ(x, y) + 0.004 + 0.01 * w]); }
        sweep(trim, g, [[0.012, 0.006], [0.004, 0.018], [-0.006, 0.016], [-0.008, -0.008], [0.004, -0.014]], () => [0, 0, 1], false);
        const cx = (x0 + x1) / 2, s0 = under.p.length / 3; under.v(cx, y - 0.004, sideZ(cx, y) + 0.0012, 0, 0, 1);
        for (let k = 0; k <= 24; k++) { const a = k / 24 * 2 * PI, xx = cx + Math.cos(a) * 0.095, yy = y - 0.004 + Math.sin(a) * 0.026; under.v(xx, yy, sideZ(xx, yy) + 0.0012, 0, 0, 1); if (k) under.tri(s0, s0 + k, s0 + k + 1); }
      }
      mirror(trim, ot, it); mirror(under, ou, iu); }
    // ---- black body-side mouldings along the doors and quarters ----
    { const [ot, it] = mark(rubber);
      for (const [x0, x1] of [[-0.43, -2.47], [-3.36, -4.02]]) { const path = []; for (let k = 0; k <= 40; k++) { const x = lerp(x0, x1, k / 40), y = 0.565; path.push([x, y, sideZ(x, y) + 0.004]); } sweep(rubber, path, [[0.006, 0.022], [0.012, 0.016], [0.012, -0.016], [0.006, -0.022], [-0.002, -0.022], [-0.002, 0.022]], () => [0, 0, 1], false); }
      mirror(rubber, ot, it); }
    // ---- shut lines: doors, hood, boot lid, bumpers ----
    { const [ou, iu] = mark(under), W2 = 0.0024;
      const line = (pts, P, nrmOf) => sweep(under, pts.map(P), [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], nrmOf, false);
      const sideP = (q) => [q[0], q[1], sideZ(q[0], q[1])], sideN = () => [0, 0, 1];
      line(dens([[-0.50, 0.985], [-0.492, 0.80], [-0.485, 0.55], [-0.488, 0.30]], 6), sideP, sideN);
      line(dens([[-1.735, 0.99], [-1.73, 0.80], [-1.73, 0.55], [-1.732, 0.30]], 6), sideP, sideN);
      line(dens(OL.doors.slice(4, 13).concat([[GW(-2.99), 0.99]]), 2), sideP, sideN);
      line(dens([[-0.488, 0.28], [-1.5, 0.28], [-2.4, 0.28]], 8), sideP, sideN);
      line(dens([[0.42, 0.64], [0.60, 0.645], [0.80, 0.65], [0.90, 0.652]], 4), sideP, sideN);                       // front bumper top
      line(dens([[-3.35, 0.70], [-3.7, 0.705], [-4.0, 0.71], [-4.15, 0.712]], 4), sideP, sideN);                  // rear bumper top
      const topN = () => [0, 1, 0];
      line(dens([[-0.70, 0.80], [-0.3, 0.80], [0.2, 0.795], [0.6, 0.79], [0.90, 0.782], [0.935, 0.778]], 6), (q) => [q[0], topY(q[0], q[1]) + 0.0004, q[1]], topN);
      line(dens([[-3.39, 0.77], [-3.8, 0.775], [-4.05, 0.78], [-4.185, 0.78]], 6), (q) => [q[0], topY(q[0], q[1]) + 0.0004, q[1]], topN);
      const rearP = (q) => [rearX(q[0], q[1]) - 0.0005, q[1], q[0]], backN = () => [-1, 0, 0];
      line(dens([[0.505, 1.03], [0.505, 0.85], [0.505, 0.73], [0.45, 0.722], [0.2, 0.72], [0, 0.72]], 4), rearP, backN);
      line(dens([[0.98, 0.705], [0.7, 0.708], [0.4, 0.71], [0, 0.71]], 4), rearP, backN);
      const frontP = (q) => [faceX(q[0], q[1]) + 0.0005, q[1], q[0]], fwdN = () => [1, 0, 0];
      line(dens([[0, 0.645], [0.4, 0.645], [0.7, 0.648], [0.9, 0.65]], 4), frontP, fwdN);
      mirror(under, ou, iu);
      // fuel door: left rear quarter only
      const fd = []; for (let k = 0; k <= 32; k++) { const a = k / 32 * 2 * PI, x = -3.46 + 0.085 * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.4), y = 0.905 + 0.075 * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.4); fd.push([x, y, -sideZ(x, y)]); }
      sweep(under, fd, [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], () => [0, 0, -1], true);
    }
    // ---- push bar: two uprights with rubber faces, two cross bars, brackets back under the bumper ----
    { const [og, ig] = mark(gloss), [or, ir] = mark(rubber), X0 = 1.115, r = 0.024;
      const tube = (pts, rr, b) => sweep(b || gloss, pts, ring(rr || r, 12), () => [0, 1, 0], false);
      for (const z of [0.355]) {
        const up = []; for (let k = 0; k <= 12; k++) { const t = k / 12, y = lerp(0.30, 0.855, t); up.push([X0 + 0.02 * Math.sin(PI * t) - 0.05 * sstep(0.85, 1, t), y, z]); }
        sweep(gloss, up, [[0.03, 0.028], [0.03, -0.028], [-0.03, -0.028], [-0.03, 0.028]], () => [1, 0, 0], false);
        sweep(rubber, up.slice(1, -1).map((q) => [q[0] + 0.033, q[1], q[2]]), [[0.008, 0.024], [0.008, -0.024], [-0.004, -0.026], [-0.004, 0.026]], () => [1, 0, 0], false);
        tube([[X0 - 0.01, 0.40, z], [faceX(z, 0.40) - 0.04, 0.40, z]], 0.02); tube([[X0 - 0.02, 0.78, z], [faceX(z, 0.78) - 0.02, 0.78, z]], 0.016);
        tube([[X0, 0.30, z], [X0 - 0.06, 0.26, z], [0.86, 0.24, z]], 0.026);
      }
      mirror(gloss, og, ig); mirror(rubber, or, ir);
      for (const y of [0.50, 0.78]) { const p = []; for (let k = 0; k <= 10; k++) { const z = lerp(-0.355, 0.355, k / 10); p.push([X0 + (y > 0.6 ? 0.01 : 0.018) + 0.006 * Math.cos(PI * z / 0.71), y, z]); } sweep(gloss, p, [[0.012, 0.03], [0.012, -0.03], [-0.012, -0.03], [-0.012, 0.03]], () => [1, 0, 0], false); }
    }
    // ---- driver's (left) A-pillar spotlight: chrome lamp head, clear lens, swivel post through the pillar ----
    { const x = -0.64, y = 1.05, z = -(sideZ(x, 1.0) + 0.01);
      chrome.add(new T.CylinderGeometry(0.06, 0.068, 0.12, 24).rotateZ(PI / 2), M4(x + 0.02, y + 0.06, z - 0.07));
      chrome.add(new T.SphereGeometry(0.068, 20, 10, 0, 2 * PI, 0, PI / 2).rotateZ(PI / 2), M4(x - 0.04, y + 0.06, z - 0.07));
      lampN.col = [0.6, 0.62, 0.65]; lampN.add(new T.CircleGeometry(0.057, 24).rotateY(PI / 2), M4(x + 0.081, y + 0.06, z - 0.07));
      chrome.add(new T.TorusGeometry(0.059, 0.006, 6, 24).rotateY(PI / 2), M4(x + 0.081, y + 0.06, z - 0.07));
      chrome.add(new T.CylinderGeometry(0.012, 0.012, 0.09, 10), M4(x + 0.01, y + 0.01, z - 0.07)); chrome.add(new T.CylinderGeometry(0.012, 0.012, 0.11, 10).rotateX(PI / 2), M4(x, y - 0.03, z - 0.02)); }
    // ---- rear: blank plate in a pocket, plate lamps, dual tailpipes (right), reflectors; third brake lamp; antennas ----
    { const P = (z, y) => [rearX(z, y) - 0.004, y, z], s1 = plate.p.length / 3, y0 = 0.80, y1 = 0.952; plate.col = [0.8, 0.82, 0.85];
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 6; i++) { const z = lerp(-0.1525, 0.1525, i / 6), y = lerp(y0, y1, j / 4), q = P(z, y), n = nrm3(gradR(y, z, [0, 0, 0])); plate.v(q[0], q[1], q[2], n[0], n[1], n[2]); }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = s1 + j * 7 + i; plate.tri(a, a + 1, a + 8); plate.tri(a, a + 8, a + 7); }
      const fr = [[-0.172, y0 - 0.018], [0.172, y0 - 0.018], [0.172, y1 + 0.02], [-0.172, y1 + 0.02]], fp = []; for (let k = 0; k < 4; k++) for (let t = 0; t < 8; t++) { const A = fr[k], C = fr[(k + 1) % 4]; fp.push([lerp(A[0], C[0], t / 8), lerp(A[1], C[1], t / 8)]); }
      sweep(trim, fp.map((q) => [rearX(q[0], q[1]) - 0.002, q[1], q[0]]), [[0.006, 0.012], [0.006, -0.012], [-0.004, -0.012], [-0.004, 0.012]], () => [-1, 0, 0], true);
      lampN.col = [1, 0.95, 0.85]; for (const z of [-0.07, 0.07]) lampN.add(new T.BoxGeometry(0.004, 0.006, 0.04), M4(rearX(z, y1 + 0.03) - 0.002, y1 + 0.03, z));
      for (const z of [0.40, 0.52]) { chrome.add(new T.CylinderGeometry(0.03, 0.032, 0.12, 20, 1, true).rotateZ(PI / 2), M4(-4.20, 0.265, z)); under.add(new T.CircleGeometry(0.028, 16).rotateY(-PI / 2), M4(-4.24, 0.265, z)); }
      const [or, ir] = mark(lampN); lampN.col = TB; for (const z of [0.86]) lampN.add(new T.BoxGeometry(0.005, 0.028, 0.10), M4(rearX(z, 0.55) - 0.004, 0.55, z)); mirror(lampN, or, ir);
      brake.add(new T.BoxGeometry(0.02, 0.03, 0.24), M4(-2.97, topY(-2.97, 0) - 0.045, 0, 0, 0, -0.55)); trim.add(new T.BoxGeometry(0.04, 0.04, 0.28), M4(-2.99, topY(-2.99, 0) - 0.06, 0, 0, 0, -0.55));
      for (const [x, z, h] of [[-2.28, 0.18, 0.09], [-2.28, -0.18, 0.09], [-3.62, 0.42, 0.72]]) { const y = topY(x, Math.abs(z)); trim.add(new T.CylinderGeometry(0.018, 0.022, 0.02, 12), M4(x, y + 0.008, z)); trim.add(new T.CylinderGeometry(0.0028, 0.0035, h, 6), M4(x, y + h / 2, z)); }
      // wipers parked on the cowl
      for (const [z0, z1, dy] of [[-0.68, 0.02, 0.012], [-0.05, 0.60, 0.02]]) { const path = []; for (let k = 0; k <= 16; k++) { const z = lerp(z0, z1, k / 16), x = GW(-0.79 + 0.085 * (z / 0.75) * (z / 0.75)) - 0.03 - dy * 0.6; path.push([x, topY(x, Math.abs(z)) + 0.012 + dy * 0.3, z]); } sweep(trim, path, [[0.009, 0.004], [0.009, -0.004], [-0.004, -0.007], [-0.004, 0.007]], () => [0, 1, 0], false); }
    }
    barBody(trim, hlens);
    const im = ['inter', 'interWheel', 'chrome', 'glass'].map((k) => [bl[k], bl[k].p.length / 3]);
    interior(bl);
    for (const [b, o] of im) for (let i = o; i < b.p.length / 3; i++) b.p[i * 3] = GW(b.p[i * 3]);      // the cabin moved forward with GW
  }

  // ================================================================ interior ================================================================
  // driver (left) at z = -0.42; steering-wheel centre (shape frame) and the eye are also given to BD.makeCockpit
  const WHEEL = [-1.47, 0.97, -0.42], EYE_Y = 1.19, WHEEL_AT = [WHEEL[0] + 0.30, WHEEL[1], WHEEL[2]];
  function interior(bl) {
    const { inter, interWheel, chrome, glass } = bl, lamp = { add: (g, m) => inter.add(g, m), set col(c) { inter.col = c; } };
    const C = (r, g, b) => { inter.col = [r, g, b === undefined ? r : b]; }, box = (x, y, z, sx, sy, sz, rz, ry) => inter.add(new T.BoxGeometry(sx, sy, sz), M4(x, y, z, 0, ry || 0, rz || 0));
    const G1 = 0.045, G2 = 0.03;
    // floor, carpet and transmission tunnel
    C(0.028); box(-2.05, 0.31, 0, 2.6, 0.03, 1.6); C(0.032); box(-1.7, 0.38, 0, 1.5, 0.14, 0.32);
    // dash: two-tier body across the car (side profile extruded along z), the upper pad, the glovebox door, vent outlets
    C(G1); slab(inter, [[-0.80, 0.975], [-0.94, 0.99], [-1.10, 1.0], [-1.17, 0.995], [-1.19, 0.975], [-1.18, 0.93], [-1.14, 0.86], [-1.08, 0.70], [-0.98, 0.56], [-0.86, 0.50], [-0.80, 0.62]], 1.56, 0.02, M4(0, 0, 0));
    C(0.055); slab(inter, [[-1.0, 1.0], [-1.17, 0.998], [-1.20, 0.98], [-1.205, 0.955], [-1.10, 0.985]], 1.5, 0.006, M4(0, 0, 0));
    C(0.05); box(-1.19, 0.83, 0.42, 0.03, 0.15, 0.40); C(0.035); box(-1.205, 0.90, 0.42, 0.01, 0.006, 0.30);
    C(0.02); for (const z of [-0.72, -0.13, 0.13, 0.72]) { box(-1.19, 0.935, z, 0.02, 0.055, 0.12); C(0.08); for (let k = 0; k < 4; k++) box(-1.198, 0.916 + k * 0.012, z, 0.006, 0.004, 0.11); C(0.02); }
    // instrument cluster: hood over the binnacle, four gauge faces with rings (the live needles are the cockpit's)
    C(0.04); slab(inter, [[-1.10, 0.995], [-1.21, 1.035], [-1.27, 1.032], [-1.29, 1.01], [-1.25, 0.99], [-1.18, 0.985]], 0.46, 0.012, M4(0, 0, WHEEL[2]));
    C(0.012); box(-1.205, 0.945, WHEEL[2], 0.012, 0.09, 0.40);
    for (const [z, r] of [[-0.09, 0.05], [0.09, 0.05], [-0.18, 0.025], [0.18, 0.025]]) { chrome.add(new T.TorusGeometry(r * 0.85, 0.004, 6, 24).rotateY(-PI / 2), M4(-1.212, 0.945, WHEEL[2] + z)); lamp.col = [0.04, 0.05, 0.07]; lamp.add(new T.CircleGeometry(r * 0.85, 24).rotateY(-PI / 2), M4(-1.211, 0.945, WHEEL[2] + z)); }
    // centre stack: radio and climate panel, then the police console between the seats with radio heads and a switch box
    C(0.03); box(-1.20, 0.80, 0, 0.06, 0.26, 0.26); C(0.012); box(-1.235, 0.86, 0, 0.012, 0.07, 0.20); lamp.col = [0.05, 0.12, 0.18]; lamp.add(new T.PlaneGeometry(0.09, 0.025).rotateY(-PI / 2), M4(-1.242, 0.865, 0));
    C(0.05); for (const z of [-0.07, 0, 0.07]) box(-1.24, 0.75, z, 0.02, 0.025, 0.025);
    C(0.035); box(-1.62, 0.50, 0, 0.60, 0.20, 0.26); C(0.02); slab(inter, [[-1.33, 0.60], [-1.36, 0.73], [-1.42, 0.75], [-1.92, 0.66], [-1.92, 0.60]], 0.22, 0.01, M4(0, 0, 0));
    C(0.012); for (const [x, y] of [[-1.42, 0.725], [-1.58, 0.70], [-1.74, 0.675]]) { box(x, y, 0, 0.11, 0.04, 0.18, -0.15); lamp.col = [0.15, 0.06, 0.01]; lamp.add(new T.PlaneGeometry(0.06, 0.012).rotateX(-PI / 2 + 0.15), M4(x, y + 0.021, 0.03)); lamp.col = [0.02, 0.1, 0.03]; lamp.add(new T.CircleGeometry(0.004, 8).rotateX(-PI / 2 + 0.15), M4(x - 0.02, y + 0.021, -0.06)); }
    // laptop on a pole mount, angled to the driver
    C(0.06); inter.add(new T.CylinderGeometry(0.014, 0.014, 0.36, 10), M4(-1.58, 0.82, 0.05)); box(-1.54, 1.0, 0.04, 0.05, 0.02, 0.06);
    C(0.025); { const m = M4(-1.53, 1.02, 0.02, 0, 0.55, 0.0); inter.add(new T.BoxGeometry(0.24, 0.022, 0.30), m); const m2 = new T.Matrix4().copy(m).multiply(M4(-0.12, 0.10, 0, 0, 0, 1.35)); inter.add(new T.BoxGeometry(0.21, 0.012, 0.29), m2); lamp.col = [0.06, 0.1, 0.16]; lamp.add(new T.PlaneGeometry(0.18, 0.25).rotateX(-PI / 2).rotateZ(0), new T.Matrix4().copy(m2).multiply(M4(0, 0.0065, 0))); }
    // steering column, column shifter, pedals
    C(0.03); inter.add(new T.CylinderGeometry(0.04, 0.05, 0.36, 12).rotateZ(PI / 2 - 0.38), M4(WHEEL[0] + 0.21, WHEEL[1] - 0.08, WHEEL[2]));
    C(0.05); inter.add(new T.CylinderGeometry(0.007, 0.008, 0.2, 8).rotateX(PI / 2 - 0.35), M4(WHEEL[0] + 0.12, WHEEL[1] - 0.05, WHEEL[2] + 0.12)); C(0.08); inter.add(new T.SphereGeometry(0.016, 10, 8), M4(WHEEL[0] + 0.1, WHEEL[1] - 0.02, WHEEL[2] + 0.21));
    C(0.06); for (const [z, w] of [[-0.50, 0.05], [-0.38, 0.11]]) box(-1.02, 0.45, z, 0.02, 0.07, w, 0.4);
    // front bucket seats: cushion with bolsters, backrest, headrest (dark cloth)
    for (const z of [-0.42, 0.42]) {
      C(0.05, 0.05, 0.055); slab(inter, [[-1.88, 0.56], [-2.40, 0.55], [-2.42, 0.47], [-1.90, 0.46], [-1.86, 0.50]], 0.50, 0.03, M4(0, 0, z));
      C(0.045, 0.045, 0.05); for (const s of [-1, 1]) slab(inter, [[-1.92, 0.58], [-2.38, 0.60], [-2.40, 0.52], [-1.94, 0.52]], 0.07, 0.025, M4(0, 0, z + s * 0.22));
      C(0.05, 0.05, 0.055); slab(inter, [[-2.36, 0.55], [-2.44, 0.55], [-2.60, 1.13], [-2.52, 1.15]], 0.50, 0.035, M4(0, 0, z));
      C(0.045, 0.045, 0.05); for (const s of [-1, 1]) slab(inter, [[-2.33, 0.60], [-2.43, 0.58], [-2.56, 1.05], [-2.46, 1.07]], 0.07, 0.025, M4(0, 0, z + s * 0.22));
      C(0.05, 0.05, 0.055); slab(inter, [[-2.55, 1.19], [-2.66, 1.18], [-2.68, 1.36], [-2.59, 1.37]], 0.27, 0.03, M4(0, 0, z)); C(0.07); for (const s of [-1, 1]) inter.add(new T.CylinderGeometry(0.006, 0.006, 0.05, 6), M4(-2.59, 1.15, z + s * 0.08, 0, 0, 0.2));
    }
    // prisoner partition: steel lower panel, a frame, the clear upper screen with a sliding window, behind the front seats
    { const xp = -2.74; C(0.04); box(xp, 0.66, 0, 0.02, 0.36, 1.40); C(0.07); for (const z of [-0.66, 0, 0.66]) box(xp, 1.10, z, 0.03, 0.52, 0.03); box(xp, 1.37, 0, 0.03, 0.03, 1.30); box(xp, 0.85, 0, 0.03, 0.03, 1.40);
      C(0.05); for (let k = -6; k <= 6; k++) box(xp - 0.006, 0.66, k * 0.11, 0.004, 0.32, 0.006);
      glass.add(new T.PlaneGeometry(1.30, 0.50).rotateY(PI / 2), M4(xp, 1.11, 0)); C(0.08); box(xp - 0.02, 1.135, 0.2, 0.006, 0.36, 0.006); box(xp - 0.02, 1.135, -0.2, 0.006, 0.36, 0.006); }
    // moulded rear bench (hard plastic) and the parcel shelf
    C(0.06, 0.06, 0.065); slab(inter, [[-2.90, 0.58], [-3.30, 0.56], [-3.32, 0.46], [-2.92, 0.46]], 1.36, 0.04, M4(0, 0, 0)); slab(inter, [[-3.24, 0.56], [-3.34, 0.56], [-3.40, 1.0], [-3.32, 1.02]], 1.30, 0.04, M4(0, 0, 0));
    C(0.03); box(-3.48, 1.045, 0, 0.22, 0.02, 1.2, 0.05);
    // rear-view mirror, sun visors, dome light, the spotlight's handle on the driver's pillar
    C(0.035); box(-1.60, 1.32, 0, 0.03, 0.07, 0.26); box(-1.64, 1.36, 0, 0.02, 0.05, 0.03); C(0.16, 0.18, 0.2); inter.add(new T.PlaneGeometry(0.24, 0.055).rotateY(-PI / 2), M4(-1.616, 1.32, 0));
    C(0.07); for (const z of [-0.36, 0.36]) box(-1.74, 1.37, z, 0.17, 0.015, 0.32, 0.12);
    C(0.12); box(-2.0, 1.435, 0, 0.12, 0.01, 0.2);
    C(0.05); inter.add(new T.CylinderGeometry(0.008, 0.008, 0.2, 8).rotateX(PI / 2), M4(-1.03, 1.08, -0.80)); inter.add(new T.BoxGeometry(0.02, 0.1, 0.025), M4(-1.03, 1.03, -0.71));
    // steering wheel seen from outside (four spokes); the cockpit view uses BD.makeCockpit's articulated wheel instead
    const wm = M4(WHEEL[0], WHEEL[1], WHEEL[2], 0, 0, -1.19), wq = new T.Matrix4();
    interWheel.col = [0.03, 0.03, 0.032]; interWheel.add(new T.TorusGeometry(0.19, 0.016, 8, 40).rotateY(PI / 2), wm);
    for (const a of [0.45, PI - 0.45, PI + 0.45, -0.45]) { wq.copy(wm).multiply(M4(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1, a, 0, 0)); interWheel.add(new T.BoxGeometry(0.016, 0.03, 0.16), wq); }
    wq.copy(wm); interWheel.add(new T.CylinderGeometry(0.075, 0.08, 0.05, 24).rotateZ(PI / 2), wq);
  }

  // ================================================================ wheels ================================================================
  // 17 x 7.5 police steel wheel: black barrel and dished disc, ten round vent holes, chrome "dog-dish" centre cap
  function rimGeo(rw) {
    const b = new Bld(true), h = rw / 2, fo = h + 0.004, BK = [0.03, 0.03, 0.032], DK = [0.008, 0.008, 0.009], CH = [0.85, 0.86, 0.88];
    K.lathe(b, [[0.214, fo - 0.012], [0.224, fo - 0.004], [0.2285, fo], [0.2295, fo - 0.008], [0.222, fo - 0.016]], 56, BK);
    K.lathe(b, [[0.222, fo - 0.016], [0.211, fo - 0.03], [0.207, h * 0.4], [0.192, h * 0.1], [0.192, -h * 0.55], [0.210, -h * 0.8], [0.224, -h * 0.98]], 40, BK);
    K.lathe(b, [[0.207, fo - 0.032], [0.196, fo - 0.034], [0.18, fo - 0.036], [0.166, fo - 0.03], [0.155, fo - 0.026], [0.142, fo - 0.03], [0.128, fo - 0.034], [0.115, fo - 0.03],
      [0.104, fo - 0.022], [0.094, fo - 0.016], [0.06, fo - 0.016], [0.0, fo - 0.016]], 48, BK);
    for (let k = 0; k < 10; k++) { const a = k * 2 * PI / 10 + PI / 10, r = 0.168; b.col = DK; b.add(new T.CircleGeometry(0.019, 16), M4(Math.cos(a) * r, Math.sin(a) * r, fo - 0.03)); b.col = [0.05, 0.05, 0.052]; b.add(new T.RingGeometry(0.019, 0.023, 16), M4(Math.cos(a) * r, Math.sin(a) * r, fo - 0.0295)); }
    K.lathe(b, [[0.0, fo + 0.014], [0.035, fo + 0.013], [0.062, fo + 0.008], [0.082, fo - 0.001], [0.094, fo - 0.01], [0.098, fo - 0.016], [0.092, fo - 0.018]], 48, CH);
    return b.geo();
  }

  // ================================================================ geometry (built once) ================================================================
  const BODY_KEYS = ['paint', 'paint2', 'under', 'trim', 'gloss', 'chrome', 'glass', 'hlens', 'tlens', 'liner', 'inter', 'interWheel', 'house', 'lampN', 'brake', 'mesh'];
  const VC = ['paint', 'paint2', 'inter', 'interWheel', 'lampN', 'house'];
  let CACHE = null;
  function geometry(s) {
    const key = [s.a, s.track].join();
    if (CACHE && CACHE.key === key) return CACHE;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now(), info = {};
    const bl = {}; for (const k of BODY_KEYS) bl[k] = new Bld(VC.includes(k), k === 'mesh');
    BODY.buildSkin(bl, B.cvNoCut ? [] : regions(), info, {
      cabin: (x, y) => x > -3.06 && x < -0.48 && y > 0.3, noLiner: ['glass', 'hlens', 'tlens'],
      lens: { hlens: ['house', (cx, cy, cz) => (cx < -3 ? [0.026, 0, 0] : cx < 0.86 ? [0, 0, -0.045] : [-0.045, 0, 0]), (cy, cz, cx) => (cx < -3 ? [0.45, 0.45, 0.47] : cz > 0.83 ? [0.95, 0.48, 0.08] : [0.5, 0.51, 0.55])], tlens: ['brake', 0.03, null] },
    });
    parts(bl);
    const body = {}; for (const k of BODY_KEYS) if (bl[k].i.length) body[k] = bl[k].geo();
    // 235/55 R17 on 17 x 7.5 steel wheels; vented discs front (320 mm), rear (300 mm)
    const R = RD, wheel = [{ tyre: K.tyreGeo(R, 0.226, 0.222, { seg: 64 }), rim: rimGeo(0.19), brake: K.brakeGeo(0.16, 0.226, true, { caliper: [0.06, 0.06, 0.065] }), w: 0.226 },
      { tyre: K.tyreGeo(R, 0.226, 0.222, { seg: 64 }), rim: rimGeo(0.19), brake: K.brakeGeo(0.15, 0.226, false, { caliper: [0.06, 0.06, 0.065] }), w: 0.226 }];
    info.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    CACHE = { key, body, wheel, info };
    return CACHE;
  }

  // ================================================================ materials (fresh per build) ================================================================
  function materials(s) {
    const D2 = T.DoubleSide, PO = K.PO, M = {
      // the dark panels: a deep gloss black solid colour under clearcoat (fleet paint, no metallic flake); white: Oxford White
      paint: pbr({ color: lin(s.color), metalness: 0.25, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, side: D2, vertexColors: true }, 1.15, K.paintFix),
      paint2: pbr({ color: lin(0xf0f0ec), metalness: 0, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, side: D2, vertexColors: true }, 0.9, K.paintFix),
      under: new T.MeshLambertMaterial({ color: lin(0x0b0b0c), side: D2 }),
      trim: pbr({ color: lin(0x111113), roughness: 0.64, metalness: 0.05, side: D2 }, 0.5),
      gloss: pbr({ color: lin(0x060607), roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, side: D2 }, 1.1),
      chrome: pbr({ color: lin(0xe9ebee), roughness: 0.07, metalness: 1, side: D2 }, 1.25),
      glass: pbr({ color: lin(0x0e1317), roughness: 0.02, metalness: 0, transmission: 0.45, transparent: true }, 1.05),
      hlens: pbr({ color: lin(0xffffff), roughness: 0.02, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false }, 1.4),
      tlens: pbr({ color: lin(0x6a0408), roughness: 0.05, metalness: 0, transparent: true, opacity: 0.6, clearcoat: 1, clearcoatRoughness: 0.03 }, 1.2),
      liner: new T.MeshLambertMaterial({ color: lin(0x1a1a1b) }),
      inter: new T.MeshLambertMaterial({ vertexColors: true, side: D2 }),
      house: pbr({ vertexColors: true, roughness: 0.18, metalness: 0.9, side: D2 }, 1.1),
      lampN: new T.MeshBasicMaterial(Object.assign({ vertexColors: true }, PO)),
      brake: new T.MeshBasicMaterial({ color: 0x6a0a0a }),
      mesh: pbr({ color: lin(0xffffff), map: K.honeycomb(), roughness: 0.45, metalness: 0.2, side: D2 }, 0.4),
      tyre: pbr({ vertexColors: true, roughness: 0.88, metalness: 0 }, 0.5),
      rim: pbr({ vertexColors: true, roughness: 0.32, metalness: 0.55, side: D2 }, 1.1),
      disc: pbr({ vertexColors: true, roughness: 0.45, metalness: 0.75 }, 0.8),
      barR: new T.MeshBasicMaterial({ vertexColors: true }), barB: new T.MeshBasicMaterial({ vertexColors: true }),
    };
    return K.finishMaterials(M, s, 'cv', ['paint']);
  }

  // ================================================================ light bar ================================================================
  // ponytail: one red and one blue MeshBasic material and two point lights carry the whole flash pattern; per-module patterns
  // (sweeps, takedown and alley lights) would need a module index attribute and a small shader
  const PL = B.policeLights = { on: false, toggle() { PL.on = !PL.on; if (B.game && B.game.toast) B.game.toast(PL.on ? 'Light bar on' : 'Light bar off'); } };
  const BX = -1.76, BHL = 0.60, BDEP = 0.27;
  // the bar's base, roof feet and clear dome go into the body's trim and lens meshes; the red and blue modules are their own meshes
  function barBody(trim, hlens) {
    const x0 = BX, y0 = topY(x0, 0) + 0.01, HL = BHL, dep = BDEP, [ot] = mark(trim);
    slab(trim, K.superPoly(0, 0, dep / 2, HL, 0.25, 48), 0.035, 0.01, M4(x0, y0 + 0.03, 0, PI / 2, 0, 0));
    trim.add(new T.BoxGeometry(0.03, 0.04, 0.1), M4(x0 + dep / 2 - 0.04, y0 + 0.08, 0));
    for (const s of [-1, 1]) { const z = s * 0.56, yr = topY(x0, Math.abs(z)); trim.add(new T.BoxGeometry(0.2, Math.max(y0 + 0.02 - yr, 0.02), 0.04), M4(x0, (y0 + 0.02 + yr) / 2, z)); trim.add(new T.BoxGeometry(0.03, 0.01, 0.10), M4(x0, yr + 0.004, z + s * 0.02)); }
    void ot; hlens.add(new T.SphereGeometry(1, 48, 12, 0, 2 * PI, 0, PI / 2), M4(x0, y0 + 0.045, 0, 0, 0, 0, dep / 2 + 0.008, 0.07, HL + 0.01));
  }
  let BAR = null;
  function barGeometry() {
    if (BAR) return BAR;
    const red = new Bld(true), blue = new Bld(true), x0 = BX, y0 = topY(x0, 0) + 0.01, HL = BHL, dep = BDEP;
    // modules: four reflector cells a side facing forward and four rearward, with corner cells
    const cell = (b, x, z, ry) => { b.col = [0.35, 0.35, 0.38]; b.add(new T.BoxGeometry(0.03, 0.05, 0.11), M4(x, y0 + 0.08, z, 0, ry, 0)); b.col = [1, 1, 1]; for (const dy of [-0.012, 0.012]) b.add(new T.BoxGeometry(0.006, 0.012, 0.09), M4(x + Math.cos(ry) * 0.016, y0 + 0.08 + dy, z - Math.sin(ry) * 0.016, 0, ry, 0)); };
    for (const s of [-1, 1]) {
      const b = s < 0 ? red : blue;
      for (let k = 0; k < 4; k++) { const z = s * (0.12 + k * 0.115); cell(b, x0 + dep / 2 - 0.04, z, 0); cell(b, x0 - dep / 2 + 0.04, z, PI); }
      cell(b, x0 + 0.05, s * (HL - 0.03), s * PI / 2); cell(b, x0 - 0.05, s * (HL - 0.03), s * PI / 2);
    }
    BAR = { red: red.geo(), blue: blue.geo() };
    return BAR;
  }
  function lightBar(g, M, body, driver) {
    const G = barGeometry(), mR = new T.Mesh(G.red, M.barR), mBl = new T.Mesh(G.blue, M.barB); body.add(mR, mBl);
    let lights = null, lit = false; const wantLights = () => driver && B.game && B.game.settings && B.game.settings.quality > 0;
    const OFF_R = 0.16, OFF_B = 0.13;
    M.barR.color.setRGB(OFF_R * 2.2, OFF_R * 0.1, OFF_R * 0.1); M.barB.color.setRGB(OFF_B * 0.15, OFF_B * 0.35, OFF_B * 2.6);
    // flash pattern: a 0.8 s cycle, red double flash then blue double flash, an all-on burst every fourth cycle
    mR.onBeforeRender = () => {
      const on = driver && PL.on, t = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
      let r = 0, bl = 0;
      if (on) { const c = t / 0.8, ph = c - Math.floor(c), burst = (Math.floor(c) & 3) === 3; const fl = (p0) => (ph > p0 && ph < p0 + 0.09) || (ph > p0 + 0.15 && ph < p0 + 0.24); r = fl(0) || (burst && ph > 0.5 && ph < 0.6) ? 1 : 0; bl = fl(0.5) || (burst && ph > 0 && ph < 0.1) ? 1 : 0; }
      if (on) { M.barR.color.setRGB(lerp(OFF_R * 2.2, 3.2, r), lerp(OFF_R * 0.1, 0.25, r), lerp(OFF_R * 0.1, 0.2, r)); M.barB.color.setRGB(lerp(OFF_B * 0.15, 0.25, bl), lerp(OFF_B * 0.35, 0.6, bl), lerp(OFF_B * 2.6, 3.4, bl)); }
      else if (lit) { M.barR.color.setRGB(OFF_R * 2.2, OFF_R * 0.1, OFF_R * 0.1); M.barB.color.setRGB(OFF_B * 0.15, OFF_B * 0.35, OFF_B * 2.6); }
      lit = on;
      if (on && !lights && wantLights()) {
        lights = [new T.PointLight(lin(0xff2010), 0, 22, 2), new T.PointLight(lin(0x1a40ff), 0, 22, 2)];
        lights[0].position.set(BX, 1.95, -0.55); lights[1].position.set(BX, 1.95, 0.55); body.add(lights[0], lights[1]);
      }
      if (lights) { const k = wantLights() && on ? 1 : 0; lights[0].intensity = r * 5 * k; lights[1].intensity = bl * 6.5 * k; }
    };
    mR.frustumCulled = false;
  }

  // ================================================================ build ================================================================
  function build(s, driver) {
    const G = geometry(s), M = materials(s);
    return K.assemble(s, {
      G, M, driver, yOff: s.R - RD, wheelZ: [0.928, 0.932], noseX: XN, tailX: XT, skipDriver: ['interWheel'], matOf: { interWheel: 'inter' },
      hidden: ['glass'], shadow: ['paint', 'paint2', 'trim', 'gloss'],
      dimKeys: ['paint', 'paint2', 'glass', 'chrome', 'gloss', 'trim', 'rim', 'hlens', 'tlens', 'house'],
      mount: new T.Vector3(WHEEL_AT[0], WHEEL_AT[1], WHEEL_AT[2]), eyeY: EYE_Y, tilt: 0.42, gauges: true,
      extra: (g, M2, body) => { lightBar(g, M2, body, driver); },
    });
  }
  B.buildCar = function (s, driver) { return s && s.id === 'crownvic' ? build(s, driver) : prevBuild(s, driver); };
  B.cvInfo = () => CACHE && CACHE.info; B.cvBody = BODY;
  // the light bar key: L while driving (not in menus, photo mode or text fields), only in the Crown Victoria
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyL' || e.repeat || (e.target && e.target.tagName === 'INPUT')) return;
    const G = B.game; if (!G || G.mode !== 'drive' || G.panel || G.photoMode || !G.car || G.car.spec.id !== 'crownvic') return;
    PL.toggle();
  });
  if (typeof requestIdleCallback === 'function' && window.DriftPhysics) requestIdleCallback(() => {
    const e = DriftPhysics.CARS.find((c) => c.id === 'crownvic'); if (e && !CACHE) geometry(DriftPhysics.makeCar(e, false).spec);
  }, { timeout: 9000 });
})();
