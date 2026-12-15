/* Bloomfield Drift — Volkswagen Passat B8 saloon (2015-2019 face, Highline trim: chrome window line, four-bar chrome grille, LED lamps,
   18-inch ten-spoke alloys), in the spec's grey metallic.
   What this file adds: the high-detail model of the Passat. It wraps BD.buildCar: spec.id 'passat' gets this model, every other id still
   goes to the builder before it. Public surface: BD.buildCar(spec, driver) -> { group, wheels[FL,FR,RL,RR], steer[L,R], brake,
   setLights(on, beams), noseX, tailX, cockpit }; +X forward, +Y up, +Z right, origin = CG on the ground.
   How it is made: car_kit.js (the car_e300.js machinery, generalised) lofts one skin through ~300 stations x 49 rows. The size is the
   physics spec's (2,800 mm wheelbase, 4,870 mm long, 1,830 mm wide, 1,490 mm high, 235/45 R18: the North American Passat's numbers,
   about 10 cm longer than the European B8, taken up in the overhangs), the shapes are the B8's, traced by hand from photos and the
   published drawings: the crisp "tornado" shoulder line from the headlamps to the tail lamps, the lower door crease, the bonnet's two
   creases running out of the grille corners, the six-light glasshouse with a chrome surround, two-piece tail lamps across the boot lid.
   Paint is material 'paint' in the spec colour, so the garage paint chips recolour it.
   Parts: four-bar chrome grille running into slim LED headlamps (projector, L-shaped light guide), lower grille with a chrome bar, fog
   lamps, mirrors with indicators, body-colour handles, shut lines, two-piece LED tail lamps, chrome boot strip, blank plate, diffuser
   with chrome exhaust trims, shark fin, wipers, interior with the full-width vent band, analogue clock, cluster, touch screen,
   DSG lever and sports seats.
   No logos, badges, emblems or lettering anywhere: the badge places are plain.
   Budget: ~130k triangles, ~28 draw calls; geometry built once and cached, fresh materials per build.
   Debug: BD.passatInfo(), BD.kitNormals; materials are named 'passat.<part>'. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {}), K = B.carKit;
  if (!T || !K || typeof B.buildCar !== 'function') return;
  const prevBuild = B.buildCar, PI = Math.PI;
  const { mono, sstep, lerp, clamp, lin, sd2, sdLine, M4, nrm3, Bld, fld, sweep, ring, vPatch, mirror, mark, slab, pbr, dens } = K;

  // ================================================================ shape (x forward from the front axle, y up from the ground, z right) ================================================================
  const RD = 0.334, WB = 2.80;
  const XN = 0.95, XT = -3.92, XL = 0.89, XLR = -3.80;
  const xf = mono([[0.19, 0.86], [0.22, 0.895], [0.27, 0.922], [0.33, 0.938], [0.37, 0.945], [0.42, XN], [0.48, 0.949], [0.54, 0.945], [0.60, 0.937], [0.66, 0.927], [0.71, 0.915],
    [0.745, 0.902], [0.76, XL], [0.785, 0.80], [0.83, 0.55], [1.0, -0.4]]);
  const xr = mono([[0.26, -3.70], [0.28, -3.82], [0.32, -3.88], [0.40, -3.908], [0.52, XT], [0.62, -3.917], [0.70, -3.911], [0.75, -3.905], [0.80, -3.896], [0.85, -3.884],
    [0.90, -3.869], [0.95, -3.85], [1.0, -3.83], [1.04, -3.812], [1.068, XLR], [1.09, -3.70], [1.15, -3.4]]);
  // greenhouse placement: the B8's windscreen starts right over the back of the front wheel; the cabin outlines below were drawn
  // 15 cm further back, so their x goes through GW (bonnet compressed, cabin moved forward, deck stretched)
  const GW = (x) => x >= 0.3 ? x : x >= -0.62 ? 0.3 + (x - 0.3) * (0.77 / 0.92) : x >= -3.30 ? x + 0.15 : x >= -3.80 ? -3.15 + (x + 3.30) * (0.65 / 0.50) : x;
  const gw = (k) => k.map((q) => [GW(q[0]), q[1], q[2]]);
  const fT = mono(gw([[XN, 0.42], [0.949, 0.48], [0.945, 0.54], [0.937, 0.60], [0.927, 0.66], [0.915, 0.71], [0.902, 0.745], [XL, 0.76], [0.84, 0.772], [0.70, 0.796],
    [0.50, 0.826], [0.25, 0.86], [0.0, 0.889], [-0.25, 0.912], [-0.45, 0.93], [-0.56, 0.945], [-0.62, 0.968], [-0.70, 1.005], [-0.80, 1.054], [-0.90, 1.103],
    [-1.0, 1.151], [-1.1, 1.198], [-1.2, 1.244], [-1.3, 1.288], [-1.4, 1.33], [-1.48, 1.362], [-1.55, 1.39], [-1.62, 1.414], [-1.72, 1.44], [-1.85, 1.462],
    [-2.0, 1.478], [-2.15, 1.487], [-2.30, 1.49], [-2.45, 1.486], [-2.58, 1.474], [-2.68, 1.456], [-2.76, 1.432], [-2.86, 1.39], [-2.96, 1.337], [-3.06, 1.28],
    [-3.16, 1.22], [-3.26, 1.16], [-3.34, 1.112], [-3.40, 1.085], [-3.46, 1.074], [-3.60, 1.068], [-3.72, 1.066], [-3.775, 1.07], [XLR, 1.068], [-3.812, 1.04],
    [-3.83, 1.0], [-3.85, 0.95], [-3.869, 0.90], [-3.884, 0.85], [-3.896, 0.80], [-3.905, 0.75], [-3.911, 0.70], [-3.917, 0.62], [XT, 0.52]]));
  const fB = mono([[XN, 0.42], [0.945, 0.37], [0.938, 0.33], [0.922, 0.27], [0.895, 0.22], [0.86, 0.19], [0.7, 0.175], [0.4, 0.16], [0.0, 0.155], [-2.8, 0.155], [-3.2, 0.17],
    [-3.5, 0.20], [-3.70, 0.26], [-3.82, 0.28], [-3.88, 0.32], [-3.908, 0.40], [XT, 0.52]]);
  // junction of side and top: the bonnet edge at the front, then the tornado line (a crisp shoulder crease) to the boot lip
  const fyJ = mono([[XL, 0.76], [0.84, 0.762], [0.78, 0.766], [0.70, 0.774], [0.50, 0.796], [0.25, 0.822], [0.0, 0.848], [-0.5, 0.868], [-1.0, 0.88], [-1.5, 0.887],
    [-2.0, 0.892], [-2.5, 0.897], [-3.0, 0.905], [-3.35, 0.915], [-3.55, 0.94], [-3.68, 0.985], [-3.76, 1.04], [XLR, 1.068]]);
  const fzJ = mono([[0.95, 0.80], [0.75, 0.865], [0.45, 0.895], [0.0, 0.906], [-1.5, 0.91], [-2.8, 0.912], [-3.35, 0.905], [-3.65, 0.885], [-3.92, 0.85]]);
  const fzG = mono(gw([[0.4, 0.74], [0.0, 0.78], [-0.5, 0.80], [-0.8, 0.822], [-1.5, 0.83], [-2.5, 0.832], [-2.9, 0.824], [-3.2, 0.80], [-3.5, 0.74], [-3.8, 0.70]]));
  const fyG = mono(gw([[0.4, 0.82], [0.0, 0.87], [-0.5, 0.93], [-0.7, 0.968], [-0.9, 0.982], [-1.5, 0.99], [-2.5, 1.0], [-2.9, 1.012], [-3.2, 1.035], [-3.5, 1.064], [-3.8, 1.07]]));
  const fzR = mono(gw([[0.6, 0.62], [0.0, 0.66], [-0.5, 0.70], [-0.62, 0.715], [-0.9, 0.70], [-1.3, 0.665], [-1.6, 0.635], [-2.0, 0.625], [-2.6, 0.625], [-2.9, 0.61],
    [-3.2, 0.592], [-3.45, 0.58], [-3.8, 0.56]]));
  const fdR = mono(gw([[0.6, 0.028], [0.0, 0.022], [-0.5, 0.02], [-0.8, 0.026], [-1.2, 0.04], [-1.6, 0.058], [-2.3, 0.064], [-2.8, 0.06], [-3.2, 0.044], [-3.45, 0.024], [-3.8, 0.02]]));
  const fP = mono(gw([[0.6, 2.0], [-0.6, 2.1], [-1.0, 2.8], [-1.6, 3.0], [-2.6, 3.0], [-3.1, 2.6], [-3.5, 2.2], [-3.9, 2.0]]));
  const fyL = mono([[1.0, 0.56], [0.0, 0.535], [-1.4, 0.528], [-2.8, 0.53], [-3.9, 0.55]]);
  const fcL = mono([[0.38, 0], [0.05, 1], [-2.42, 1], [-2.78, 0]]);
  const fzM = mono([[1.0, 0.85], [0.6, 0.893], [0.2, 0.902], [0.0, 0.903], [-1.5, 0.900], [-2.8, 0.903], [-3.5, 0.898], [-3.92, 0.87]]);
  const fzS = mono([[1.0, 0.83], [0.4, 0.875], [0.0, 0.882], [-2.8, 0.882], [-3.5, 0.876], [-3.92, 0.85]]);
  const QF = (y, o) => { const t = sstep(0.40, 0.70, y); o[0] = lerp(0.13, 0.12, t); o[1] = 2.6; o[2] = 0.70; return o; };
  const QR = (y, o) => { const t = sstep(0.96, 1.06, y); o[0] = lerp(0.09, 0.06, t); o[1] = lerp(2.4, 1.5, t); o[2] = lerp(0.70, 0.56, t); return o; };
  // the bonnet's centre panel stands 8 mm proud of its flanks; two crisp creases run back from the grille corners (u = z / rail z)
  const dome = (x, u) => 0.008 * (1 - sstep(0.56, 0.66, Math.abs(u))) * sstep(-0.62, -0.35, x) * (1 - sstep(0.80, 0.88, x));
  const D = {
    XN, XT, XL, XLR, xf, xr, fT, fB, fyJ, fzJ, fzG, fyG, fzR, fdR, fP, fyL, fcL, fzM, fzS, QF, QR, dome,
    wF: (x) => sstep(0.56, 0.80, x), wR: (x) => 1 - sstep(-3.76, -3.55, x),
    rj: (x) => x > 0.55 ? lerp(0.004, 0.016, sstep(0.55, 0.8, x)) : x < -3.5 ? lerp(0.004, 0.014, 1 - sstep(-3.75, -3.5, x)) : 0.004,
    rb: (x) => lerp(0.04, 0.035, sstep(0.3, 0.6, x)),
    h: (x) => x > XN - 0.05 ? 0.003 : x > XL + 0.02 ? 0.005 : x > XL - 0.02 ? 0.0015 : x > 0.5 ? 0.009 : x > -3.6 ? (x > -0.8 || x < -3.2 ? 0.026 : 0.032) : x > XLR + 0.03 ? 0.009 : x > XLR - 0.02 ? 0.002 : 0.004,
    botBow: 0.02, botW: 0.85, KF: 0.1, KR: 0.08, yM: 0.5, creaseOut: 0.007, glassBow: 0.012,
    sideKnots: (c) => [[0.10, c.zS - 0.12], [0.22, c.zS], [0.32, c.zS + 0.014], [0.50, c.zM]],
  };
  const BODY = K.body(D), { sideZ, topY, faceX, rearX, gradR } = BODY;

  // ================================================================ outlines ================================================================
  const arch = (cx, r) => { const o = []; for (let k = 0; k <= 30; k++) { const a = -0.26 + k / 30 * (PI + 0.52); o.push([cx + r * Math.cos(a), RD + r * Math.sin(a)]); } o.push([cx - r * Math.cos(0.26), -0.3], [cx + r * Math.cos(0.26), -0.3]); return o; };
  const OL = {
    archF: arch(0, 0.388), archR: arch(-WB, 0.388),
    dlo: gw([[-0.712, 0.985], [-0.80, 1.035], [-0.90, 1.09], [-1.0, 1.145], [-1.1, 1.2], [-1.2, 1.252], [-1.3, 1.30], [-1.4, 1.342], [-1.48, 1.368], [-1.56, 1.384],
      [-1.70, 1.41], [-1.90, 1.42], [-2.15, 1.423], [-2.40, 1.416], [-2.58, 1.40], [-2.70, 1.374], [-2.80, 1.33], [-2.90, 1.27], [-3.0, 1.19], [-3.08, 1.11],
      [-3.125, 1.055], [-3.13, 1.03], [-3.10, 1.018], [-2.6, 1.008], [-2.0, 1.0], [-1.4, 0.995], [-0.9, 0.99], [-0.76, 0.988]]),
    head: [[0.428, 0.748], [0.60, 0.752], [0.74, 0.75], [0.82, 0.742], [0.862, 0.726], [0.872, 0.708], [0.855, 0.695], [0.80, 0.684], [0.66, 0.668], [0.50, 0.656],
      [0.44, 0.655], [0.426, 0.668]],
    headS: [[0.68, 0.78], [1.2, 0.78], [1.2, 0.6], [0.68, 0.6], [0.665, 0.69]],
    grille: [[0.40, 0.748], [0.2, 0.75], [0, 0.751], [-0.2, 0.75], [-0.40, 0.748], [-0.418, 0.738], [-0.42, 0.612], [-0.405, 0.60], [-0.2, 0.598], [0, 0.597],
      [0.2, 0.598], [0.405, 0.60], [0.42, 0.612], [0.418, 0.738]],
    // the lower intake: one wide, thin black band low on the bumper (fog lamps are slits at its ends)
    lower: [[0.60, 0.355], [0.3, 0.362], [0, 0.364], [-0.3, 0.362], [-0.60, 0.355], [-0.70, 0.34], [-0.72, 0.305], [-0.69, 0.275], [-0.3, 0.264], [0, 0.262],
      [0.3, 0.264], [0.69, 0.275], [0.72, 0.305], [0.70, 0.34]],
    tailR: [[0.36, 1.03], [0.60, 1.034], [0.78, 1.03], [0.85, 1.02], [0.882, 0.995], [0.892, 0.955], [0.888, 0.915], [0.87, 0.893], [0.82, 0.886], [0.60, 0.884], [0.385, 0.886], [0.362, 0.9]],
    tailS: [[-3.62, 1.04], [-3.95, 1.04], [-3.95, 0.884], [-3.70, 0.884], [-3.66, 0.93], [-3.63, 0.99]],
  };

  // ================================================================ regions ================================================================
  function regions() {
    const R = [], reg = K.region(R);
    for (const a of [OL.archF, OL.archR]) { const g = sd2(a); reg(null, 9, [-3.3, 0.5, -0.1, 0.8, 0.55, 1.2], fld((x, y) => g(x, y)), fld((x, y, z) => 0.58 - z, false)); }
    // side windows: chrome surround 12 mm, black seal 4 mm, glass; black B-pillar; black divider ahead of the C-pillar quarter glass
    const dl = sd2(OL.dlo), dlo = fld((x, y) => dl(x, y)), dlo1 = fld((x, y) => dl(x, y) + 0.012), dlo2 = fld((x, y) => dl(x, y) + 0.016), zs = fld((x, y, z) => 0.55 - z, false), bx = [-3.1, -0.53, 0.95, 1.44, 0.5, 0.95];
    reg('chrome', 4, bx, dlo, zs); reg('gloss', 5, bx, dlo1, zs); reg('glass', 6, bx, dlo2, zs);
    const bF = fld(sdLine(-1.505, 1.0, -1.51, 1.41)), bR = fld(sdLine(-1.615, 1.41, -1.61, 1.0)), qF = fld(sdLine(-2.64, 1.0, -2.615, 1.40)), qR = fld(sdLine(-2.585, 1.40, -2.61, 1.0));
    reg('gloss', 7, bx, dlo1, zs, [bF, -1], [bR, -1]); reg('gloss', 7, bx, dlo1, zs, [qF, -1], [qR, -1]);
    const xb = (z) => GW(-0.62 + 0.09 * (z / 0.66) * (z / 0.66)), xtp = (z) => GW(-1.56 - 0.04 * (z / 0.58) * (z / 0.58)), xbr = (z) => GW(-0.555 + 0.05 * (z / 0.72) * (z / 0.72));
    const wB = fld((x, y, z) => x - xb(z)), wT = fld((x, y, z) => xtp(z) - x), wS = fld((x, y, z) => z - D.fzR(x) + 0.028), up = fld((x, y) => 0.93 - y, false);
    const wB2 = fld((x, y, z) => x - xb(z) + 0.03), wT2 = fld((x, y, z) => xtp(z) - x + 0.065), wS2 = fld((x, y, z) => z - D.fzR(x) + 0.052), wbx = [-1.53, -0.36, 0.9, 1.46, 0, 0.8];
    reg('gloss', 4, wbx, wB, wT, wS, up); reg('glass', 5, wbx, wB2, wT2, wS2, up);
    const cw = fld((x, y, z) => x - xbr(z)); reg('trim', 4, [-0.55, -0.33, 0.9, 1.02, 0, 0.78], cw, [wB, -1], up, fld((x, y, z) => z - 0.76, false));
    const xrt = (z) => GW(-2.74 + 0.05 * (z / 0.55) * (z / 0.55)), xrb = (z) => GW(-3.405 + 0.07 * (z / 0.58) * (z / 0.58)), rbx = [-3.45, -2.5, 1.04, 1.46, 0, 0.78];
    const rT = fld((x, y, z) => x - xrt(z)), rB = fld((x, y, z) => xrb(z) - x), rS = fld((x, y, z) => z - D.fzR(x) + 0.03);
    const rT2 = fld((x, y, z) => x - xrt(z) + 0.055), rB2 = fld((x, y, z) => xrb(z) - x + 0.03), rS2 = fld((x, y, z) => z - D.fzR(x) + 0.055);
    reg('gloss', 4, rbx, rT, rB, rS, up); reg('glass', 5, rbx, rT2, rB2, rS2, up);
    const fv = (poly, xmin) => { const g = sd2(poly); return [fld((x, y, z) => g(z, y)), fld((x) => xmin - x, false)]; };
    const hs = sd2(OL.headS); reg('hlens', 6, [0.6, 1.0, 0.6, 0.8, 0.4, 0.92], ...fv(OL.head, 0.6), fld((x, y) => hs(x, y)));
    reg(null, 6, [0.8, 1.0, 0.59, 0.79, 0, 0.44], ...fv(OL.grille, 0.8));
    reg(null, 6, [0.6, 1.0, 0.25, 0.38, 0, 0.75], ...fv(OL.lower, 0.6));
    const tr = sd2(OL.tailR), ts = sd2(OL.tailS);
    reg('tlens', 6, [-3.95, -3.6, 0.87, 1.05, 0.34, 0.92], fld((x, y, z) => tr(z, y)), fld((x) => x + 3.78, false));
    reg('tlens', 6, [-3.95, -3.6, 0.87, 1.05, 0.7, 0.92], fld((x, y) => ts(x, y)), fld((x, y, z) => 0.72 - z, false), fld((x) => -3.78 - x, false));
    // chrome strip across the boot lid under the lamps; black diffuser with a chrome bar; red reflectors in the bumper corners
    const dtop = mono([[0, 0.30], [0.5, 0.298], [0.75, 0.285]]);
    reg('trim', 5, [-3.95, -3.6, 0.15, 0.31, 0, 0.8], fld((x, y, z) => y - dtop(z)), fld((x, y, z) => z - 0.78), fld((x) => x + 3.75, false));
    const rf = K.sdRBox(0.80, 0.47, 0.05, 0.012, 0.01); reg('refl', 6, [-3.95, -3.6, 0.44, 0.5, 0.7, 0.9], fld((x, y, z) => rf(z, y)), fld((x) => x + 3.75, false));
    return R;
  }

  // ================================================================ parts ================================================================
  const TB = [5, 0.16, 0.1], AMB = [4.5, 2.1, 0.25];
  function parts(bl) {
    const { paint, trim, gloss, chrome, house, lamp, lampN, brake, under, inter, mesh } = bl;
    for (const poly of [OL.archF, OL.archR]) K.archWells(paint, under, sideZ, poly.filter((q) => q[1] > 0.2), RD, 0.6);
    // ---- grille: four chrome bars running from lamp to lamp over a black mesh; the badge place is left plain ----
    { const [oc, ic] = mark(chrome);
      vPatch(mesh, OL.grille, (z, y) => faceX(z, y) - 0.04, 1, 0.02, 0.02, 34);
      for (const [y, t] of [[0.734, 0.0065], [0.697, 0.0055], [0.66, 0.0055], [0.623, 0.0055]]) {
        const path = []; for (let z = 0; z <= 0.50 + 1e-6; z += 0.025) path.push([faceX(Math.min(z, 0.43), y) - 0.008 - (z > 0.43 ? (z - 0.43) * 0.6 : 0), y, z]);
        sweep(chrome, path, [[0.006, t], [0.009, 0], [0.006, -t], [-0.02, -t], [-0.02, t]], () => [1, 0, 0], false);
      }
      mirror(chrome, oc, ic);
      // grille surround: thin chrome at the bottom edge only (the bonnet closes the top)
      const [o2, i2] = mark(chrome), bot = []; for (let z = 0; z <= 0.42; z += 0.02) bot.push([faceX(z, 0.60) - 0.004, 0.60, z]); sweep(chrome, bot, [[0.004, 0.004], [0.006, 0], [0.004, -0.004], [-0.01, -0.004], [-0.01, 0.004]], () => [1, 0, 0], false); mirror(chrome, o2, i2);
      // lower intake band: honeycomb set back, a chrome strip along its top edge
      const [om, iom] = mark(mesh); vPatch(mesh, OL.lower.filter((q) => q[0] >= -1e-6).concat([[0, 0.262]]), (z, y) => faceX(Math.min(z, 0.62), y) - 0.04 - Math.max(0, z - 0.62) * 0.9, 1, 0.02, 0.02, 34); mirror(mesh, om, iom);
      const [o3, i3] = mark(chrome), cb = []; for (let z = 0; z <= 0.64; z += 0.02) cb.push([faceX(z, 0.372) - 0.004, 0.372 - 0.012 * Math.pow(z / 0.64, 3), z]); sweep(chrome, cb, [[0.004, 0.005], [0.006, 0], [0.004, -0.005], [-0.01, -0.005], [-0.01, 0.005]], () => [1, 0, 0], false); mirror(chrome, o3, i3);
    }
    // ---- headlamps: dark chrome housing, projector, an L-shaped LED light guide (DRL), amber side marker ----
    { const [oh, ih] = mark(house), [ol, il] = mark(lamp), [on, inn] = mark(lampN), [oc, ic] = mark(chrome);
      for (const [z, r] of [[0.53, 0.034], [0.68, 0.03]]) {
        const y = 0.708, px = faceX(z, y) - 0.035; house.col = [0.03, 0.035, 0.05]; house.add(new T.SphereGeometry(r * 0.72, 18, 10, 0, 2 * PI, 0, PI / 2).rotateZ(-PI / 2), M4(px, y, z));
        chrome.add(new T.TorusGeometry(r, 0.004, 6, 28).rotateY(PI / 2), M4(px + 0.004, y, z)); house.col = [0.55, 0.56, 0.6]; house.add(new T.CylinderGeometry(r + 0.006, r + 0.01, 0.03, 28, 1, true).rotateZ(PI / 2), M4(px - 0.012, y, z));
        lampN.col = [1, 0.97, 0.9]; lampN.add(new T.CircleGeometry(r * 0.55, 20).rotateY(PI / 2), M4(px + 0.028, y, z));
      }
      const guide = (pts, dz) => { const c = new T.CatmullRomCurve3(pts.map((q) => { const x = faceX(q[0], q[1]) - 0.012 - dz; return new T.Vector3(x, q[1], Math.min(q[0], sideZ(x, q[1]) - 0.012)); })); lamp.col = [0.92, 0.96, 1]; lamp.add(new T.TubeGeometry(c, 40, 0.005, 6, false), new T.Matrix4()); };
      guide([[0.44, 0.667], [0.52, 0.668], [0.66, 0.68], [0.78, 0.694], [0.845, 0.703], [0.862, 0.712]], 0);
      lampN.col = AMB; { const x = 0.76, y = 0.71; lampN.add(new T.BoxGeometry(0.05, 0.014, 0.004), M4(x, y, sideZ(x, y) - 0.014)); }
      mirror(house, oh, ih); mirror(lamp, ol, il); mirror(lampN, on, inn); mirror(chrome, oc, ic); }
    // ---- fog lamps: slim slits at the ends of the lower band, a chrome bar over each ----
    { const [oc, ic] = mark(chrome), [on, inn] = mark(lampN), [oh, ih] = mark(house), y = 0.312;
      const sl = []; for (let z = 0.56; z <= 0.68; z += 0.02) sl.push([faceX(Math.min(z, 0.62), y) - 0.03 - Math.max(0, z - 0.62) * 0.9, y, z]);
      house.col = [0.55, 0.55, 0.58]; sweep(house, sl, [[0.003, 0.016], [0.003, -0.016], [-0.01, -0.016], [-0.01, 0.016]], () => [1, 0, 0], false);
      lampN.col = [0.6, 0.6, 0.58]; sweep(lampN, sl.map((q) => [q[0] + 0.004, q[1], q[2]]), [[0.002, 0.007], [0.002, -0.007], [-0.002, -0.007], [-0.002, 0.007]], () => [1, 0, 0], false);
      chrome.add(new T.BoxGeometry(0.01, 0.005, 0.13), M4(faceX(0.62, 0.333) - 0.02, 0.333, 0.62, 0, -0.35, 0));
      mirror(chrome, oc, ic); mirror(lampN, on, inn); mirror(house, oh, ih); }
    // ---- tail lamps: LED light bars (tail), the brake field, clear reverse section, side marker ----
    { const [on, inn] = mark(lampN), sdT = sd2(OL.tailR);
      for (const y of [0.905, 0.958, 1.01]) {
        let za = 1, zb = 0; for (let z = 0.36; z < 0.80; z += 0.002) if (sdT(z, y) < -0.009) { za = Math.min(za, z); zb = Math.max(zb, z); }
        const path = []; for (let i = 0; i <= 14; i++) { const z = lerp(za, zb, i / 14); path.push([rearX(z, y) + 0.01, y, z]); }
        lampN.col = TB; sweep(lampN, path, [[0.002, 0.0035], [0.002, -0.0035], [-0.004, -0.0035], [-0.004, 0.0035]], () => [-1, 0, 0], false);
      }
      for (const y of [0.905, 0.958]) { const path = []; for (let i = 0; i <= 6; i++) { const x = lerp(-3.68, -3.745, i / 6); path.push([x, y, sideZ(x, y) - 0.01]); } sweep(lampN, path, [[0.002, 0.0035], [0.002, -0.0035], [-0.004, -0.0035], [-0.004, 0.0035]], () => [0, 0, 1], false); }
      lampN.col = TB; { const x = -3.86, y = 0.47; lampN.add(new T.BoxGeometry(0.05, 0.016, 0.004), M4(x, y, sideZ(x, y) - 0.002)); }
      mirror(lampN, on, inn); }
    // ---- door mirrors: body-colour cap over a black base, glass, indicator strip ----
    { const [op, ip] = mark(paint), [ot, it] = mark(trim), [oc, ic] = mark(chrome), [on, inn] = mark(lampN), cx = -0.67, cy = 1.04, cz = 0.968, m = M4(cx, cy, cz, 0, 0, 0.05, 0.085, 0.066, 0.11);
      paint.col = [1, 1, 1]; paint.add(new T.SphereGeometry(1, 28, 10, 0, 2 * PI, 0, 0.56 * PI), m); trim.add(new T.SphereGeometry(1, 28, 8, 0, 2 * PI, 0.56 * PI, 0.44 * PI), m);
      chrome.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.062, cy + 0.003, cz + 0.004, 0, 0, 0.05, 1, 0.045, 0.072));
      trim.add(new T.CircleGeometry(1, 28).rotateY(-PI / 2), M4(cx - 0.06, cy + 0.003, cz + 0.004, 0, 0, 0.05, 1, 0.05, 0.08));
      lampN.col = AMB; const ip2 = []; for (let k = 0; k <= 14; k++) { const a = -0.1 + k / 14 * 1.7; ip2.push([cx + 0.085 * Math.cos(a) * 0.99, cy - 0.006, cz + 0.11 * Math.sin(a) * 0.99]); } sweep(lampN, ip2, [[0.003, 0.003], [0.003, -0.003], [-0.003, -0.003], [-0.003, 0.003]], () => [0, 1, 0], false);
      trim.add(new T.BoxGeometry(0.1, 0.035, 0.06), M4(-0.64, 0.99, 0.87, 0, 0, 0.1));
      mirror(paint, op, ip); mirror(trim, ot, it); mirror(chrome, oc, ic); mirror(lampN, on, inn); }
    // ---- door handles: body colour grips over dark recesses ----
    { const [op, ip] = mark(paint), [ou, iu] = mark(under);
      for (const [x0, x1] of [[-1.30, -1.495], [-2.37, -2.565]]) {
        const g = [], y = 0.905; for (let k = 0; k <= 12; k++) { const x = lerp(x0, x1, k / 12), w = Math.sin(PI * (0.04 + 0.92 * k / 12)); g.push([x, y, sideZ(x, y) + 0.006 + 0.009 * w]); }
        sweep(paint, g, [[0.012, 0.004], [0.006, 0.011], [-0.004, 0.012], [-0.008, 0], [-0.004, -0.012], [0.006, -0.011]], () => [0, 0, 1], false);
        const cx = (x0 + x1) / 2, s0 = under.p.length / 3; under.v(cx, y - 0.002, sideZ(cx, y) + 0.0012, 0, 0, 1);
        for (let k = 0; k <= 24; k++) { const a = k / 24 * 2 * PI, xx = cx + Math.cos(a) * 0.1, yy = y - 0.002 + Math.sin(a) * 0.024; under.v(xx, yy, sideZ(xx, yy) + 0.0012, 0, 0, 1); if (k) under.tri(s0, s0 + k, s0 + k + 1); }
      }
      mirror(paint, op, ip); mirror(under, ou, iu); }
    // ---- shut lines ----
    { const [ou, iu] = mark(under), W2 = 0.0024;
      const line = (pts, P, nrmOf) => sweep(under, pts.map(P), [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], nrmOf, false);
      const sideP = (q) => [q[0], q[1], sideZ(q[0], q[1])], sideN = () => [0, 0, 1];
      line(dens([[-0.58, 0.975], [-0.55, 0.86], [-0.54, 0.70], [-0.55, 0.50], [-0.555, 0.26]], 4), sideP, sideN);
      line(dens([[-1.56, 0.99], [-1.55, 0.86], [-1.55, 0.60], [-1.555, 0.26]], 5), sideP, sideN);
      line(dens([[-2.96, 1.01], [-2.95, 0.88], [-2.92, 0.80], [-2.84, 0.77], [-2.74, 0.762], [-2.62, 0.74], [-2.52, 0.68], [-2.45, 0.60], [-2.41, 0.50], [-2.39, 0.40], [-2.38, 0.26]], 3), sideP, sideN);
      line(dens([[-0.555, 0.26], [-1.6, 0.255], [-2.38, 0.26]], 8), sideP, sideN);
      line(dens([[0.76, 0.655], [0.62, 0.615], [0.48, 0.58], [0.37, 0.56]], 4), sideP, sideN);
      line(dens([[-3.20, 0.87], [-3.45, 0.86], [-3.68, 0.865]], 4), sideP, sideN);
      const topN = () => [0, 1, 0];
      line(dens([[-0.58, 0.745], [-0.2, 0.75], [0.2, 0.752], [0.5, 0.745], [0.75, 0.735], [0.855, 0.725]], 6), (q) => [q[0], topY(q[0], q[1]) + 0.0004, q[1]], topN);
      line(dens([[-3.45, 0.70], [-3.62, 0.70], [-3.76, 0.69]], 5), (q) => [q[0], topY(q[0], q[1]) + 0.0004, q[1]], topN);
      const rearP = (q) => [rearX(q[0], q[1]) - 0.0005, q[1], q[0]], backN = () => [-1, 0, 0];
      line(dens([[0.59, 1.05], [0.592, 0.95], [0.595, 0.88], [0.58, 0.70], [0.45, 0.688], [0.2, 0.684], [0, 0.684]], 4), rearP, backN);
      line(dens([[0.88, 0.66], [0.7, 0.665], [0.5, 0.668], [0.2, 0.67], [0, 0.67]], 4), rearP, backN);
      const frontP = (q) => [faceX(q[0], q[1]) + 0.0005, q[1], q[0]], fwdN = () => [1, 0, 0];
      line(dens([[0, 0.578], [0.42, 0.582], [0.6, 0.63], [0.76, 0.648]], 4), frontP, fwdN);
      mirror(under, ou, iu);
      const fd = []; for (let k = 0; k <= 32; k++) { const a = k / 32 * 2 * PI, x = -3.30 + 0.085 * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.4), y = 0.81 + 0.075 * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.4); fd.push([x, y, sideZ(x, y)]); }
      sweep(under, fd, [[0.0016, W2], [0.0016, -W2], [0, -W2], [0, W2]], () => [0, 0, 1], true);
    }
    // ---- rear: blank plate on the boot lid, plate lamps, chrome exhaust trims in the diffuser, third brake lamp, shark fin, wipers ----
    { const P = (z, y) => [rearX(z, y) - 0.004, y, z], s1 = inter.p.length / 3, y0 = 0.70, y1 = 0.852; inter.col = [0.8, 0.82, 0.85];
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 6; i++) { const z = lerp(-0.1525, 0.1525, i / 6), y = lerp(y0, y1, j / 4), q = P(z, y), n = nrm3(gradR(y, z, [0, 0, 0])); inter.v(q[0], q[1], q[2], n[0], n[1], n[2]); }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = s1 + j * 7 + i; inter.tri(a, a + 1, a + 8); inter.tri(a, a + 8, a + 7); }
      lampN.col = [1, 0.95, 0.85]; for (const z of [-0.08, 0.08]) lampN.add(new T.BoxGeometry(0.004, 0.006, 0.03), M4(rearX(z, 0.858) - 0.002, 0.858, z));
      const [oc, ic] = mark(chrome), [ot, it] = mark(trim);
      { const zc = 0.56, yc = 0.245, hw = 0.085, hh = 0.03, loop = [];
        for (let k = 0; k < 40; k++) { const a = k / 40 * 2 * PI, ca = Math.cos(a), sa = Math.sin(a), sq = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.3); const z = zc + sq(ca) * (hw - (sa > 0 ? 0.01 * Math.abs(ca) : 0)), y = yc + sq(sa) * hh; loop.push([rearX(z, Math.max(y, 0.29)) - 0.01, y, z]); }
        sweep(chrome, loop, [[0.01, 0.008], [0.014, 0], [0.01, -0.008], [-0.02, -0.008], [-0.02, 0.008]], () => [-1, 0, 0], true);
        const s0 = trim.p.length / 3; trim.v(loop[0][0] + 0.02, yc, zc, -1, 0, 0); for (const q of loop) trim.v(q[0] + 0.015, yc + (q[1] - yc) * 0.8, zc + (q[2] - zc) * 0.88, -1, 0, 0); for (let k = 1; k <= loop.length; k++) trim.tri(s0, s0 + (k % loop.length) + 1, s0 + k); }
      // chrome strip across the boot lid under the lamps, chrome bar along the diffuser
      { const st = []; for (let z = 0; z <= 0.35; z += 0.025) st.push([rearX(z, 0.867) - 0.002, 0.867, z]); sweep(chrome, st, [[0.003, 0.006], [0.004, 0], [0.003, -0.006], [-0.004, -0.006], [-0.004, 0.006]], () => [-1, 0, 0], false);
        const db = []; for (let z = 0; z <= 0.46; z += 0.025) db.push([rearX(z, 0.292) - 0.003, 0.292, z]); sweep(chrome, db, [[0.003, 0.005], [0.004, 0], [0.003, -0.005], [-0.004, -0.005], [-0.004, 0.005]], () => [-1, 0, 0], false); }
      mirror(chrome, oc, ic); mirror(trim, ot, it);
      brake.add(new T.BoxGeometry(0.02, 0.016, 0.26), M4(-2.65, topY(-2.65, 0) - 0.03, 0, 0, 0, -0.4)); trim.add(new T.BoxGeometry(0.03, 0.022, 0.3), M4(-2.64, topY(-2.64, 0) - 0.038, 0, 0, 0, -0.4));
      for (const [z0, z1, dy] of [[-0.54, 0.03, 0.012], [-0.03, 0.5, 0.02]]) { const path = []; for (let k = 0; k <= 16; k++) { const z = lerp(z0, z1, k / 16), x = GW(-0.62 + 0.09 * (z / 0.66) * (z / 0.66)) - 0.03 - dy * 0.6; path.push([x, topY(x, Math.abs(z)) + 0.012 + dy * 0.3, z]); } sweep(trim, path, [[0.009, 0.004], [0.009, -0.004], [-0.004, -0.007], [-0.004, 0.007]], () => [0, 1, 0], false); }
      const fin = new T.Shape(); fin.moveTo(0, 0); fin.lineTo(0.16, 0); fin.bezierCurveTo(0.153, 0.026, 0.136, 0.05, 0.115, 0.053); fin.bezierCurveTo(0.07, 0.05, 0.03, 0.026, 0, 0);
      const fx = -2.37, fg = new T.ExtrudeGeometry(fin, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.008, bevelSegments: 3, curveSegments: 12 }); fg.translate(0, 0, -0.015);
      paint.col = [1, 1, 1]; paint.add(fg, M4(fx, topY(fx, 0) - 0.008, 0, 0, PI, Math.atan2(topY(fx - 0.165, 0) - topY(fx, 0), 0.165) * -1));
    }
    const im = ['inter', 'interWheel', 'chrome', 'lamp'].map((k) => [bl[k], bl[k].p.length / 3]);
    interior(bl);
    for (const [b, o] of im) for (let i = o; i < b.p.length / 3; i++) b.p[i * 3] += 0.15;      // the cabin moved forward with GW
  }

  // ================================================================ interior ================================================================
  const WHEEL = [-1.33, 0.95, -0.37], EYE_Y = 1.19, WHEEL_AT = [WHEEL[0] + 0.15, WHEEL[1], WHEEL[2]];
  function interior(bl) {
    const { inter, interWheel, chrome, lamp } = bl;
    const C = (r, g, b) => { inter.col = [r, g, b === undefined ? r : b]; }, box = (x, y, z, sx, sy, sz, rz, ry) => inter.add(new T.BoxGeometry(sx, sy, sz), M4(x, y, z, 0, ry || 0, rz || 0));
    C(0.03); box(-1.9, 0.29, 0, 2.3, 0.03, 1.5); C(0.035); box(-1.55, 0.36, 0, 1.4, 0.12, 0.28);
    // dash: soft upper tier, the full-width vent band (a dark slot with chrome edges and vanes), lower tier, glovebox
    C(0.045); slab(inter, [[-0.64, 0.96], [-0.78, 0.985], [-0.95, 0.99], [-1.02, 0.975], [-1.05, 0.94], [-1.04, 0.90], [-0.98, 0.76], [-0.88, 0.58], [-0.72, 0.52], [-0.64, 0.62]], 1.44, 0.02, M4(0, 0, 0));
    C(0.012); box(-1.051, 0.905, 0, 0.012, 0.045, 1.30); C(0.25); for (let k = -16; k <= 16; k++) box(-1.056, 0.905, k * 0.04, 0.004, 0.04, 0.004);
    for (const y of [0.88, 0.93]) chrome.add(new T.BoxGeometry(0.006, 0.004, 1.30), M4(-1.058, y, 0));
    C(0.05); box(-1.045, 0.80, 0.36, 0.03, 0.13, 0.44);
    // analogue clock in the vent band, the centre touch screen, climate panel
    C(0.03); inter.add(new T.CylinderGeometry(0.034, 0.034, 0.012, 24).rotateZ(PI / 2), M4(-1.058, 0.905, 0)); chrome.add(new T.TorusGeometry(0.034, 0.003, 6, 24).rotateY(PI / 2), M4(-1.064, 0.905, 0));
    lamp.col = [0.12, 0.12, 0.13]; lamp.add(new T.CircleGeometry(0.03, 24).rotateY(-PI / 2), M4(-1.065, 0.905, 0));
    C(0.015); box(-1.05, 0.79, 0, 0.02, 0.15, 0.24); lamp.col = [0.04, 0.09, 0.16]; lamp.add(new T.PlaneGeometry(0.21, 0.12).rotateY(-PI / 2), M4(-1.062, 0.79, 0));
    C(0.02); box(-1.02, 0.67, 0, 0.03, 0.05, 0.24); lamp.col = [0.15, 0.08, 0.02]; for (const z of [-0.08, 0.08]) lamp.add(new T.PlaneGeometry(0.03, 0.01).rotateY(-PI / 2), M4(-1.037, 0.672, z));
    // cluster: hood, two dials and the screen between them (the live needles are the cockpit's)
    C(0.035); slab(inter, [[-0.98, 0.99], [-1.06, 1.025], [-1.13, 1.022], [-1.15, 1.0], [-1.10, 0.975]], 0.40, 0.012, M4(0, 0, WHEEL[2]));
    C(0.01); box(-1.07, 0.935, WHEEL[2], 0.012, 0.085, 0.36);
    for (const [z, r] of [[-0.10, 0.042], [0.10, 0.042]]) { chrome.add(new T.TorusGeometry(r, 0.003, 6, 24).rotateY(-PI / 2), M4(-1.077, 0.935, WHEEL[2] + z)); lamp.col = [0.03, 0.035, 0.045]; lamp.add(new T.CircleGeometry(r, 24).rotateY(-PI / 2), M4(-1.076, 0.935, WHEEL[2] + z)); }
    lamp.col = [0.05, 0.08, 0.12]; lamp.add(new T.PlaneGeometry(0.08, 0.06).rotateY(-PI / 2), M4(-1.076, 0.935, WHEEL[2]));
    // centre console with the DSG lever, armrest; door trims
    C(0.035); box(-1.55, 0.48, 0, 0.9, 0.2, 0.24); C(0.02); slab(inter, [[-1.05, 0.62], [-1.12, 0.66], [-1.6, 0.60], [-1.6, 0.56], [-1.1, 0.56]], 0.22, 0.01, M4(0, 0, 0));
    C(0.04); inter.add(new T.CylinderGeometry(0.01, 0.012, 0.1, 10), M4(-1.33, 0.66, 0)); C(0.05); inter.add(new T.SphereGeometry(0.03, 14, 10), M4(-1.33, 0.72, 0, 0, 0, 0, 1, 1.25, 0.9)); chrome.add(new T.TorusGeometry(0.03, 0.003, 6, 20).rotateX(PI / 2), M4(-1.33, 0.615, 0));
    C(0.05); box(-1.92, 0.62, 0, 0.36, 0.06, 0.2);
    // sports seats: cushion with raised bolsters, backrest with side bolsters, integrated headrest; rear bench
    for (const z of [-0.37, 0.37]) {
      C(0.04, 0.04, 0.045); slab(inter, [[-1.65, 0.53], [-2.13, 0.52], [-2.15, 0.43], [-1.68, 0.43], [-1.63, 0.47]], 0.46, 0.03, M4(0, 0, z));
      C(0.05, 0.05, 0.055); for (const s of [-1, 1]) slab(inter, [[-1.68, 0.56], [-2.11, 0.57], [-2.13, 0.49], [-1.70, 0.49]], 0.07, 0.025, M4(0, 0, z + s * 0.205));
      C(0.04, 0.04, 0.045); slab(inter, [[-2.09, 0.52], [-2.17, 0.52], [-2.33, 1.10], [-2.25, 1.12]], 0.46, 0.035, M4(0, 0, z));
      C(0.05, 0.05, 0.055); for (const s of [-1, 1]) slab(inter, [[-2.06, 0.58], [-2.16, 0.56], [-2.29, 1.02], [-2.19, 1.04]], 0.075, 0.025, M4(0, 0, z + s * 0.21));
      C(0.045, 0.045, 0.05); slab(inter, [[-2.28, 1.14], [-2.38, 1.13], [-2.40, 1.31], [-2.31, 1.32]], 0.25, 0.03, M4(0, 0, z));
    }
    C(0.04, 0.04, 0.045); slab(inter, [[-2.62, 0.54], [-3.05, 0.52], [-3.07, 0.42], [-2.64, 0.42]], 1.34, 0.04, M4(0, 0, 0)); slab(inter, [[-3.0, 0.52], [-3.10, 0.52], [-3.22, 0.98], [-3.13, 1.0]], 1.30, 0.04, M4(0, 0, 0));
    C(0.03); box(-3.33, 1.035, 0, 0.26, 0.02, 1.2, 0.08);
    C(0.035); box(-1.50, 1.30, 0, 0.03, 0.065, 0.25); box(-1.53, 1.335, 0, 0.02, 0.04, 0.03); C(0.16, 0.18, 0.2); inter.add(new T.PlaneGeometry(0.23, 0.05).rotateY(-PI / 2), M4(-1.516, 1.30, 0));
    C(0.08); for (const z of [-0.33, 0.33]) box(-1.66, 1.37, z, 0.15, 0.014, 0.28, 0.1);
    // steering wheel from outside: flat-bottomed three-spoke
    const wm = M4(WHEEL[0], WHEEL[1], WHEEL[2], 0, 0, -1.15), wq = new T.Matrix4();
    interWheel.col = [0.02, 0.02, 0.021]; interWheel.add(new T.TorusGeometry(0.18, 0.017, 8, 40).rotateY(PI / 2), wm);
    for (const a of [0, PI, -PI / 2]) { wq.copy(wm).multiply(M4(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1, a, 0, 0)); interWheel.col = [0.12, 0.12, 0.125]; interWheel.add(new T.BoxGeometry(0.016, 0.032, 0.15), wq); }
    wq.copy(wm); interWheel.col = [0.02, 0.02, 0.021]; interWheel.add(new T.CylinderGeometry(0.062, 0.068, 0.04, 24).rotateZ(PI / 2), wq);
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
    BODY.buildSkin(bl, B.passatNoCut ? [] : regions(), info, {
      cabin: (x, y) => x > -3.27 && x < -0.45 && y > 0.3, noLiner: ['glass', 'hlens', 'tlens'],
      lens: { hlens: ['house', (cx) => (cx < 0.74 ? [0, 0, -0.03] : [-0.03, 0, 0]), (cy) => (cy > 0.735 ? [0.6, 0.61, 0.64] : [0.035, 0.04, 0.05])],
        tlens: ['brake', 0.022, (cy, cz) => (cz > 0.6 || cz < 0.585 ? null : false), 'house', 0.024, (cy, cz) => (cz > 0.585 && cz < 0.6 ? [0.06, 0.01, 0.01] : false)] },
    });
    parts(bl);
    const body = {}; for (const k of BODY_KEYS) if (bl[k].i.length) body[k] = bl[k].geo();
    // 235/45 R18 on 8J ten-spoke alloys (five V pairs); 312 mm front, 300 mm rear discs, black calipers
    const rim = K.rimSpokes(0.203, 0.94, { n: 5, pair: 2, lat0: 0.012, lat1: 0.036, hw0: 0.015, hw1: 0.011, face: [0.78, 0.79, 0.81], flank: [0.55, 0.56, 0.58], dish: 0.01 });
    const wheel = [{ tyre: K.tyreGeo(RD, 0.232, 0.236, { seg: 64 }), rim, brake: K.brakeGeo(0.156, 0.232, true, { caliper: [0.05, 0.05, 0.055] }), w: 0.232 },
      { tyre: K.tyreGeo(RD, 0.232, 0.236, { seg: 64 }), rim, brake: K.brakeGeo(0.15, 0.232, false, { caliper: [0.05, 0.05, 0.055] }), w: 0.232 }];
    info.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    CACHE = { key, body, wheel, info };
    return CACHE;
  }

  // ================================================================ materials ================================================================
  function materials(s) {
    const D2 = T.DoubleSide, M = {
      paint: pbr({ color: lin(s.color), metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, side: D2, vertexColors: true }, 1.1, K.paintFix),
      under: new T.MeshLambertMaterial({ color: lin(0x0b0b0c), side: D2 }),
      trim: pbr({ color: lin(0x121214), roughness: 0.6, metalness: 0.05, side: D2 }, 0.5),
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
    return K.finishMaterials(M, s, 'passat', ['paint']);
  }

  function build(s, driver) {
    const G = geometry(s), M = materials(s);
    return K.assemble(s, {
      G, M, driver, yOff: s.R - RD, wheelZ: [0.888, 0.888], noseX: XN, tailX: XT, skipDriver: ['interWheel'], matOf: { interWheel: 'inter' },
      hidden: ['glass'], shadow: ['paint', 'trim', 'gloss'],
      mount: new T.Vector3(WHEEL_AT[0], WHEEL_AT[1], WHEEL_AT[2]), eyeY: EYE_Y, tilt: 0.4, gauges: true,
    });
  }
  B.buildCar = function (s, driver) { return s && s.id === 'passat' ? build(s, driver) : prevBuild(s, driver); };
  B.passatInfo = () => CACHE && CACHE.info; B.passatBody = BODY;
  if (typeof requestIdleCallback === 'function' && window.DriftPhysics) requestIdleCallback(() => {
    const e = DriftPhysics.CARS.find((c) => c.id === 'passat'); if (e && !CACHE) geometry(DriftPhysics.makeCar(e, false).spec);
  }, { timeout: 10000 });
})();
