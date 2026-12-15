/* Bloomfield Drift — car damage (BD.damage): dents, scraped paint, cracked lamps and glass, bonnet steam, optional mechanical effects,
   crunch / scrape sounds and a small damage outline on the HUD. Loads after pursuit.js; works on every player car model (cars.js base,
   car_e300 and the seven high-detail car_*.js models) through one generic method, no per-model art.
   - IMPACTS: game.js resolves every contact (walls, buildings, posts, traffic, police and AI cars in W.dynamic) as an impulse on car.vx/vy/r.
     Each frame the change of velocity is compared with what tyres can do (about 1.5 g); the excess is an impact. Its direction and the
     change of yaw rate give the line of action (r x J = Izz dr / m), followed out to the body's plan rectangle (noseX / tailX / half width):
     the contact point, hence one of 8 zones (0 front, 1 front-right, 2 right, 3 rear-right, 4 rear, 5 rear-left, 6 left, 7 front-left).
     Big excess (> 2.4 m/s) = a dent; a small one repeated (rubbing a wall or a police car) = a scrape.
   - DENTS: on the first hit the car's deformable meshes (all but the wheel pivots and huge helper meshes) get their own BufferGeometry
     with cloned position + normal attributes (other attributes shared; geometry caches in the car files stay untouched), plus each
     vertex's rest position in car space. A dent pushes vertices within R of the contact point inwards (smooth falloff x a little
     crumple noise hashed on position, so split seams stay closed), total push capped at 18 cm per vertex; normals tilt into the bowl.
     Lamp patches and glass move with the skin since they are dented too.
   - PAINT AND LAMPS: paint materials (game.js view.paint) and lamp / glass materials get an onBeforeCompile patch chained onto their own
     (with its own program cache key) when the car is built: up to 8 scrape spots darken and roughen the paint with bare-metal streaks;
     up to 6 crack spots draw a voronoi crack web and dim the lamp. Spots are in mesh-local space (the lofted skins are built in car space).
     ponytail: a part with its own transform (mirror) shows its scrape a little off; pass a per-mesh matrix uniform if that ever shows.
   - SMOKE: 40 soft points rise from the bonnet once the front is badly hit (steam in Visual; darker, thicker engine smoke in Full).
   - MECHANICAL (Options > Damage: Off / Visual / Full, bd.damage, default Visual). Full only: an alignment pull after a front-corner hit
     (steer offset up to 0.05, read by game.js's input line), lower top speed after a heavy front hit (gas eased off past a cap, never
     under 35 m/s), a puncture (physics.js's car.flat hook, at most 0.6) on a hard corner hit or a hard landing on a kerb. All capped:
     the car always drives.
   - SOUND: a crunch (filtered noise burst + low thump) per dent, a looping scrape voice whose level follows the rubbing; Web Audio on
     BD.audio.context, scaled by its master volume, silent with Sound off. Nodes per impact only; nothing per frame.
   - HUD: a top-view car outline (8 panels) above the minimap, white -> orange -> red, shown only once the car is damaged.
   - REPAIR: car change (new model), the Reset buttons and R / pad reset, and career.js's paid Repair button in the garage.
   Public: BD.damage = { mode 'off' | 'visual' | 'full', setMode(m), zones Float32Array(8) 0..1, total(), repair(), cost(), hit(x, z, dv)
     (car-local contact point, +X forward, +Z right; for tools), steer (input offset), gasMul, info() (counts, for tools) }. Events: game 'damage'(zone, dv), 'repair'.
   Nothing allocated per frame: all scratch vectors and arrays are made once. */
(function () {
  'use strict';
  const T = window.THREE, B = window.BD, game = B && B.game;
  if (!T || !game) return;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const store = game.store, $ = (id) => document.getElementById(id);
  const NS = 8, NC = 6, CAP = 0.18;
  const Z = new Float32Array(8);
  let mode = store.get('damage', 'visual'); if (mode !== 'off' && mode !== 'full') mode = 'visual';
  const D = B.damage = { get mode() { return mode; }, setMode, zones: Z, total, repair, cost, hit: (x, z, dv) => impact(x, z, dv, true), steer: 0, gasMul: 1, info: () => ({ meshes: meshes ? meshes.length : 0, dented: meshes ? meshes.filter((e) => e.geo).length : 0, lampGlass: lampMats.length, scrapes: Array.from(U.dmgK.value).filter((k) => k > 0).length, cracks: Array.from(U.dmgCK.value).filter((k) => k > 0).length }) };

  // ------------------------------------------------------------------ per-car state
  let view = null, carRef = null, meshes = null, pvx = 0, pvy = 0, pr = 0, px = 0, py = 0, coolT = 0, scrapeT = 0, scrapeLvl = 0, sI = 0, cI = 0, hudDirty = true;
  const U = { dmgS: { value: [] }, dmgK: { value: new Float32Array(NS) }, dmgC: { value: [] }, dmgCK: { value: new Float32Array(NC) } };
  for (let i = 0; i < NS; i++) U.dmgS.value.push(new T.Vector4(0, -99, 0, 0.1));
  for (let i = 0; i < NC; i++) U.dmgC.value.push(new T.Vector4(0, -99, 0, 0.1));
  const lampMats = [], v3 = new T.Vector3(), v3b = new T.Vector3(), m4 = new T.Matrix4(), m3 = new T.Matrix3();

  function total() { let s = 0; for (let i = 0; i < 8; i++) s += Z[i]; return s / 8; }
  function cost() { return Math.round(60 + 900 * total()) ; }

  // ------------------------------------------------------------------ shader patches (installed when the car is built)
  const NOISE = 'float dmgH(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}\n';
  const PAINT_F = 'varying vec3 vDmgP;\nuniform vec4 dmgS[' + NS + '];\nuniform float dmgK[' + NS + '];\n' + NOISE +
    'float dmgMask(){float m=0.0;for(int i=0;i<' + NS + ';i++){float d=distance(vDmgP,dmgS[i].xyz);float e=dmgK[i]*(1.0-smoothstep(0.35*dmgS[i].w,dmgS[i].w,d+0.04*dmgS[i].w*dmgH(floor(vDmgP*40.0))));m=max(m,e);}return clamp(m,0.0,1.0);}\n';
  const CRACK_F = 'varying vec3 vDmgP;\nuniform vec4 dmgC[' + NC + '];\nuniform float dmgCK[' + NC + '];\n' + NOISE +
    'vec3 dmgH3(vec3 p){return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))))*43758.5453);}\n' +
    'float dmgCrack(){float c=0.0;for(int i=0;i<' + NC + ';i++){if(dmgCK[i]<=0.0)continue;vec3 q=vDmgP-dmgC[i].xyz;float d=length(q);if(d>dmgC[i].w)continue;' +
    'vec3 p=vDmgP*(26.0+12.0*dmgCK[i]);vec3 b=floor(p),f=fract(p);float f1=8.0,f2=8.0;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(float(x),float(y),float(z));vec3 r=g+dmgH3(b+g)-f;float e=dot(r,r);if(e<f1){f2=f1;f1=e;}else if(e<f2)f2=e;}' +
    'float edge=1.0-smoothstep(0.0,0.06,sqrt(f2)-sqrt(f1));c=max(c,dmgCK[i]*max(edge,0.35)*(1.0-smoothstep(0.6*dmgC[i].w,dmgC[i].w,d)));}return c;}\n';
  function patch(m, kind) {
    if (!m || m.userData.dmg) return;
    const orig = m.onBeforeCompile, origKey = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
    m.userData.dmg = kind;
    m.onBeforeCompile = function (sh, r) {
      if (orig) orig.call(this, sh, r);
      sh.vertexShader = 'varying vec3 vDmgP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDmgP = position;');
      if (kind === 'p') {
        sh.uniforms.dmgS = U.dmgS; sh.uniforms.dmgK = U.dmgK;
        sh.fragmentShader = PAINT_F + sh.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\nfloat dmgM = dmgMask(); float dmgSt = step(0.7, dmgH(vec3(floor(vDmgP.y*160.0), floor(vDmgP.x*3.0), 0.0)));\ndiffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05,0.048,0.045), vec3(0.3,0.3,0.29), dmgSt*0.7), dmgM*0.8);')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, dmgM);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.15, dmgM);');
      } else {
        sh.uniforms.dmgC = U.dmgC; sh.uniforms.dmgCK = U.dmgCK;
        sh.fragmentShader = CRACK_F + sh.fragmentShader.replace('#include <dithering_fragment>', 'float dmgCr = dmgCrack(); gl_FragColor.rgb = mix(gl_FragColor.rgb * (1.0 - 0.55 * dmgCr), vec3(0.75), 0.35 * dmgCr * step(0.9, dmgCr));\n#include <dithering_fragment>');
      }
    };
    m.customProgramCacheKey = () => 'bddmg' + kind + '|' + origKey;
    m.needsUpdate = true;
  }
  // lamp / glass materials, found generically: names (car_kit models name their materials '<car>.<part>'), transmission, or cars.js's
  // lamp sheet (a vertex-coloured basic material with polygon offset)
  const isGlass = (m) => /glass|screen|window|windscreen/i.test(m.name) || m.transmission > 0;
  const isLamp = (m) => /lamp|lens|light|led|indic|reflector/i.test(m.name) || (m.isMeshBasicMaterial && m.vertexColors && m.polygonOffset);
  function install(v) {
    lampMats.length = 0;
    if (!v || !v.paint || mode === 'off') return;
    for (const m of v.paint) patch(m, 'p');
    const skip = new Set(v.piv || []);
    v.group.traverse((o) => {
      if (!o.isMesh || under(o, skip)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m !== v.brake && !v.paint.has(m) && (isGlass(m) || isLamp(m))) { patch(m, 'c'); if (!lampMats.includes(o)) lampMats.push(o); }
    });
  }
  function under(o, set) { for (let p = o; p; p = p.parent) if (set.has(p)) return true; return false; }

  // ------------------------------------------------------------------ dents
  function prep() {
    meshes = [];
    const g = view.group, skip = new Set(view.piv || []);
    g.updateMatrixWorld(true); const inv = new T.Matrix4().copy(g.matrixWorld).invert();
    g.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || under(o, skip)) return;
      const geo = o.geometry, pa = geo && geo.attributes && geo.attributes.position; if (!pa || pa.itemSize !== 3 || pa.isInterleavedBufferAttribute) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material; if (mat && mat.blending === T.AdditiveBlending) return;      // beams, glows
      if (!geo.boundingSphere) geo.computeBoundingSphere(); if (geo.boundingSphere.radius > 4.5) return;
      const M = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld), n = pa.count, rest = new Float32Array(n * 3);
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n; i++) { v3.fromBufferAttribute(pa, i).applyMatrix4(M); rest[3 * i] = v3.x; rest[3 * i + 1] = v3.y; rest[3 * i + 2] = v3.z; lo[0] = Math.min(lo[0], v3.x); lo[1] = Math.min(lo[1], v3.y); lo[2] = Math.min(lo[2], v3.z); hi[0] = Math.max(hi[0], v3.x); hi[1] = Math.max(hi[1], v3.y); hi[2] = Math.max(hi[2], v3.z); }
      meshes.push({ o, geo0: geo, geo: null, M, Minv: new T.Matrix4().copy(M).invert(), Mi: new T.Matrix3().setFromMatrix4(new T.Matrix4().copy(M).invert()), rest, off: null, lo, hi });
    });
  }
  function own(e) {      // the mesh's own geometry: shares every attribute but position / normal (cloned once, on its first dent)
    const g0 = e.geo0, g = new T.BufferGeometry();
    for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
    g.setAttribute('position', g0.attributes.position.clone()); if (g0.attributes.normal) g.setAttribute('normal', g0.attributes.normal.clone());
    if (g0.index) g.setIndex(g0.index); for (const gr of g0.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.drawRange.start = g0.drawRange.start; g.drawRange.count = g0.drawRange.count;
    g.boundingSphere = g0.boundingSphere && g0.boundingSphere.clone(); g.boundingBox = g0.boundingBox && g0.boundingBox.clone();
    e.geo = g; e.off = new Float32Array(e.rest.length); e.o.geometry = g;
  }
  // push vertices within R of P (car space) along -dir (unit, car space), depth metres at the centre
  function dent(Px, Py, Pz, dx, dy, dz, R, depth) {
    if (!meshes) prep();
    const R2 = R * R;
    for (const e of meshes) {
      if (Px < e.lo[0] - R || Px > e.hi[0] + R || Py < e.lo[1] - R || Py > e.hi[1] + R || Pz < e.lo[2] - R || Pz > e.hi[2] + R) continue;
      const rest = e.rest; let touched = false;
      for (let i = 0, n = rest.length; i < n; i += 3) {
        const x = rest[i] - Px, y = rest[i + 1] - Py, z = rest[i + 2] - Pz, d2 = x * x + y * y + z * z; if (d2 >= R2) continue;
        if (!e.geo) own(e);
        const d = Math.sqrt(d2), t = 1 - d / R, f = t * t * (3 - 2 * t), h = 0.5 + 0.35 * Math.sin(rest[i] * 7.1 + rest[i + 1] * 5.3) * Math.sin(rest[i + 2] * 6.7 + rest[i] * 3.1) + 0.15 * Math.sin(rest[i] * 23.0 + rest[i + 1] * 19.0 + rest[i + 2] * 21.0);      // smooth buckles, then finer crumple
        const k = depth * f * (0.55 + 0.9 * h), off = e.off;
        let ox = off[i] - dx * k, oy = off[i + 1] - dy * k - 0.25 * k, oz = off[i + 2] - dz * k; const L = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (L > CAP) { const s = CAP / L; ox *= s; oy *= s; oz *= s; }
        off[i] = ox; off[i + 1] = oy; off[i + 2] = oz; touched = true;
        // vertex = rest + offset, back in mesh space
        const pa = e.geo.attributes.position, na = e.geo.attributes.normal, j = i / 3;
        v3.set(rest[i] + ox, rest[i + 1] + oy, rest[i + 2] + oz).applyMatrix4(e.Minv); pa.setXYZ(j, v3.x, v3.y, v3.z);
        if (na && d > 1e-4) {      // tilt the normal into the bowl: slope of the dent x the direction to its centre
          const sl = Math.min(0.6, depth * 6 * t * (1 - t) / R * (0.55 + 0.9 * h));
          v3b.set(-x / d * sl, -y / d * sl, -z / d * sl).applyMatrix3(e.Mi);
          v3.fromBufferAttribute(na, j).add(v3b).normalize(); na.setXYZ(j, v3.x, v3.y, v3.z);
        }
      }
      if (touched) { e.geo.attributes.position.needsUpdate = true; if (e.geo.attributes.normal) e.geo.attributes.normal.needsUpdate = true; }
    }
  }

  // ------------------------------------------------------------------ impacts
  const ZN = ['front', 'front right', 'right side', 'rear right', 'rear', 'rear left', 'left side', 'front left'];
  function zoneOf(u, v) {      // u -1 (tail) .. 1 (nose), v -1 (left) .. 1 (right)
    const cu = Math.abs(u) > 0.55, cv = Math.abs(v) > 0.6;
    if (cu && cv) return u > 0 ? (v > 0 ? 1 : 7) : (v > 0 ? 3 : 5);
    if (Math.abs(u) * 1.3 > Math.abs(v)) return u > 0 ? 0 : 4;
    return v > 0 ? 2 : 6;
  }
  // x, z: contact point in car space (on the plan outline); dv: m/s of velocity change
  function impact(x, z, dv, force) {
    if (mode === 'off' || !view) return;
    const nose = view.noseX || 2.2, tail = view.tailX || -2.2, hw = (game.car && game.car.spec.W / 2) || 0.9;
    const u = x > 0 ? x / nose : -x / tail, v = z / hw, zi = zoneOf(u, v), sev = clamp((dv - 1.5) / 14, 0, 1);
    if (dv >= 2.4 || force) {
      // the push points from the contact into the car
      let dx = -x, dz = -z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const y = clamp(0.45 + 0.1 * Math.random(), 0.3, 0.7), R = 0.4 + 0.4 * sev, depth = 0.045 + 0.12 * sev;
      dent(x, y, z, dx, 0, dz, R, depth); if (sev > 0.35) dent(x, y + 0.25, z, dx, 0, dz, R * 0.8, depth * 0.6);
      Z[zi] = Math.min(1, Z[zi] + 0.12 + 0.6 * sev);
      if (zi === 0 || zi === 1 || zi === 7) { Z[0] = Math.min(1, Z[0] + 0.25 * sev); }
      scrape(x, y, z, 0.3 + 0.25 * sev, 0.45 + 0.4 * sev);
      if (sev > 0.12) crack(x, y, z, sev);
      if (mode === 'full') mech(zi, sev);
      crunch(sev); hudDirty = true; game.emit('damage', zi, dv);
    } else scrape(x, 0.5, z, 0.28, 0.15);
  }
  function scrape(x, y, z, r, k) {      // a new scrape spot, or a stronger old one close by
    let best = -1, bd = 0.3;
    for (let i = 0; i < NS; i++) { const s = U.dmgS.value[i], d = Math.hypot(s.x - x, s.y - y, s.z - z); if (U.dmgK.value[i] > 0 && d < bd) { bd = d; best = i; } }
    if (best < 0) { best = sI; sI = (sI + 1) % NS; U.dmgS.value[best].set(x, y, z, r); U.dmgK.value[best] = 0; }
    const s = U.dmgS.value[best]; s.w = Math.max(s.w, r); U.dmgK.value[best] = Math.min(1, U.dmgK.value[best] + k);
  }
  function crack(x, y, z, sev) {      // the lamp or glass vertex nearest the contact (within 0.9 m): a crack web there
    let bd = 0.9 * 0.9, bx = 0, by = 0, bz = 0;
    for (const o of lampMats) {
      const e = meshes && meshes.find((q) => q.o === o); if (!e) continue;
      const r = e.rest, off = e.off;
      for (let i = 0; i < r.length; i += 9) { const ax = r[i] + (off ? off[i] : 0) - x, ay = r[i + 1] - y, az = r[i + 2] + (off ? off[i + 2] : 0) - z, d2 = ax * ax + ay * ay * 0.3 + az * az; if (d2 < bd) { bd = d2; bx = r[i]; by = r[i + 1]; bz = r[i + 2]; } }
    }
    if (bd >= 0.81) return;
    // stored in mesh space of the lofted skin (= car space for the skins; see the header's ponytail)
    let k = -1; for (let i = 0; i < NC; i++) { const c = U.dmgC.value[i]; if (U.dmgCK.value[i] > 0 && Math.hypot(c.x - bx, c.y - by, c.z - bz) < 0.25) k = i; }
    if (k < 0) { k = cI; cI = (cI + 1) % NC; U.dmgC.value[k].set(bx, by, bz, 0.18 + 0.25 * sev); U.dmgCK.value[k] = 0; }
    U.dmgCK.value[k] = Math.min(1, U.dmgCK.value[k] + 0.5 + sev);
  }
  // ------------------------------------------------------------------ mechanical (Full)
  let pull = 0, vcap = 99, flatOK = true;
  function mech(zi, sev) {
    if (zi === 1 || zi === 7) pull = clamp(pull + (zi === 7 ? 1 : -1) * 0.025 * (0.4 + sev), -0.05, 0.05);      // steer + = left: a bent front-left pulls left
    if ((zi === 0 || zi === 1 || zi === 7) && sev > 0.45) vcap = Math.max(35, Math.min(vcap, 70 - 40 * sev));
    if (sev > 0.6 && (zi & 1)) puncture(zi === 7 ? 0 : zi === 1 ? 1 : zi === 5 ? 2 : 3, 0.35 + 0.3 * sev);
  }
  function puncture(i, a) {
    const c = game.car; if (!c || !flatOK) return; if (!c.flat) c.flat = [0, 0, 0, 0];
    c.flat[i] = Math.min(0.6, Math.max(c.flat[i], a)); hudDirty = true;
  }

  // ------------------------------------------------------------------ repair
  function repair(silent) {
    if (meshes) for (const e of meshes) if (e.geo) { e.o.geometry = e.geo0; e.geo.dispose(); e.geo = null; e.off = null; }
    Z.fill(0); U.dmgK.value.fill(0); U.dmgCK.value.fill(0); pull = 0; vcap = 99; D.steer = 0; D.gasMul = 1; sI = cI = 0; hudDirty = true;
    const c = game.car; if (c && c.flat && !(B.pursuit && B.pursuit.state === 'chase')) c.flat = null;
    smokeN = 0; if (!silent) game.emit('repair');
  }
  function setMode(m) {
    mode = m === 'off' || m === 'full' ? m : 'visual'; store.set('damage', mode); syncSeg();
    if (mode === 'off') repair(true); else install(view);
    if (mode !== 'full') { pull = 0; vcap = 99; }
  }

  // ------------------------------------------------------------------ smoke: soft points over the bonnet
  const SMN = 40, smPos = new Float32Array(SMN * 3), smA = new Float32Array(SMN), smAge = new Float32Array(SMN).fill(9), smVel = new Float32Array(SMN * 3);
  let smoke = null, smokeN = 0, smAcc = 0;
  function makeSmoke(scene) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(smPos, 3)); geo.setAttribute('aA', new T.BufferAttribute(smA, 1));
    const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: new T.CanvasTexture(cv) }, tint: { value: new T.Color(0.8, 0.8, 0.8) }, scale: { value: 400 } },
      vertexShader: 'attribute float aA; varying float vA; uniform float scale; void main(){ vA = aA; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = scale * (0.35 + 0.9 * fract(aA * 7.0 + 0.5) ) * (1.0 - aA * 0.0) / -mv.z; }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 tint; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(tint, t.a * clamp(vA, 0.0, 1.0) * 0.55); }' });
    smoke = new T.Points(geo, mat); smoke.frustumCulled = false; smoke.renderOrder = 3; scene.add(smoke);
  }
  function updSmoke(dt) {
    const front = Z[0] + 0.5 * (Z[1] + Z[7]), on = mode !== 'off' && front > 0.55, c = game.car;
    if (!on && !smokeN) return;
    if (!smoke) { if (!game.scene) return; makeSmoke(game.scene); }
    const full = mode === 'full', rate = on ? (full ? 18 : 9) * clamp(front, 0.5, 1.5) : 0;
    smAcc += dt * rate; smoke.material.uniforms.tint.value.setScalar(full && front > 0.8 ? 0.32 : 0.82);
    smoke.material.uniforms.scale.value = 0.5 * (game.renderer ? game.renderer.domElement.height : 600);
    while (smAcc >= 1 && view) {
      smAcc -= 1; let k = 0, oldest = -1; for (let i = 0; i < SMN; i++) if (smAge[i] > oldest) { oldest = smAge[i]; k = i; }
      v3.set((view.noseX || 2) * 0.55, 0.95, (Math.random() - 0.5) * 0.6); view.group.localToWorld(v3);
      smPos[3 * k] = v3.x; smPos[3 * k + 1] = v3.y; smPos[3 * k + 2] = v3.z; smAge[k] = 0;
      smVel[3 * k] = c.vx * 0.85 + (Math.random() - 0.5) * 0.6; smVel[3 * k + 1] = 0.6 + Math.random() * 0.7; smVel[3 * k + 2] = -c.vy * 0.85 + (Math.random() - 0.5) * 0.6;
    }
    let alive = 0;
    for (let i = 0; i < SMN; i++) {
      smAge[i] += dt; const a = smAge[i]; if (a > 2.2) { smA[i] = 0; continue; } alive++;
      smVel[3 * i] *= 1 - 1.6 * dt; smVel[3 * i + 2] *= 1 - 1.6 * dt;
      smPos[3 * i] += smVel[3 * i] * dt; smPos[3 * i + 1] += smVel[3 * i + 1] * dt; smPos[3 * i + 2] += smVel[3 * i + 2] * dt;
      smA[i] = (a < 0.2 ? a / 0.2 : 1 - (a - 0.2) / 2.0) * 0.999 + 0.0005 * i;
    }
    smokeN = alive; smoke.visible = alive > 0;
    smoke.geometry.attributes.position.needsUpdate = true; smoke.geometry.attributes.aA.needsUpdate = true;
  }

  // ------------------------------------------------------------------ sound
  let ac = null, noiseBuf = null, scrG = null, scrF = null;
  function audio() {
    const a = B.audio, ctx = a && a.context; if (!ctx || !game.settings.sound) return null;
    if (ac !== ctx) {
      ac = ctx; const n = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, n, n); const d = noiseBuf.getChannelData(0); let b = 0;
      for (let i = 0; i < n; i++) { b = 0.6 * b + 0.4 * (Math.random() * 2 - 1); d[i] = b * 1.6; }
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; scrF = ctx.createBiquadFilter(); scrF.type = 'bandpass'; scrF.frequency.value = 2400; scrF.Q.value = 1.4;
      scrG = ctx.createGain(); scrG.gain.value = 0; src.connect(scrF).connect(scrG).connect(ctx.destination); src.start();
    }
    return ctx;
  }
  const vol = () => (B.audio && B.audio.getVolume ? B.audio.getVolume().master : 0.8);
  function crunch(sev) {
    const ctx = audio(); if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.55 + 0.3 * Math.random();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(380, t + 0.35);
    const g = ctx.createGain(), peak = vol() * (0.25 + 0.55 * sev); g.gain.setValueAtTime(peak, t); g.gain.setTargetAtTime(peak * 0.4, t + 0.02, 0.03); g.gain.setTargetAtTime(0, t + 0.08, 0.09);
    s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random() * 0.5, 0.7);
    const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    og.gain.setValueAtTime(vol() * (0.3 + 0.5 * sev), t); og.gain.setTargetAtTime(0, t + 0.03, 0.07); o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 0.5);
    for (let k = 0; k < 2 + 3 * sev; k++) {      // tinkles: glass and plastic bits
      const tk = t + 0.03 + Math.random() * 0.25, b = ctx.createOscillator(), bg = ctx.createGain(); b.type = 'triangle'; b.frequency.value = 2500 + Math.random() * 3500;
      bg.gain.setValueAtTime(0, t); bg.gain.setValueAtTime(vol() * 0.05 * (0.5 + sev), tk); bg.gain.setTargetAtTime(0, tk + 0.005, 0.025); b.connect(bg).connect(ctx.destination); b.start(t); b.stop(tk + 0.2);
    }
  }

  // ------------------------------------------------------------------ HUD outline
  const hud = document.createElement('div'); hud.id = 'dmgHud'; hud.hidden = true; hud.setAttribute('aria-label', 'Car damage');
  const st = document.createElement('style');
  st.textContent = '#dmgHud{position:absolute;left:18px;bottom:168px;width:46px;height:84px;pointer-events:none;filter:drop-shadow(0 1px 3px rgba(0,0,0,.7))}#dmgHud svg{width:100%;height:100%}#dmgHud path{stroke:#1a1a1a;stroke-width:1.2}' +
    '.touch #dmgHud{bottom:auto;top:176px;left:10px;width:34px;height:62px}@media (max-height:520px){#dmgHud{bottom:130px;width:34px;height:62px}}';
  document.head.append(st);
  // top view, nose up: 8 panels in the zone order (front, FR, right, RR, rear, RL, left, FL)
  const PANELS = ['M14 4 H32 Q36 4 36 10 V16 H10 V10 Q10 4 14 4Z', 'M36 10 Q42 12 42 20 V26 H36Z', 'M36 26 H42 V58 H36Z', 'M36 58 H42 V64 Q42 72 36 74Z',
    'M10 68 H36 V74 Q36 80 32 80 H14 Q10 80 10 74Z', 'M4 58 H10 V74 Q4 72 4 64Z', 'M4 26 H10 V58 H4Z', 'M10 10 V26 H4 V20 Q4 12 10 10Z'];
  hud.innerHTML = '<svg viewBox="0 0 46 84"><path d="M10 16 H36 V68 H10Z" fill="rgba(20,22,26,.55)"/>' + PANELS.map((d) => '<path d="' + d + '" fill="#fff"/>').join('') +
    '<path d="M13 22 H33 L31 30 H15Z M15 56 H31 L33 62 H13Z" fill="rgba(160,190,210,.5)" stroke="none"/></svg>';
  const paths = hud.querySelectorAll('path');
  function placeHud() { const h = $('hud'); if (h && hud.parentElement !== h) h.append(hud); }
  const tint = (k) => { k = clamp(k, 0, 1); const r = 255, g = Math.round(k < 0.5 ? 255 - 2 * k * (255 - 150) : 150 - (k - 0.5) * 2 * 150), b = Math.round(k < 0.5 ? 255 - 2 * k * 255 : 30 * (1 - k)); return 'rgb(' + r + ',' + g + ',' + b + ')'; };
  function drawHud() {
    hudDirty = false; placeHud(); const t = total(); hud.hidden = mode === 'off' || t <= 0;
    for (let i = 0; i < 8; i++) paths[i + 1].setAttribute('fill', tint(Z[i]));
    hud.title = 'Damage ' + Math.round(t * 100) + '%';
  }

  // ------------------------------------------------------------------ Options row: Damage Off / Visual / Full, after Police (or Traffic)
  function syncSeg() { const sg = $('segDamage'); if (sg) for (const b of sg.children) { const on = b.dataset.v === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
  {
    const anchor = $('segPolice') || $('segTraffic'), row = document.createElement('div'); row.className = 'opt';
    const lab = document.createElement('label'); lab.textContent = 'Damage'; const sg = document.createElement('div'); sg.className = 'seg'; sg.id = 'segDamage'; sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', 'Damage');
    for (const [v, t] of [['off', 'Off'], ['visual', 'Visual'], ['full', 'Full']]) { const b = document.createElement('button'); b.dataset.v = v; b.textContent = t; b.onclick = () => setMode(v); sg.append(b); }
    row.append(lab, sg);
    if (anchor && anchor.parentElement) anchor.parentElement.after(row); else if ($('pOptions')) $('pOptions').append(row);
    syncSeg();
  }

  // ------------------------------------------------------------------ wiring
  function newCar() {
    meshes = null; view = game.view; carRef = game.car; Z.fill(0); U.dmgK.value.fill(0); U.dmgCK.value.fill(0); pull = 0; vcap = 99; sI = cI = 0; hudDirty = true;
    install(view); const c = game.car; if (c) { pvx = c.vx; pvy = c.vy; pr = c.r; px = c.x; py = c.y; }
  }
  game.on('car', newCar);
  if (game.view) newCar();
  for (const id of ['bReset', 'bPauseReset']) { const b = $(id); if (b) b.addEventListener('click', () => repair()); }
  addEventListener('keydown', (e) => { if (e.code === 'KeyR' && game.mode === 'drive' && !e.repeat && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) repair(); });
  game.on('land', (v) => { if (mode === 'full' && v > 6.5 && game.car && !game.car.air) puncture(Math.random() < 0.5 ? 0 : 1, 0.25 + 0.04 * (v - 6.5)); });

  game.on('frame', (dt, driving) => {
    const c = game.car; if (!c) return;
    if (c !== carRef || game.view !== view) newCar();
    const dvx = c.vx - pvx, dvy = c.vy - pvy, dr = c.r - pr, jump = Math.hypot(c.x - px, c.y - py);
    pvx = c.vx; pvy = c.vy; pr = c.r; px = c.x; py = c.y;
    coolT -= dt; scrapeT -= dt;
    if (mode !== 'off' && driving && !c.fresh && !(B.player && B.player.onFoot) && jump < 8 && dt > 0) {
      const dv = Math.hypot(dvx, dvy), allow = 1.5 * 9.81 * dt + 0.15;      // what tyres and brakes can do this frame
      if (dv > allow + 0.45) {
        const cs = Math.cos(c.psi), sn = Math.sin(c.psi), jx = (dvx * cs + dvy * sn) / dv, jy = (-dvx * sn + dvy * cs) / dv;      // impulse in the car frame (x fwd, y left)
        const s = c.spec, d = clamp(s.Izz * dr / (s.m * dv), -s.L / 2, s.L / 2);      // lever arm: r x J = Izz dr / m
        let rx = d * jy, ry = -d * jx; const nose = view.noseX || s.L / 2, tail = view.tailX || -s.L / 2, hw = s.W / 2;
        // walk from the line of action against the impulse to the plan outline
        let t = 9; if (jx < -1e-3) t = Math.min(t, (nose - rx) / -jx); if (jx > 1e-3) t = Math.min(t, (tail - rx) / -jx); if (jy < -1e-3) t = Math.min(t, (hw - ry) / -jy); if (jy > 1e-3) t = Math.min(t, (-hw - ry) / -jy);
        rx = clamp(rx - jx * t, tail, nose); ry = clamp(ry - jy * t, -hw, hw);
        const ex = dv - allow;
        if (ex >= 2.4) { if (coolT <= 0) { coolT = 0.12; impact(rx, -ry, ex); } }
        else { scrapeLvl = Math.min(1, scrapeLvl + 0.35); if (scrapeT <= 0) { scrapeT = 0.15; impact(rx, -ry, ex); } }
      }
    }
    scrapeLvl = Math.max(0, scrapeLvl - dt * 3);
    if (scrG && ac) scrG.gain.setTargetAtTime(scrapeLvl * 0.22 * vol() * (game.settings.sound ? 1 : 0) * (c.speed > 2 ? 1 : 0), ac.currentTime, 0.05);
    else if (scrapeLvl > 0) audio();
    if (scrF && ac) scrF.frequency.setTargetAtTime(1400 + 120 * clamp(c.speed || 0, 0, 30), ac.currentTime, 0.1);
    // Full: alignment pull and a top-speed cap
    if (mode === 'full') { D.steer = pull; D.gasMul = vcap < 99 ? clamp((vcap - (c.speed || 0)) / 4, 0.15, 1) : 1; } else { D.steer = 0; D.gasMul = 1; }
    updSmoke(Math.min(dt, 0.1));
    if (hudDirty) drawHud();
  });
  // pursuit.js changes the tyres when a chase ends; keep our own puncture flag in step (flatOK is reserved for tools)
  game.on('repair', () => { hudDirty = true; });
})();
