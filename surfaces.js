/* Bloomfield Drift — surface detail (BD.detailPatch): procedural detail for the asphalt, concrete, grass and road paint that the
   lidar colours alone leave flat, generated here in code (no image files).
   - A 256 px tiling detail texture made at load: R smooth noise (16 cells), G aggregate (thousands of stones and pits, wrapped
     at the edges), B grass clumps (64 cells, sharpened), A macro noise (4 cells).
   - ASPHALT AND CONCRETE (the road ribbons, lots, the pavement in the terrain, the night road): tonal patches at 90 m and 14 m
     (older and fresher stretches, darker repair patches with crisp edges), aggregate grain up close; relief: the grain's
     gradient is a per-pixel normal, so the low sun rakes across the stones and the pits hold a little shadow (the Lambert
     materials light per vertex; this scales their direct light per pixel by the bumped normal's sun term, inside the shadow
     mask, and their fill by a cavity term).
   - GRASS (the terrain off the pavement, town and corridors): dry straw and lush green patches at 60 m, mottling at 8 m,
     clumps up close with the same relief; fields and woods floors keep their lidar colour underneath.
   - ROAD PAINT: worn where the noise is low (the paint thins toward the asphalt in patches).
   Fine detail fades out between 25 and 90 m (no shimmer far off). Quality 2 everything; 1 the tonal and wear layers only (no
   grain or relief); 0 none (the plain materials, for weak PCs). Each patched material reads the same shared uniforms (the sun direction).
   Public surface: BD.detailPatch(material, kind: 'road' | 'terrain' | 'mark'), BD.surfaces.setLite(bool); applies itself to world.js's materials once the
   game has loaded. No per-frame work beyond copying the sun direction. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {}), T = THREE;

  function detailTex() {
    const N = 256, d = new Uint8Array(N * N * 4);
    const h = (i, j, s) => { let x = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1103515245)) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967295; };
    const vn = (x, y, cells, s) => { const fx = x / N * cells, fy = y / N * cells, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const a = h(i % cells, j % cells, s), b = h((i + 1) % cells, j % cells, s), e = h(i % cells, (j + 1) % cells, s), f = h((i + 1) % cells, (j + 1) % cells, s);
      return (a * (1 - su) + b * su) * (1 - sv) + (e * (1 - su) + f * su) * sv; };
    const agg = new Float32Array(N * N).fill(0.5);
    let sd = 99; const r = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let k = 0; k < 9000; k++) {      // stones (light, raised) and pits (dark), 1-3 px, wrapped
      const cx = r() * N, cy = r() * N, rad = 0.7 + r() * 1.6, v = r() < 0.7 ? 0.25 + r() * 0.3 : -0.3 - r() * 0.2;
      for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
        const dd = Math.hypot(x - cx, y - cy) / rad; if (dd > 1) continue; const q = ((y + N) % N) * N + (x + N) % N; agg[q] = Math.max(0, Math.min(1, agg[q] + v * (1 - dd * dd)));
      }
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const q = (y * N + x) * 4, gr = vn(x, y, 64, 3) * 0.65 + vn(x, y, 128, 4) * 0.35;
      d[q] = 255 * vn(x, y, 16, 1); d[q + 1] = 255 * agg[y * N + x]; d[q + 2] = 255 * Math.max(0, Math.min(1, (gr - 0.5) * 1.8 + 0.5)); d[q + 3] = 255 * (vn(x, y, 4, 2) * 0.7 + vn(x, y, 8, 5) * 0.3);
    }
    const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipMapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  // wear sheet, 512 px for a 24 m tile: R tar-sealed cracks (dark), G oil and tyre stains (dark blobs), B repair patches (0.5 = none)
  function wearTex() {
    const N = 512, chan = (draw) => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
      for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { g.save(); g.translate(ox, oy); draw(g); g.restore(); } return g.getImageData(0, 0, N, N).data; };
    let sd = 4242; const r = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const cracks = [], stains = [], patches = [];
    for (let k = 0; k < 26; k++) { let x = r() * N, y = r() * N, a = r() * 6.28; const pts = [[x, y]]; for (let q = 0; q < 14; q++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 14; y += Math.sin(a) * 14; pts.push([x, y]); } cracks.push([pts, 1.2 + r() * 2.4, 0.35 + r() * 0.45]); }
    for (let k = 0; k < 70; k++) { let x = r() * N, y = r() * N, a = r() * 6.28; const pts = [[x, y]]; for (let q = 0; q < 5; q++) { a += (r() - 0.5) * 1.6; x += Math.cos(a) * 6; y += Math.sin(a) * 6; pts.push([x, y]); } cracks.push([pts, 0.8, 0.25 + r() * 0.3]); }
    for (let k = 0; k < 18; k++) stains.push([r() * N, r() * N, 6 + r() * 22, 0.12 + r() * 0.3, r() * 3, 0.5 + r() * 0.5]);
    for (let k = 0; k < 5; k++) patches.push([r() * N, r() * N, 30 + r() * 90, 20 + r() * 50, r() < 0.5 ? 0.3 + r() * 0.12 : 0.62 + r() * 0.1]);
    const R = chan((g) => { g.lineCap = g.lineJoin = 'round'; for (const [pts, w, al] of cracks) { g.strokeStyle = `rgba(0,0,0,${al})`; g.lineWidth = w; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke(); } });
    const G = chan((g) => { for (const [x, y, rad, al, rot, sq] of stains) { g.save(); g.translate(x, y); g.rotate(rot); g.scale(1, sq); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad); gr.addColorStop(0, `rgba(0,0,0,${al})`); gr.addColorStop(0.6, `rgba(0,0,0,${al * 0.6})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rad, 0, 7); g.fill(); g.restore(); } });
    const Bp = chan((g) => { g.fillStyle = 'rgb(128,128,128)'; g.fillRect(-N, -N, 3 * N, 3 * N); for (const [x, y, w, h, v] of patches) { const c = Math.round(v * 255); g.fillStyle = `rgb(${c},${c},${c})`; g.fillRect(x, y, w, h); } });
    const d = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) { d[i * 4] = R[i * 4]; d[i * 4 + 1] = G[i * 4]; d[i * 4 + 2] = Bp[i * 4]; d[i * 4 + 3] = 255; }
    const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipMapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.flipY = false; t.needsUpdate = true;
    return t;
  }
  const DU = { uDet: { value: detailTex() }, uWear: { value: wearTex() }, uDetSun: { value: new T.Vector3(0, 1, 0) } };
  let lite = false, off = false; const patched = new Set();
  // three r128 uploads cameraPosition only to Phong, Standard and Shader materials: the Lambert patches read this instead (world.js keeps it current)
  const CAM = B.camPos || (B.camPos = { value: new T.Vector3() });


  const PARS = 'uniform sampler2D uDet, uWear; uniform vec3 uDetSun, uCamP; varying vec3 vDetPos; varying vec2 vSide;\n';
  // albedo, after the material's own colour (and world.js's pavement code, which defines `paved` on the terrain)
  const ALBEDO = `#include <alphamap_fragment>
  vec2 dP = vDetPos.xz; float dFine = 1.0 - smoothstep(25.0, 90.0, length(uCamP - vDetPos)), dBump = 0.0, dCav = 1.0, dTrack = 0.0;
  vec4 dMac = texture2D(uDet, dP * 0.011), dMid = texture2D(uDet, dP * 0.071 + 0.31);
  #if defined(DET_ROAD) || defined(DET_TERRAIN)
  {
    #ifdef DET_TERRAIN
      float dPave = paved;
    #else
      float dPave = 1.0;
    #endif
    // asphalt / concrete: older and fresher stretches, darker repair patches with crisp edges
    float dk = 0.84 + 0.30 * dMac.a + 0.14 * (dMid.r - 0.5) - 0.20 * smoothstep(0.735, 0.745, dMid.a);
    vec4 dW = texture2D(uWear, dP / 24.0);
    dk *= mix(1.0, 0.45 + 0.55 * dW.r, 0.8) * (0.55 + 0.45 * dW.g) * (1.0 + (dW.b - 0.5) * 0.7);      // cracks, stains, repairs
    #ifdef DET_ROAD
    if (vSide.y > 1.5) {      // wheel paths: each lane's two tracks darker and smoother; the verges dusty
      float a = abs(vSide.x), lc = vSide.y * 0.5, t = exp(-pow((a - lc + 0.85) / 0.38, 2.0)) + exp(-pow((a - lc - 0.85) / 0.38, 2.0));
      dk *= 1.0 - 0.16 * t * (0.7 + 0.3 * dMid.g); dTrack = t;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.14, 0.11), smoothstep(vSide.y - 0.9, vSide.y, a) * 0.22);
    }
    #endif
    // grass: dry straw and lush patches, mottling
    vec3 dg = mix(vec3(0.88, 1.05, 0.84), vec3(1.12, 1.0, 0.70), smoothstep(0.3, 0.72, dMac.a)) * (0.86 + 0.28 * dMid.r);
    diffuseColor.rgb *= mix(dg, vec3(dk), dPave);
    #ifndef DET_LITE
    if (dFine > 0.0) {      // up close only: one height layer (aggregate on pavement, clumps on grass) for colour, relief and cavities
      float dSc = dPave > 0.5 ? 0.85 : 1.6; vec4 dSel = dPave > 0.5 ? vec4(0.0, 1.0, 0.0, 0.0) : vec4(0.0, 0.0, 1.0, 0.0);
      vec2 dQ = dP * dSc, dE = vec2(0.5 / 256.0, 0.0);
      float dH = dot(texture2D(uDet, dQ), dSel);
      diffuseColor.rgb *= mix(1.0, dPave > 0.5 ? 0.80 + 0.40 * dH : 0.74 + 0.52 * dH, dFine * (1.0 - 0.6 * dTrack));
      // relief: finite differences of the height layer (half a texel) give a per-pixel normal
      float hx = dot(texture2D(uDet, dQ + dE.xy), dSel) - dH, hz = dot(texture2D(uDet, dQ + dE.yx), dSel) - dH;
      vec3 dN = normalize(mix(vec3(0.0, 1.0, 0.0), normalize(vec3(-hx, 0.06, -hz)), 0.55));
      dCav = mix(1.0, 0.72 + 0.4 * dH, dFine);
      float dSunY = max(uDetSun.y, 0.08); dBump = dFine * (clamp(max(dot(dN, uDetSun), 0.0) / dSunY, 0.35, 1.9) - 1.0);
    }
    #endif
  }
  #endif
  #ifdef DET_MARK
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045), (1.0 - smoothstep(0.22, 0.5, dMid.r * 0.6 + dMac.a * 0.4)) * 0.55);
  #endif`;
  const LIGHT = `reflectedLight.directDiffuse *= 1.0 + dBump; reflectedLight.indirectDiffuse *= dCav;
  #include <aomap_fragment>`;

  /** Adds procedural surface detail to a road ('road'), terrain ('terrain', needs world.js's `paved`) or road-paint ('mark') material. */
  B.detailPatch = function (m, kind) {
    if (!m || patched.has(m)) return; patched.add(m);
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.call(m) : '';
    m.defines = Object.assign({}, m.defines, { ['DET_' + kind.toUpperCase()]: 1 }, lite ? { DET_LITE: 1 } : {}, off ? { DET_OFF: 1 } : {});
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      Object.assign(sh.uniforms, DU); sh.uniforms.uCamP = CAM;
      sh.vertexShader = 'varying vec3 vDetPos; varying vec2 vSide; attribute vec2 aSide;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDetPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vSide = aSide;');
      if (!(m.defines && m.defines.DET_OFF)) sh.fragmentShader = PARS + sh.fragmentShader.replace('#include <alphamap_fragment>', ALBEDO).replace('#include <aomap_fragment>', LIGHT);
    };
    m.customProgramCacheKey = () => prevKey + '|det:' + kind;
    m.needsUpdate = true;
  };

  function init(game) {
    const W = game.world, K = W.kit;
    // quality 2 full, 1 the tonal layers only, 0 none (weak PCs)
    const setLite = (q) => { const want = q < 2, o = q < 1; if (want === lite && o === off) return; lite = want; off = o; for (const m of patched) { if (lite) m.defines.DET_LITE = 1; else delete m.defines.DET_LITE; if (off) m.defines.DET_OFF = 1; else delete m.defines.DET_OFF; m.needsUpdate = true; } };
    setLite(game.settings.quality);
    const setQ0 = W.setQuality; W.setQuality = function (q) { setQ0(q); qNow = q; setLite(q); };
    B.detailPatch(K.roadMat, 'road'); B.detailPatch(K.terrainMat, 'terrain'); B.detailPatch(K.markMat, 'mark');
    game.scene.traverse((o) => { const m = o.material; if (m && !Array.isArray(m) && m.map && m.map === K.roadMat.map) B.detailPatch(m, 'road'); });   // lots and the night road
    W.animated.push(() => { DU.uDetSun.value.copy(W.sunDir); });
    let qNow = game.settings.quality;
    B.surfaces = { setLite: (on) => setLite(on ? 1 : qNow), setOff: (on) => setLite(on ? 0 : qNow), get lite() { return lite; } };      // tools/measurements      // tools/measurements: the quality 0 path at any quality
  }
  (function wait() {
    const g = B.game, ld = document.getElementById('load');
    if (g && g.world && g.world.kit && ld && ld.hidden) { try { init(g); } catch (e) { console.error('surface detail failed', e); } return; }
    setTimeout(wait, 150);
  })();
})();
