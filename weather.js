/* Bloomfield Drift — weather (BD.weather, BD.wetPatch): clear, cloudy, rain and fog, picked in Options or random in free roam.
   - THE SKY AND LIGHT: each weather is a target for sky.js (cloud cover, storm darkness, turbidity, ground fog, haze), eased over
     a few seconds when picked in Options and over about 40 s when the random weather changes (every 6-10 minutes).
   - RAIN: streaks in a 56 x 30 x 56 m box that wraps round the camera, all moved on the GPU (one draw; the CPU only advances one
     drift vector), stretched along the drops' velocity relative to the camera, so they slant past a moving car; splashes on the
     ground round the camera (rings that widen and fade, respawned on the terrain); spray off the tyres of the player's car on wet
     asphalt (a mist that grows and drifts behind, rate with speed). Counts scale with the quality preset.
   - WET GROUND: the ground darkens as it wets (about 25 s of rain to soak, 2.5 minutes to dry; picked in Options: at once).
     BD.wetPatch(material, kind) teaches the road, road-paint, lot and pavement materials (world.js and routes.js's) to go wet:
     darker albedo, puddles from a tiling noise in the low spots of the pattern, a Fresnel reflection of the sky, a sharp sun (or
     moon) glint, and at night the eight nearest street lamps reflected as long streaks (wet-road highlights stretch toward the
     viewer). Shared uniforms: one update a frame for every patched material. The night Phong road also turns glossy for the
     headlights. Quality 0 drops the lamp streaks.
   - GRIP: DriftPhysics.setWetness(wet) (physics.js's hook): wet asphalt keeps 75 % of its grip.
   - WIND: W.gust raises the trees' sway in rain.
   - OPTIONS: wires #segWeather (random | clear | cloudy | rain | fog, saved as bd.weather) and #segPost (post effects on/off, saved
     as bd.post, BD.fx.setEnabled) itself once the game has loaded; game.js is not involved.
   Public surface: BD.weather = { set(kind, seconds), kind, wet (0..1), rain (0..1), info() }, BD.wetPatch(material, kind:
   'road' | 'mark' | 'terrain' | 'phong'). Reads BD.game (camera, renderer, car, view, store, world) and BD.sky. No per-frame allocation. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {}), T = THREE;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // sky.js targets per weather; rain 0..1 is this file's own
  const KINDS = {
    clear: { cover: 0.35, dark: 0, turb: 1.1, fog: 0, haze: 0, rain: 0 },
    cloudy: { cover: 0.93, dark: 0.12, turb: 1.8, fog: 0, haze: 0.35, rain: 0 },
    rain: { cover: 1.0, dark: 0.42, turb: 2.6, fog: 0.06, haze: 0.9, rain: 1 },
    fog: { cover: 0.8, dark: 0.08, turb: 3.0, fog: 1, haze: 1, rain: 0 },
  };
  const RANDOM = [['clear', 0.45], ['cloudy', 0.25], ['rain', 0.18], ['fog', 0.12]];

  // ---------- shared noise and the wet-surface uniforms ----------
  function noiseTex() {
    const N = 64, d = new Uint8Array(N * N * 4);
    const h = (i, j, s) => { let x = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967295; };
    for (let c = 0; c < 4; c++) {
      const cells = [4, 8, 16, 32][c];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x / N * cells, fy = y / N * cells, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
        const a = h(i % cells, j % cells, c), b = h((i + 1) % cells, j % cells, c), e = h(i % cells, (j + 1) % cells, c), f = h((i + 1) % cells, (j + 1) % cells, c);
        d[(y * N + x) * 4 + c] = Math.round(255 * ((a * (1 - su) + b * su) * (1 - sv) + (e * (1 - su) + f * su) * sv));
      }
    }
    const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipMapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  const NL = 8;
  const WU = {
    uWet: { value: 0 }, uPud: { value: 0 }, uWetSky: { value: new T.Vector3(0.3, 0.35, 0.4) }, uWetSunD: { value: new T.Vector3(0, 1, 0) },
    uWetSunC: { value: new T.Vector3() }, uLampC: { value: new T.Vector3(1.0, 0.72, 0.42) }, uWetNoise: { value: noiseTex() },
    uLampP: { value: Array.from({ length: NL }, () => new T.Vector4(0, -1e4, 0, 0)) },
  };
  let lampsOn = true;
  // three r128 uploads cameraPosition only to Phong, Standard and Shader materials: the Lambert patches read this instead (world.js keeps it current)
  const CAM = B.camPos || (B.camPos = { value: new T.Vector3() });
  const patched = new Set();

  const VERT = `#include <begin_vertex>
  vWetPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
  const PARS = `uniform float uWet, uPud; uniform vec3 uWetCam, uWetSky, uWetSunD, uWetSunC, uLampC; uniform vec4 uLampP[${NL}]; uniform sampler2D uWetNoise; varying vec3 vWetPos;\n`;
  // albedo: wet asphalt is about 40 % darker; puddles darker still (they are mirrors, their colour is the reflection)
  const ALBEDO = `
  #ifdef WET_TERRAIN
    float wetMask = paved;
  #else
    float wetMask = 1.0;
  #endif
  float wetNb = 0.5, wetM = uWet * wetMask, wetPud = 0.0;
  if (uWet > 0.001) {      // dry: one uniform test, no fetches
    float wetNa = texture2D(uWetNoise, vWetPos.xz * 0.021).r; wetNb = texture2D(uWetNoise, vWetPos.xz * 0.093).g;
    wetPud = smoothstep(0.60, 0.68, wetNa * 0.72 + wetNb * 0.28) * uPud * wetMask;
  }
  diffuseColor.rgb *= (1.0 - 0.42 * wetM - 0.35 * wetPud)
  #ifdef WET_TERRAIN
    * (1.0 - 0.14 * uWet * (1.0 - paved))
  #endif
  ;
  #include <emissivemap_fragment>`;
  const REFLECT = `
  if (uWet > 0.001 && wetMask > 0.001) {
    vec3 wV = normalize(uWetCam - vWetPos);
    vec2 wg = (vec2(wetNb, texture2D(uWetNoise, vWetPos.xz * 0.41).b) - 0.5) * 0.24 * (1.0 - wetPud);      // aggregate texture: the glints break up
    vec3 wN = normalize(vec3(wg.x, 1.0, wg.y)), wR = reflect(-wV, wN);
    float wF = 0.02 + 0.6 * pow(1.0 - max(dot(wN, wV), 0.0), 5.0), gloss = wetM * 0.4 + wetPud * 0.9;
    vec3 add = uWetSky * wF * gloss * mix(0.16, 1.0, smoothstep(0.1, 0.6, wR.y));      // low reflections see the tree line and buildings, not open sky
    float wsh = 1.0;
    #if defined(WET_SHADOWMASK) && defined(USE_SHADOWMAP)
      wsh = getShadowMask();
    #endif
    add += uWetSunC * pow(max(dot(wR, uWetSunD), 0.0), mix(90.0, 1400.0, wetPud)) * gloss * wsh * mix(3.0, 26.0, wetPud) * (0.3 + 0.7 * wF * 8.0);
    #ifdef WET_LAMPS
    vec2 wrh = normalize(wR.xz + 1e-5);
    for (int i = 0; i < ${NL}; i++) {
      vec4 L = uLampP[i]; if (L.w <= 0.0) continue;
      vec3 d = L.xyz - vWetPos; float dist = length(d); d /= dist;
      float az = max(dot(wrh, normalize(d.xz + 1e-5)), 0.0), el = wR.y - d.y;
      add += uLampC * L.w * pow(az, 500.0) * exp(-el * el * 14.0) * gloss * 5.0 / (1.0 + dist * dist * 0.003);
    }
    #endif
    gl_FragColor.rgb += add;
  }
  #include <tonemapping_fragment>`;

  /** Makes a road, paint or pavement material react to the weather. kind: 'road' | 'mark' | 'terrain' | 'phong'. Safe to call twice. */
  B.wetPatch = function (m, kind) {
    if (!m || patched.has(m)) return; patched.add(m);
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.call(m) : '';
    m.defines = Object.assign({}, m.defines, kind === 'terrain' ? { WET_TERRAIN: 1 } : {}, kind === 'phong' ? {} : { WET_SHADOWMASK: 1 }, lampsOn ? { WET_LAMPS: 1 } : {});
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      Object.assign(sh.uniforms, WU); sh.uniforms.uWetCam = CAM;
      sh.vertexShader = 'varying vec3 vWetPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', VERT);
      let f = PARS + sh.fragmentShader.replace('#include <emissivemap_fragment>', ALBEDO).replace('#include <tonemapping_fragment>', REFLECT);
      if (kind === 'phong') f = f.replace('#include <lights_phong_fragment>', `#include <lights_phong_fragment>
  material.specularColor = mix(material.specularColor, vec3(0.35), wetM + wetPud); material.specularShininess = mix(material.specularShininess, 180.0, clamp(wetM + wetPud, 0.0, 1.0));`);
      sh.fragmentShader = f;
    };
    m.customProgramCacheKey = () => prevKey + '|wet:' + kind;
    m.needsUpdate = true;
  };

  // ---------- rain, splashes, spray ----------
  const BOX = new T.Vector3(56, 30, 56);
  const RAIN_VS = `attribute vec2 aCorner; uniform vec3 uCam, uDrift, uBox, uRel; uniform float uW, uT; varying float vA, vE, vS;
    void main(){ vec3 q = mod(position * uBox + uDrift - uCam, uBox) - 0.5 * uBox; vec3 p = uCam + q;
      vec3 dir = normalize(uRel); float len = max(length(uRel) * uT, 0.35);
      vec3 view = normalize(p - cameraPosition), side = normalize(cross(dir, view)) * uW;
      p += side * aCorner.x - dir * len * aCorner.y;
      float dist = length(q); vA = smoothstep(0.6, 2.5, dist) * (1.0 - smoothstep(0.3 * uBox.x, 0.5 * uBox.x, length(q.xz)));
      vE = aCorner.y; vS = aCorner.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
  const RAIN_FS = `uniform vec4 uCol; varying float vA, vE, vS;
    void main(){ float a = uCol.a * vA * sin(3.14159 * vE) * (1.0 - vS * vS); if (a < 0.004) discard; gl_FragColor = vec4(uCol.rgb, a); }`;
  const PT_VS = `attribute float aLife; uniform float uScale, uSize, uGrow; varying float vLife;
    void main(){ vLife = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = aLife <= 0.0 ? 0.0 : uSize * (uGrow > 0.5 ? 0.35 + aLife * 1.4 : 0.25 + aLife) * uScale / max(-mv.z, 0.1); }`;
  const SPLASH_FS = `uniform vec4 uCol; varying float vLife;
    void main(){ vec2 p = (gl_PointCoord - 0.5) * vec2(2.0, 4.2); float r = length(p); float ring = smoothstep(vLife - 0.25, vLife, r) * (1.0 - smoothstep(vLife, vLife + 0.12, r));
      float a = (ring + 0.6 * (1.0 - smoothstep(0.0, 0.25, r)) * (1.0 - vLife)) * (1.0 - vLife) * uCol.a; if (a < 0.01) discard; gl_FragColor = vec4(uCol.rgb, a); }`;
  const SPRAY_FS = `uniform vec4 uCol; varying float vLife;
    void main(){ vec2 p = gl_PointCoord - 0.5; float a = (1.0 - smoothstep(0.1, 0.5, length(p))) * (1.0 - vLife) * uCol.a; if (a < 0.005) discard; gl_FragColor = vec4(uCol.rgb, a); }`;

  function init(game) {
    const W = game.world, scene = game.scene, cam = game.camera, renderer = game.renderer, store = game.store;
    const P = window.DriftPhysics;
    const S = { kind: 'clear', random: false, wet: 0, rain: 0, rainT: 0, q: 2, nextChange: 0, setWet: -1 };

    // rain streaks: up to 12k quads in one geometry; the quality and the rain amount set the draw range
    const NR = 12000, rp = new Float32Array(NR * 4 * 3), rc = new Float32Array(NR * 4 * 2), ri = new Uint16Array(NR * 6);
    let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let k = 0; k < NR; k++) {
      const x = rnd(), y = rnd(), z = rnd();
      for (let c = 0; c < 4; c++) { rp.set([x, y, z], (k * 4 + c) * 3); rc[(k * 4 + c) * 2] = c & 1 ? 1 : -1; rc[(k * 4 + c) * 2 + 1] = c >> 1; }
      const v = k * 4; ri.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], k * 6);
    }
    const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.BufferAttribute(rp, 3)); rg.setAttribute('aCorner', new T.BufferAttribute(rc, 2)); rg.setIndex(new T.BufferAttribute(ri, 1));
    const RU = { uCam: { value: new T.Vector3() }, uDrift: { value: new T.Vector3() }, uBox: { value: BOX }, uRel: { value: new T.Vector3(0, -9, 0) }, uW: { value: 0.016 }, uT: { value: 0.03 }, uCol: { value: new T.Vector4(0.7, 0.72, 0.75, 0.3) } };
    const rain = new T.Mesh(rg, new T.ShaderMaterial({ uniforms: RU, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, side: T.DoubleSide }));
    rain.frustumCulled = false; rain.renderOrder = 6; rain.visible = false; rain.name = 'weather-rain'; scene.add(rain);

    // splashes and spray: points with a life attribute (0 dead .. 1 gone)
    function points(n, fs, size, grow) {
      const g = new T.BufferGeometry(), pos = new Float32Array(n * 3), life = new Float32Array(n);
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aLife', new T.BufferAttribute(life, 1));
      const u = { uScale: { value: 500 }, uSize: { value: size }, uGrow: { value: grow }, uCol: { value: new T.Vector4(0.8, 0.82, 0.85, 0.5) } };
      const o = new T.Points(g, new T.ShaderMaterial({ uniforms: u, vertexShader: PT_VS, fragmentShader: fs, transparent: true, depthWrite: false }));
      o.frustumCulled = false; o.renderOrder = 6; o.visible = false; scene.add(o);
      return { o, pos, life, u, n, vel: new Float32Array(n * 3), rate: new Float32Array(n) };
    }
    const SP = points(220, SPLASH_FS, 0.45, 0), SY = points(420, SPRAY_FS, 1.1, 1);
    SP.o.name = 'weather-splash'; SY.o.name = 'weather-spray';
    let syI = 0; const sprayAcc = [0, 0, 0, 0];

    const lastCam = new T.Vector3().copy(cam.position), camV = new T.Vector3(), v3 = new T.Vector3(), wp = new T.Vector3();
    const near = new Float32Array(NL * 2).fill(1e12); let lampT = 0;

    function setKind(kind, seconds) {
      const k = KINDS[kind] || KINDS.clear; S.kind = kind in KINDS ? kind : 'clear'; S.rainT = k.rain;
      if (B.sky) B.sky.setWeather({ cover: k.cover, dark: k.dark, turb: k.turb, fog: k.fog, haze: k.haze }, seconds);
      if (!seconds) { S.rain = S.rainT; S.wet = S.rainT; }
    }
    function pickRandom() { let r = Math.random(), k = 'clear'; for (const [n, w] of RANDOM) { if (r < w) { k = n; break; } r -= w; } return k; }
    function choose(v, seconds) {
      S.random = v === 'random'; store.set('weather', v);
      if (S.random) { setKind(pickRandom(), seconds); S.nextChange = 360 + Math.random() * 240; } else setKind(v, seconds);
    }
    // grip follows the ground (only when it changed: setWetness walks the surface table)
    function grip() { const k = Math.round(S.wet * 50) / 50; if (k !== S.setWet && P && P.setWetness) { S.setWet = k; P.setWetness(k); } }

    function setQuality(q) {
      S.q = q; const want = q > 0;
      if (want !== lampsOn) { lampsOn = want; for (const m of patched) { if (want) m.defines.WET_LAMPS = 1; else delete m.defines.WET_LAMPS; m.needsUpdate = true; } }
    }
    const setQ0 = W.setQuality; W.setQuality = function (q) { setQ0(q); setQuality(q); }; setQuality(game.settings.quality);

    // patch the surfaces that are already built (lot clones of the road material too: they share its texture)
    const K = W.kit;
    B.wetPatch(K.roadMat, 'road'); B.wetPatch(K.markMat, 'mark'); B.wetPatch(K.terrainMat, 'terrain');
    scene.traverse((o) => { const m = o.material; if (m && !Array.isArray(m) && m !== K.roadMat && m.map && m.map === K.roadMat.map) B.wetPatch(m, m.isMeshPhongMaterial ? 'phong' : 'road'); });

    W.animated.push((t, dt) => {
      // camera velocity (drops slant past a moving camera); teleports are ignored
      if (dt > 0) { v3.subVectors(cam.position, lastCam).divideScalar(dt); if (v3.lengthSq() < 6400) camV.lerp(v3, Math.min(1, dt * 6)); else camV.set(0, 0, 0); }
      lastCam.copy(cam.position);
      // random weather drifts to another every 6-10 minutes (free roam and races alike)
      if (S.random && (S.nextChange -= dt) <= 0) { setKind(pickRandom(), 40); S.nextChange = 360 + Math.random() * 240; }
      S.rain += clamp(S.rainT - S.rain, -dt / 8, dt / 8);
      if (S.rain > 0.3 && S.rainT) S.wet = Math.min(1, S.wet + dt / 25 * S.rain); else S.wet = Math.max(0, S.wet - dt / 150);
      grip();
      const sv = B.sky ? B.sky.weather : null;
      if (W.gust) W.gust.value = 1 + S.rain * 0.9 + (sv ? sv.cover * 0.25 : 0);
      // wet surfaces
      WU.uWet.value = S.wet; WU.uPud.value = clamp((S.wet - 0.45) / 0.55, 0, 1);
      if (B.sky) { const f = B.sky.uniforms.fogCol.value; WU.uWetSky.value.copy(f).multiplyScalar(0.55); }
      if (W.sun) { WU.uWetSunD.value.copy(W.sunDir); const c = W.sun.color, i = W.sun.intensity; WU.uWetSunC.value.set(c.r * i, c.g * i, c.b * i); }
      const night = W.time === 'night', lamps = W.lampHeads;
      if ((lampT -= dt) <= 0) {     // the eight lamp heads nearest the camera, four times a second
        lampT = 0.25; const L = WU.uLampP.value;
        for (let i = 0; i < NL; i++) { L[i].w = 0; near[i * 2] = 1e12; }
        if (night && lamps && S.wet > 0.01 && lampsOn) {
          const cx = cam.position.x, cz = cam.position.z;
          for (let k = 0; k < lamps.length; k += 3) {
            const d = (lamps[k] - cx) * (lamps[k] - cx) + (lamps[k + 2] - cz) * (lamps[k + 2] - cz); if (d > 40000 || d >= near[(NL - 1) * 2]) continue;
            let j = NL - 1; while (j > 0 && near[(j - 1) * 2] > d) { near[j * 2] = near[(j - 1) * 2]; near[j * 2 + 1] = near[(j - 1) * 2 + 1]; j--; }
            near[j * 2] = d; near[j * 2 + 1] = k;
          }
          for (let i = 0; i < NL; i++) if (near[i * 2] < 1e12) { const k = near[i * 2 + 1]; L[i].set(lamps[k], lamps[k + 1] - 0.4, lamps[k + 2], 1); }
        }
      }
      // rain
      const on = S.rain > 0.01; rain.visible = on; SP.o.visible = on; SY.o.visible = S.wet > 0.05;
      const fogc = game.scene.fog.color, lum = 0.3 * fogc.r + 0.6 * fogc.g + 0.1 * fogc.b;
      const sc = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
      if (on) {
        const n = Math.round([2500, 6000, 12000][S.q] * S.rain); rg.setDrawRange(0, n * 6);
        // drops fall at 9 m/s with the wind (from the west-south-west); the streak is their path relative to the camera in 1/30 s
        const fall = RU.uDrift.value; fall.x = (fall.x + 1.6 * dt) % BOX.x; fall.y = (fall.y - 9 * dt) % BOX.y; fall.z = (fall.z - 0.7 * dt) % BOX.z;
        RU.uRel.value.set(1.6 - camV.x, -9 - camV.y, -0.7 - camV.z); RU.uCam.value.copy(cam.position);
        RU.uCol.value.set(Math.min(1, fogc.r * 1.25 + 0.06), Math.min(1, fogc.g * 1.25 + 0.06), Math.min(1, fogc.b * 1.25 + 0.07), night ? 0.4 : 0.3 + 0.2 * (1 - lum));
        // splashes: respawn on the ground round the camera
        const ns = [70, 140, 220][S.q], h = W.heightXZ;
        SP.u.uScale.value = sc; SP.u.uCol.value.set(RU.uCol.value.x, RU.uCol.value.y, RU.uCol.value.z, night ? 0.45 : 0.55);
        for (let i = 0; i < SP.n; i++) {
          let l = SP.life[i];
          if (i >= ns * S.rain) { SP.life[i] = 0; continue; }
          l = l > 0 ? l + dt * SP.rate[i] : 1.01;
          if (l > 1) { const a = Math.random() * 6.2832, r = 1.5 + Math.sqrt(Math.random()) * 20, x = cam.position.x + Math.cos(a) * r + camV.x * 0.4, z = cam.position.z + Math.sin(a) * r + camV.z * 0.4;
            SP.pos[i * 3] = x; SP.pos[i * 3 + 1] = h(x, z) + 0.1; SP.pos[i * 3 + 2] = z; SP.rate[i] = 2.6 + Math.random() * 2; l = 0.02 + Math.random() * 0.1; }
          SP.life[i] = l;
        }
        SP.o.geometry.attributes.position.needsUpdate = true; SP.o.geometry.attributes.aLife.needsUpdate = true;
      }
      // tyre spray off the player's car on wet asphalt
      if (S.wet > 0.05) {
        const car = game.car, view = game.view; SY.u.uScale.value = sc;
        SY.u.uCol.value.set(Math.min(1, fogc.r * 1.1 + 0.1), Math.min(1, fogc.g * 1.1 + 0.1), Math.min(1, fogc.b * 1.1 + 0.11), night ? 0.12 : 0.2);
        const sp = car ? car.speed : 0, maxN = [140, 280, 420][S.q];
        if (car && view && view.wheels && sp > 4 && !(B.player && B.player.onFoot)) {
          const vx = car.vx, vz = -car.vy;
          for (let w = 0; w < 4 && w < view.wheels.length; w++) {
            if (car.surf[w] !== 1) continue;
            sprayAcc[w] += dt * Math.min(sp - 4, 30) * S.wet * (w > 1 ? 2.2 : 1.2);
            if (sprayAcc[w] < 1) continue;
            view.wheels[w].getWorldPosition(wp);
            while (sprayAcc[w] >= 1) {
              sprayAcc[w] -= 1; const i = syI; syI = (syI + 1) % maxN;
              SY.pos[i * 3] = wp.x + (Math.random() - 0.5) * 0.3; SY.pos[i * 3 + 1] = wp.y - 0.15; SY.pos[i * 3 + 2] = wp.z + (Math.random() - 0.5) * 0.3;
              SY.vel[i * 3] = vx * 0.55 + (Math.random() - 0.5) * 2.2; SY.vel[i * 3 + 1] = 0.8 + Math.random() * 2.2; SY.vel[i * 3 + 2] = vz * 0.55 + (Math.random() - 0.5) * 2.2;
              SY.life[i] = 0.001; SY.rate[i] = 1.1 + Math.random() * 0.8;
            }
          }
        }
        for (let i = 0; i < SY.n; i++) {
          let l = SY.life[i]; if (l <= 0) continue;
          l += dt * SY.rate[i]; if (l >= 1 || i >= maxN) { SY.life[i] = 0; continue; } SY.life[i] = l;
          const k = Math.exp(-dt * 2.2); SY.vel[i * 3] *= k; SY.vel[i * 3 + 2] *= k; SY.vel[i * 3 + 1] = SY.vel[i * 3 + 1] * k - 3 * dt;
          SY.pos[i * 3] += SY.vel[i * 3] * dt; SY.pos[i * 3 + 1] += SY.vel[i * 3 + 1] * dt; SY.pos[i * 3 + 2] += SY.vel[i * 3 + 2] * dt;
        }
        SY.o.geometry.attributes.position.needsUpdate = true; SY.o.geometry.attributes.aLife.needsUpdate = true;
      }
    });

    // Options
    function segUI(id, value, pick) {
      const el = document.getElementById(id); if (!el) return;
      const mark = (v) => { for (const b of el.children) { const on = b.dataset.v === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } };
      mark(value); for (const b of el.children) b.onclick = () => { mark(b.dataset.v); pick(b.dataset.v); };
    }
    const saved = store.get('weather', 'random');
    choose(saved in KINDS || saved === 'random' ? saved : 'random', 0);
    segUI('segWeather', store.get('weather', 'random'), (v) => { choose(v, 3); S.wet = S.rainT; });      // the ground at once (the header's promise), the sky over 3 s
    const post = store.get('post', true);
    if (B.fx && B.fx.setEnabled) B.fx.setEnabled(post);
    segUI('segPost', post ? 1 : 0, (v) => { store.set('post', v === '1'); if (B.fx && B.fx.setEnabled) B.fx.setEnabled(v === '1'); });

    B.weather = {
      get kind() { return S.kind; }, get wet() { return S.wet; }, get rain() { return S.rain; }, get random() { return S.random; },
      /** Sets the weather ('clear' | 'cloudy' | 'rain' | 'fog'), easing over `seconds` (0: at once, ground wetness included). Not saved. */
      set(kind, seconds) { S.random = false; setKind(kind, seconds || 0); },
      uniforms: WU,
      info() { return { kind: S.kind, wet: +S.wet.toFixed(2), rain: +S.rain.toFixed(2), drops: rain.visible ? rg.drawRange.count / 6 : 0, patched: patched.size, mu: P && P.SURF ? P.SURF[1].mu : null }; },
    };
  }

  // start once the game has finished loading (game.js builds the world and the post chain first)
  (function wait() {
    const g = B.game, ld = document.getElementById('load');
    if (g && g.world && g.world.kit && g.camera && ld && ld.hidden) { try { init(g); } catch (e) { console.error('weather failed', e); } return; }
    setTimeout(wait, 150);
  })();
})();
