/* Bloomfield Drift — atmosphere (BD.initAtmosphere, BD.sky): a physically based sky dome, moving procedural clouds, sun and
   moon discs, stars, and the scene's sun / hemisphere / fog / exposure / colour grade matched to that sky, the time of day
   and the weather.
   THE SKY: single scattering in a two-layer atmosphere (Rayleigh 8 km, Mie 1.2 km) with ozone absorption, evaluated per
   pixel on the sky dome: the air mass of the view and sun paths comes from the Kasten-Young formula, the sun path is shortened
   for higher views (their scattering happens higher up), so twilight zeniths stay blue (ozone eats the green) and sunsets go
   orange-red on their own. The same model runs in JavaScript (skyL) whenever the light changes, so the fog colour is the
   rendered horizon (distant terrain melts into the sky instead of into a flat beige), and the hemisphere light takes its
   colour from the sky. Night: the moon is the light (the directional light's direction at 'night'), the sky is its own
   scattering at moon brightness plus airglow, stars twinkle on a 3D cell grid, the moon disc is shaded with a phase.
   CLOUDS: one layer projected on a plane 2 km up, fBm from a 128 px tiling noise texture made here (3 fetches a pixel: two
   octave groups and one toward the sun for self-shadowing), forward-scattering silver linings, dark bases when overcast,
   drifting with the wind. Coverage, darkness and haze come from the weather (BD.sky.setWeather, eased over a few seconds).
   DISPLAY: the dome tone-maps and encodes like every other material (ACES, sRGB), so it matches the post chain in fx.js; the
   sun disc, moon and stars are added after the tone curve (above 1.0 in a half-float target, which is what fx.js's bloom
   and sun-glare test look for). Quality 0 drops the cloud self-shadow fetch and the star layer's second octave.
   Public surface:
     BD.initAtmosphere({ scene, W, sky, sun, hemi, TIMES }) — world.js calls it once at the end of buildWorld; it swaps the
       sky's material, wraps W.setTime (which still returns the exposure, now including the weather) and adds W.sky update.
     BD.sky = { setWeather({ cover, dark, turb, fog, haze }, seconds), weather (eased current values), grade (fx.js reads
       { lo, hi, sat, con }), sunVis (0..1: how much direct sun the weather lets through), setQuality(q), skyL(dir, out) }.
   Fog colour note: three.js r128 mixes fog after tone mapping and encoding, so fog.color is a display-space colour here. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {}), T = THREE;

  // ---------- the model (JS twin of the shader's sky()) ----------
  const BR = [5.8e-3, 13.5e-3, 33.1e-3], BO = [0.65e-3 * 15 / 8, 1.881e-3 * 15 / 8, 0.085e-3 * 15 / 8], BM0 = 2.5e-3, HR = 8, HM = 1.2;
  function air(mu) { mu = Math.max(mu, 0); const deg = 90 - Math.acos(Math.min(1, mu)) * 57.29578; return 1 / (mu + 0.15 * Math.pow(deg + 3.885, -1.253)); }
  /** Scattered radiance (linear, before exposure) toward the eye from direction v for a light at l with strength k. */
  function scatter(vx, vy, vz, l, k, turb, out) {
    const muV = Math.max(vy, 0), ct = vx * l.x + vy * l.y + vz * l.z, bm = BM0 * turb;
    const aV = air(muV), aS = air(Math.max(l.y, 0)) * (1 - 0.75 * Math.sqrt(muV));
    const phR = 0.0596831 * (1 + ct * ct), g = 0.76, phM = 0.0795775 * (1 - g * g) / Math.pow(1 + g * g - 2 * g * ct, 1.5);
    const fade = Math.min(1, Math.max(0, (l.y + 0.1) / 0.12)) * k;
    for (let i = 0; i < 3; i++) {
      const br = BR[i] + BO[i], ts = Math.exp(-(br * HR * aS + bm * HM * aS)), fex = Math.exp(-(br * HR * aV + bm * HM * aV));
      out[i] += ts * (BR[i] * phR + bm * phM) / (BR[i] + bm) * (1 - fex) * fade;
    }
    return out;
  }
  // sun transmittance colour (what the direct light looks like after its path through the air)
  function sunTrans(l, turb, out) { const a = air(Math.max(l.y, 0.0)); for (let i = 0; i < 3; i++) out[i] = Math.exp(-((BR[i] + BO[i]) * HR * a + BM0 * turb * HM * a)); return out; }

  // three r128's ACESFilmicToneMapping and sRGB encode, for display-space colours (fog)
  const M1 = [0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777];
  const M2 = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
  const tA = [0, 0, 0], tB = [0, 0, 0];
  function toDisplay(c, exp, out) {
    for (let i = 0; i < 3; i++) tA[i] = c[i] * exp / 0.6;
    for (let r = 0; r < 3; r++) tB[r] = M1[r * 3] * tA[0] + M1[r * 3 + 1] * tA[1] + M1[r * 3 + 2] * tA[2];
    for (let i = 0; i < 3; i++) { const x = tB[i]; tB[i] = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081); }
    for (let r = 0; r < 3; r++) { const x = Math.min(1, Math.max(0, M2[r * 3] * tB[0] + M2[r * 3 + 1] * tB[1] + M2[r * 3 + 2] * tB[2])); out[r] = x < 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; }
    return out;
  }

  // per time of day: where the real sun is for the sky (at night it is under the horizon and the moon lights the sky),
  // the moon (night only), sky brightness K, and the colour grade (lo = shadow tint, hi = highlight tint, sat, con = contrast)
  const SKY = {
    golden: { sun: null, moon: null, K: 13, lo: [-0.004, 0.0, 0.018], hi: [0.034, 0.012, -0.026], sat: 1.06, con: 1.0 },
    midday: { sun: null, moon: null, K: 12, lo: [0.0, 0.0, 0.010], hi: [0.012, 0.010, 0.0], sat: 1.03, con: 1.04 },
    dusk: { sun: null, moon: null, K: 15, lo: [0.012, -0.012, 0.030], hi: [0.040, 0.004, -0.030], sat: 1.10, con: 1.02 },
    dawn: { sun: null, moon: null, K: 15, lo: [-0.010, 0.0, 0.030], hi: [0.030, 0.012, 0.004], sat: 1.02, con: 1.0 },
    night: { sun: [-0.35, -0.42, -0.5], moon: 'dir', K: 0.0, lo: [-0.008, 0.004, 0.032], hi: [0.022, 0.012, -0.012], sat: 0.86, con: 1.03 },
  };

  // ---------- noise texture for the clouds: 4 channels of tiling value noise at 4, 8, 16, 32 cells ----------
  function noiseTex() {
    const N = 128, d = new Uint8Array(N * N * 4);
    const h = (i, j, s) => { let x = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 2246822519)) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967295; };
    for (let c = 0; c < 4; c++) {
      const cells = 4 << c;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x / N * cells, fy = y / N * cells, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
        const a = h(i % cells, j % cells, c), b = h((i + 1) % cells, j % cells, c), e = h(i % cells, (j + 1) % cells, c), f = h((i + 1) % cells, (j + 1) % cells, c);
        d[(y * N + x) * 4 + c] = Math.round(255 * ((a * (1 - su) + b * su) * (1 - sv) + (e * (1 - su) + f * su) * sv));
      }
    }
    const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipMapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }

  const VS = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const FS = `uniform vec3 sunL, moonL, sunCol, cloudAmb, fogCol; uniform float K, moonK, turb, cover, dark, time, night, fogK, hazeK;
    uniform sampler2D noise; varying vec3 vDir;
    const vec3 BR = vec3(5.8e-3, 13.5e-3, 33.1e-3), BO = vec3(0.65e-3, 1.881e-3, 0.085e-3) * (15.0 / 8.0);
    float air(float mu){ mu = max(mu, 0.0); float deg = 90.0 - acos(min(mu, 1.0)) * 57.29578; return 1.0 / (mu + 0.15 * pow(deg + 3.885, -1.253)); }
    vec3 scatter(vec3 v, vec3 l, float k){
      float muV = max(v.y, 0.0), ct = dot(v, l), bm = 2.5e-3 * turb;
      float aV = air(muV), aS = air(max(l.y, 0.0)) * (1.0 - 0.75 * sqrt(muV));
      float phR = 0.0596831 * (1.0 + ct * ct), g = 0.76, phM = 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * ct, 1.5);
      vec3 ts = exp(-((BR + BO) * 8.0 * aS + bm * 1.2 * aS)), fex = exp(-((BR + BO) * 8.0 * aV + bm * 1.2 * aV));
      return ts * (BR * phR + bm * phM) / (BR + bm) * (1.0 - fex) * clamp((l.y + 0.1) / 0.12, 0.0, 1.0) * k; }
    float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float fbm(vec2 p){ vec4 a = texture2D(noise, p * 0.25), b = texture2D(noise, p * 1.13 + 0.37);
      return a.r * 0.40 + a.g * 0.27 + b.g * 0.16 + b.b * 0.10 + b.a * 0.07; }
    void main(){
      vec3 v = normalize(vDir); float y = v.y;
      vec3 c = vec3(0.0004, 0.0006, 0.0012) * night;   // airglow
      if (K > 0.0) c += scatter(v, sunL, K);
      if (moonK > 0.0) c += scatter(v, moonL, moonK);
      // below the horizon: the haze, darkening toward the ground
      if (y < 0.0) { vec3 vh = normalize(vec3(v.x, 0.0, v.z)); c = vec3(0.0004, 0.0006, 0.0012) * night; if (K > 0.0) c += scatter(vh, sunL, K) * max(1.0 + y * 3.0, 0.0); if (moonK > 0.0) c += scatter(vh, moonL, moonK); }
      // overcast: the scattered sky greys and dims toward the cloud deck's own colour
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, vec3(lum) * vec3(0.95, 1.0, 1.08), cover * 0.75) * (1.0 - dark * 0.55);
      // clouds: a plane 2 km up, drifting
      float yy = max(y, 0.0) + 0.06; vec2 uv = v.xz / yy * 0.7 + vec2(time * 0.004, time * 0.0017);
      float n = (fbm(uv) - 0.5) * 2.0 + 0.5, th = 0.78 - cover * 0.62;
      float d = smoothstep(th, th + 0.22, n) * smoothstep(0.0, 0.16, y);
      if (d > 0.002) {
        float ct = dot(v, sunL);
        #ifdef SELFSHADOW
        float ns = (fbm(uv + sunL.xz * 0.12) - 0.5) * 2.0 + 0.5;
        float lit = exp(-4.0 * max(ns - n + 0.1, 0.0) - 2.0 * d * cover);
        #else
        float lit = exp(-2.5 * d * cover) * (0.55 + 0.45 * (1.0 - n));
        #endif
        float fwd = pow(max(ct, 0.0), 8.0) * 1.6 + 0.35 + 0.25 * ct;
        vec3 cc = cloudAmb * (0.75 - 0.35 * d * cover) + sunCol * lit * fwd;
        cc *= 1.0 - dark * 0.5;
        c = mix(c, cc, d * mix(0.9, 1.0, cover));
      }
      // haze toward the horizon: the fog colour the ground fades into (display -> linear-ish target before the tone curve)
      c = mix(c, fogCol, (1.0 - smoothstep(-0.02, 0.10 * hazeK + 0.02, y)) * fogK);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
      vec3 add = vec3(0.0); float clear = 1.0 - smoothstep(0.0, 0.5, d) ; clear *= 1.0 - cover * 0.9;
      // sun disc (over 1.0: fx.js blooms it and tests its visibility); limb-darkened
      float cs = dot(v, sunL); add += sunCol * smoothstep(0.99990, 0.99996, cs) * 4.0 * (0.6 + 0.4 * smoothstep(0.99990, 1.0, cs)) * clear * (1.0 - night);
      if (night > 0.0) {
        vec3 q = v * 110.0, id = floor(q), f = q - id - 0.5; float r = h3(id);
        float st = step(0.962, r) * smoothstep(0.42, 0.0, length(f)) * (0.35 + 1.1 * h3(id + 3.1)) * (0.7 + 0.3 * sin(time * 2.7 + r * 900.0));
        #ifdef STARS2
        vec3 q2 = v * 260.0, id2 = floor(q2), f2 = q2 - id2 - 0.5; float r2 = h3(id2 + 17.0);
        st += step(0.95, r2) * smoothstep(0.38, 0.0, length(f2)) * 0.35;
        #endif
        add += vec3(0.82, 0.88, 1.0) * st * smoothstep(0.02, 0.25, y) * clear * night;
        // the moon: a lit sphere (waxing gibbous) with maria from the noise texture, and its glow
        float md = dot(v, moonL);
        if (md > 0.9997) {
          vec3 mx = normalize(cross(moonL, vec3(0.0, 1.0, 0.0))), my = cross(mx, moonL);
          vec2 p = vec2(dot(v, mx), dot(v, my)) / 0.0245; float rr = dot(p, p);
          if (rr < 1.0) { vec3 nrm = vec3(p, sqrt(1.0 - rr)); float lit = smoothstep(-0.05, 0.15, dot(nrm, normalize(vec3(-0.75, 0.25, 0.6))));
            float maria = 0.72 + 0.28 * texture2D(noise, p * 0.35 + 0.5).g; add += vec3(0.95, 0.96, 1.0) * 1.4 * lit * maria * (1.0 - smoothstep(0.85, 1.0, rr) * 0.3) * mix(1.0, 0.25, d); }
        }
        add += vec3(0.16, 0.19, 0.27) * (pow(max(md, 0.0), 1500.0) * 0.5 + pow(max(md, 0.0), 60.0) * 0.08) * night * (1.0 - cover * 0.6);
      }
      gl_FragColor.rgb += add; }`;

  B.initAtmosphere = function ({ scene, W, sky, sun, hemi, TIMES }) {
    const lin = B.util.lin;
    const U = {
      sunL: { value: new T.Vector3(0, 1, 0) }, moonL: { value: new T.Vector3(0, -1, 0) }, sunCol: { value: new T.Vector3(1, 1, 1) }, cloudAmb: { value: new T.Vector3() },
      fogCol: { value: new T.Vector3() }, K: { value: 20 }, moonK: { value: 0 }, turb: { value: 1.5 }, cover: { value: 0.3 }, dark: { value: 0 },
      time: { value: 0 }, night: { value: 0 }, fogK: { value: 0.5 }, hazeK: { value: 1 }, noise: { value: noiseTex() },
    };
    const mat = new T.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, side: T.BackSide, depthWrite: false, fog: false, defines: { SELFSHADOW: 1, STARS2: 1 } });
    sky.material.dispose(); sky.material = mat;

    // weather: target and eased current values. cover 0..1 cloud cover, dark 0..1 storm darkness, turb haze turbidity (1 clear .. 6 murky),
    // fog 0..1 ground fog, haze 0..1 extra horizon haze
    const cur = { cover: 0.35, dark: 0, turb: 1.1, fog: 0, haze: 0 }, tgt = Object.assign({}, cur);
    let rate = 0.4, dirty = true;
    const grade = { lo: new T.Vector3(), hi: new T.Vector3(), sat: 1, con: 1 };
    const sunVis = { value: 1 };
    const base = { exp: 1, si: 1, hi: 1, fd: 0.0002, sun: new T.Color(), sky: new T.Color(), gnd: new T.Color() };
    const sDir = new T.Vector3(), mDir = new T.Vector3(), tv = new T.Vector3(), c3 = [0, 0, 0], s3 = [0, 0, 0], d3 = [0, 0, 0], tc = new T.Color();
    let tname = 'golden';

    function apply() {
      const t = TIMES[tname] || TIMES.golden, k = SKY[tname] || SKY.golden, w = cur;
      const night = tname === 'night';
      // directions: the world's light direction is the sun by day and the moon at night
      if (night) { sDir.fromArray(k.sun).normalize(); mDir.copy(W.sunDir); } else { sDir.copy(W.sunDir); mDir.set(0, -1, 0); }
      U.sunL.value.copy(sDir); U.moonL.value.copy(mDir);
      U.K.value = k.K; U.moonK.value = night ? 0.004 : 0; U.night.value = night ? 1 : 0;
      U.turb.value = w.turb; U.cover.value = w.cover; U.dark.value = w.dark;
      // the direct light: the time's tuned colour, nudged by the real path through the air, and dimmed by cloud
      const vis = Math.max(0, 1 - Math.pow(Math.max(0, w.cover - 0.35) / 0.65, 1.3) * 0.92) * (1 - w.fog * 0.75) * (1 - w.dark * 0.5);
      sunVis.value = vis;
      if (!night) { sunTrans(sDir, w.turb, s3); const m = Math.max(s3[0], s3[1], s3[2]); tc.setRGB(s3[0] / m, s3[1] / m, s3[2] / m); sun.color.copy(base.sun).lerp(tc, 0.35); }
      else sun.color.copy(base.sun);
      sun.intensity = base.si * vis;
      // sun disc / cloud light colour for the dome (linear)
      if (!night) { sunTrans(sDir, w.turb, s3); U.sunCol.value.set(s3[0], s3[1], s3[2]).multiplyScalar(k.K * 0.08 * (0.35 + 0.65 * vis)); }
      else U.sunCol.value.set(0.9, 0.95, 1.0).multiplyScalar(0.0016);
      // the sky's average colour up high: the hemisphere light's sky colour; overcast evens and raises the fill
      c3[0] = c3[1] = c3[2] = 0;
      for (let a = 0; a < 6; a++) { const az = a * 1.0472; for (const el of [0.25, 0.7]) { const ce = Math.sqrt(1 - el * el); scatter(Math.cos(az) * ce, el, Math.sin(az) * ce, sDir, k.K, w.turb, c3); } }
      for (let i = 0; i < 3; i++) c3[i] /= 12;
      const cl = Math.max(c3[0], c3[1], c3[2]) || 1;
      if (!night) { tc.setRGB(c3[0] / cl, c3[1] / cl, c3[2] / cl); hemi.color.copy(base.sky).lerp(tc, 0.5); } else hemi.color.copy(base.sky);
      hemi.color.lerp(tc.setRGB(0.85, 0.88, 0.92), w.cover * 0.6);
      hemi.groundColor.copy(base.gnd).multiplyScalar(1 - w.cover * 0.25);
      hemi.intensity = base.hi * (1 + 0.32 * (1 - vis)) * (1 - w.dark * 0.35);
      // clouds' ambient: the zenith's colour, brighter by day
      U.cloudAmb.value.set(c3[0], c3[1], c3[2]).multiplyScalar(night ? 1 : 1.6).lerp(tv.set(0.5, 0.52, 0.55).multiplyScalar(night ? 0.003 : k.K * 0.025), w.cover * 0.6);
      // exposure: overcast is flatter and a touch brighter to compensate (the eye adapts), storms stay dark
      const exp = base.exp * (1 + 0.18 * (1 - vis)) * (1 - 0.18 * w.dark);
      W.exposure = exp;
      const R = B.game && B.game.renderer; if (R) R.toneMappingExposure = exp;
      // fog: the horizon's display colour, averaged round the compass with the sun side weighted in, so the land fades into the sky
      c3[0] = c3[1] = c3[2] = 0;
      for (let a = 0; a < 8; a++) { const az = a * 0.7854; scatter(Math.cos(az), 0.04, Math.sin(az), sDir, k.K, w.turb, c3); if (night) scatter(Math.cos(az), 0.04, Math.sin(az), mDir, 0.004, w.turb, c3); }
      for (let i = 0; i < 3; i++) c3[i] = c3[i] / 8 + (night ? [0.0004, 0.0006, 0.0012][i] : 0);
      const lum = 0.2126 * c3[0] + 0.7152 * c3[1] + 0.0722 * c3[2];
      for (let i = 0; i < 3; i++) c3[i] = (c3[i] + (lum * [0.95, 1, 1.08][i] - c3[i]) * w.cover * 0.75) * (1 - w.dark * 0.55);
      U.fogCol.value.set(c3[0], c3[1], c3[2]);
      toDisplay(c3, exp, d3);
      if (night) { tc.setRGB(d3[0], d3[1], d3[2]); scene.fog.color.copy(lin(t.fog)).lerp(tc, 0.5); }
      else scene.fog.color.setRGB(d3[0], d3[1], d3[2]);
      // fog/haze: the time's tuned density, thicker with haze and fog weather (fog: about 250 m visibility at full)
      scene.fog.density = base.fd * (1 + w.haze * 1.6 + w.cover * 0.35) + w.fog * 0.0085;
      U.fogK.value = 0.55 + 0.45 * Math.max(w.fog, w.haze); U.hazeK.value = 1 + w.fog * 2.5 + w.haze;
      // grade
      grade.lo.fromArray(k.lo).lerp(tv.set(-0.004, 0.0, 0.02), w.cover * 0.5); grade.hi.fromArray(k.hi).multiplyScalar(0.4 + 0.6 * vis);
      grade.sat = k.sat * (1 - 0.16 * w.cover - 0.1 * w.fog); grade.con = k.con * (1 - 0.06 * w.cover - 0.1 * w.fog);
      dirty = false;
    }

    const setTime0 = W.setTime;
    W.setTime = function (name) {
      const e = setTime0(name), t = TIMES[name] || TIMES.golden; tname = name in TIMES ? name : 'golden';
      base.exp = e; base.si = t.si; base.hi = t.hi; base.fd = t.fd; base.sun.copy(lin(t.sun)); base.sky.copy(lin(t.sky)); base.gnd.copy(lin(t.gnd));
      apply(); return W.exposure;
    };
    W.animated.push((t, dt, cam) => {
      U.time.value = t;
      let moved = dirty;
      const a = 1 - Math.exp(-dt * rate);
      for (const key in tgt) { const d = tgt[key] - cur[key]; if (Math.abs(d) > 1e-4) { cur[key] += d * a; moved = true; } else cur[key] = tgt[key]; }
      if (moved) apply();
    });

    const api = B.sky = {
      weather: cur, grade, sunVis,
      /** Eases the weather toward w over about `seconds` (0 = at once). Keys: cover, dark, turb, fog, haze. */
      setWeather(w, seconds) { Object.assign(tgt, w); if (!seconds) { Object.assign(cur, tgt); dirty = true; apply(); } else rate = 3 / seconds; },
      setQuality(q) { const d = q > 0 ? { SELFSHADOW: 1, STARS2: 1 } : {}; mat.defines = d; mat.needsUpdate = true; },
      skyL(v, out) { out[0] = out[1] = out[2] = 0; return scatter(v.x, v.y, v.z, sDir, (SKY[tname] || SKY.golden).K, cur.turb, out); },
      uniforms: U,
    };
    const setQ0 = W.setQuality; W.setQuality = function (q) { setQ0(q); api.setQuality(q); };
    return api;
  };
})();
