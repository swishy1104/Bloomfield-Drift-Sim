/* Bloomfield Drift — performance helpers (perf.js), loaded right after fx.js.
   - CAR LOD: wraps BD.buildCar (after every car_*.js has wrapped it). Every car model that is not the player's own (AI rivals, police,
     the race ghost, hero-parked cars, the car left behind on foot) gets a cheap stand-in past a distance (25 / 35 / 45 m at Low /
     Medium / High): an extruded body and glasshouse in the car's paint colour plus four dark wheels, about 150 triangles against the
     100k+ of the full model. The full model's meshes are moved to an unrendered layer (31) rather than hidden, so nothing that sets
     .visible (ai.js show(), setLights, the cockpit) is disturbed; lamp, brake and light-bar meshes (MeshBasicMaterial: emissive, small)
     stay at full detail so lit lamps and police flashers still read far away. The player's car (BD.game.view) is never swapped.
     The stand-in is built on first use, its geometry cached per model and size.
   - mergeGeometries(list) -> BufferGeometry: a small merge helper (r128's global build has no BufferGeometryUtils): non-indexed or
     indexed inputs with the same attribute set; groups dropped.
   Public: BD.perf = { enabled (car LOD on, default true; the probe turns it off for A/B), lodDist, cars (registered count), info() -> { cars, far }, mergeGeometries }.
   Per frame: one distance test per registered car, no allocation. */
(function () {
  'use strict';
  const T = THREE, B = (window.BD = window.BD || {});
  const LAYER = 31, LOD = [25, 35, 45];
  const reg = [];        // { g, view, detail[], proxy, far, spec, dead }
  const geoCache = new Map(), matCache = new Map();
  const lin = (hex) => new T.Color(hex).convertSRGBToLinear();
  const tyreMat = new T.MeshLambertMaterial({ color: lin(0x111112) }), glassMat = new T.MeshStandardMaterial({ color: lin(0x10151a), roughness: 0.15, metalness: 0.3 });

  function paintMat(hex) {
    const k = hex === undefined ? 0x888888 : hex; let m = matCache.get(k);
    if (!m) { m = new T.MeshStandardMaterial({ color: lin(k), roughness: 0.38, metalness: 0.35 }); matCache.set(k, m); }
    return m;
  }
  function extrude(pts, depth) {
    const sh = new T.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    const g = new T.ExtrudeGeometry(sh, { depth, bevelEnabled: false, steps: 1, curveSegments: 1 }); g.translate(0, 0, -depth / 2); return g;
  }
  // stand-in from the model's own bounding box (local frame: +X forward, +Y up, +Z right)
  // ponytail: one generic extruded shape per model and size (no two-tone or livery), a decimated copy of the body skin built once per model in car_kit is the upgrade
  function buildProxy(e) {
    const b = e.box, L = b.max.x - b.min.x, H = b.max.y, Wd = b.max.z - b.min.z, sp = e.spec, R = sp.R || 0.32;
    const key = (sp.id || '') + '|' + L.toFixed(2) + '|' + H.toFixed(2) + '|' + Wd.toFixed(2);
    let geo = geoCache.get(key);
    if (!geo) {
      const x0 = b.min.x + 0.03, x1 = b.max.x - 0.03, y0 = Math.max(0.12, R * 0.55), truck = /ranger/.test(sp.id || '');
      const belt = y0 + (H - y0) * (truck ? 0.58 : 0.52), top = H - 0.02, l = x1 - x0;
      const body = extrude([[x0, y0], [x1, y0], [x1, y0 + (belt - y0) * 0.55], [x1 - 0.12 * l, belt], [x0 + 0.04 * l, belt], [x0, belt - (belt - y0) * 0.2]], Wd * 0.95);
      const c0 = truck ? x0 + 0.36 * l : x0 + 0.2 * l, c1 = truck ? x0 + 0.66 * l : x0 + 0.74 * l, slope = truck ? 0.06 * l : 0.13 * l;
      const cab = extrude([[c0, belt], [c1, belt], [c1 - slope, top], [c0 + slope * 0.8, top]], Wd * 0.8);
      geo = { body, cab, wheel: new T.CylinderGeometry(R, R, 0.24, 10).rotateX(Math.PI / 2) }; geoCache.set(key, geo);
    }
    const p = new T.Group(); p.name = 'car-lod';
    const bm = new T.Mesh(geo.body, paintMat(sp.color)), cm = new T.Mesh(geo.cab, glassMat);
    bm.castShadow = cm.castShadow = true; p.add(bm, cm);
    for (const w of e.view.wheels || []) {
      const piv = w.parent; if (!piv) continue; const m = new T.Mesh(geo.wheel, tyreMat);
      m.position.set(piv.position.x, piv.position.y, piv.position.z * 0.96); p.add(m);
    }
    p.visible = false; e.g.add(p); return p;
  }
  function setFar(e, far) {
    e.far = far;
    if (far && !e.proxy) e.proxy = buildProxy(e);
    for (let i = 0; i < e.detail.length; i++) { const m = e.detail[i]; if (far) m.layers.set(LAYER); else m.layers.set(0); }
    e.proxy.visible = far;
  }

  const prev = B.buildCar;
  if (prev) B.buildCar = function (spec, driver) {
    const view = prev.apply(this, arguments);
    try {
      if (view && view.group) {
        const g = view.group, detail = [];
        g.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(g);
        g.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && !(o.material && o.material.isMeshBasicMaterial)) detail.push(o); });
        reg.push({ g, view, detail, proxy: null, far: false, spec: spec || {}, box, dead: 0 });
      }
    } catch (e) { console.error('perf: car lod', e); }
    return view;
  };

  let lodD2 = 45 * 45, ticks = 0, enabled = true;
  function tick(dt) {
    const game = B.game; if (!game || !game.camera) return;
    const q = game.settings ? game.settings.quality : 2, d = LOD[q] === undefined ? 45 : LOD[q]; lodD2 = d * d;
    const cp = game.camera.position, pv = game.view && game.view.group;
    ticks++;
    for (let i = reg.length - 1; i >= 0; i--) {
      const e = reg[i], g = e.g;
      if (!g.parent) {           // dropped from the scene (an old player car, a discarded ghost): forget it after a few seconds
        if ((e.dead += dt) > 4) { if (e.far) setFar(e, false); reg.splice(i, 1); }
        continue;
      }
      e.dead = 0;
      let far = false;
      if (g !== pv && enabled) {
        const m = g.matrixWorld.elements, dx = m[12] - cp.x, dy = m[13] - cp.y, dz = m[14] - cp.z, d2 = dx * dx + dy * dy + dz * dz;
        // 10 % hysteresis so a car hovering at the threshold does not flicker between models
        far = e.far ? d2 > lodD2 * 0.81 : d2 > lodD2;
      }
      if (far !== e.far) setFar(e, far);
    }
  }

  // a small merge helper: r128's global build has no BufferGeometryUtils
  function mergeGeometries(list) {
    const src = list.map((g) => (g.index ? g.toNonIndexed() : g)), names = Object.keys(src[0].attributes), out = new T.BufferGeometry();
    for (const n of names) {
      const a0 = src[0].attributes[n], size = a0.itemSize; let len = 0; for (const g of src) len += g.attributes[n].count * size;
      const arr = new a0.array.constructor(len); let o = 0;
      for (const g of src) { const a = g.attributes[n]; arr.set(a.array.subarray(0, a.count * size), o); o += a.count * size; }
      out.setAttribute(n, new T.BufferAttribute(arr, size, a0.normalized));
    }
    return out;
  }

  B.perf = { get enabled() { return enabled; }, set enabled(v) { enabled = !!v; }, get lodDist() { return Math.sqrt(lodD2); }, get cars() { return reg.length; }, info() { let f = 0; for (const e of reg) if (e.far) f++; return { cars: reg.length, far: f, ticks }; }, mergeGeometries };
  (function hook(n) { if (B.game && B.game.on) B.game.on('frame', tick); else if (n < 600) setTimeout(() => hook(n + 1), 50); })(0);
})();
