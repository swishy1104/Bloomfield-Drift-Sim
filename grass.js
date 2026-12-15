/* Bloomfield Drift — grass tufts (BD.grass): real blades on the grass round the camera, swaying in the wind.
   One instanced mesh of tufts (seven tapered blades each, no textures, no alpha test), streamed in 6 m cells round the camera:
   a cell's tufts are seeded by its coordinates (the same grass comes back when you return), kept only on grass (W.maskAt 0 and
   W.surface 0, off W.residential's walks and beds and the downtown sidewalks (W.sidewalkRuns); on the golf course only in the rough), set on the terrain (W.heightXZ) and coloured from the ground's own palette
   (W.kit.groundColor) so they melt into the terrain. Blades sway with the trees' wind (W.wind, W.gust: harder in rain) and
   shrink to nothing toward the edge of the field, so cells come and go without popping. New cells are filled up to 24 a frame, nearest first.
   Quality 2: 36 m round the camera, up to 4,400 tufts (about 2,000 on grass in town: 14k triangles, one draw); 1: 22 m; 0: off.
   Public surface: BD.grass = { setQuality(q), info() }; starts itself once the game has loaded. No per-frame allocation. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {}), T = THREE;
  const C = 6, PER = 26, BLADES = 7;
  // three r128 uploads cameraPosition only to Phong, Standard and Shader materials: the Lambert patches read this instead (world.js keeps it current)
  const CAM = B.camPos || (B.camPos = { value: new T.Vector3() });

  function tuftGeo() {
    const pos = [], nor = [], col = []; let s = 11; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let b = 0; b < BLADES; b++) {
      const a = r() * 6.283, d = r() * 0.22, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.22 + r() * 0.3, w = 0.035 + r() * 0.025, ya = r() * 6.283, lean = 0.08 + r() * 0.14;
      const cx = Math.cos(ya) * w, cz = Math.sin(ya) * w, lx = Math.cos(a) * lean, lz = Math.sin(a) * lean, sh = 0.75 + r() * 0.5;
      pos.push(x - cx, 0, z - cz, x + cx, 0, z + cz, x + lx, h, z + lz);
      for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
      col.push(0.55 * sh, 0.55 * sh, 0.55 * sh, 0.55 * sh, 0.55 * sh, 0.55 * sh, 1.12 * sh, 1.12 * sh, 1.0 * sh);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    return g;
  }

  function init(game) {
    const W = game.world, scene = game.scene, cam = game.camera, K = W.kit;
    const MAXR = 36, side = Math.ceil(2 * MAXR / C) + 1, SLOTS = side * side, N = SLOTS * PER;
    const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    const uR = { value: MAXR };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = W.wind || { value: 0 }; sh.uniforms.uGust = W.gust || { value: 1 }; sh.uniforms.uR = uR; sh.uniforms.uCamP = CAM;
      sh.vertexShader = 'uniform float uWind, uGust, uR; uniform vec3 uCamP;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vec3 gp = instanceMatrix[3].xyz; float gd = length(gp.xz - uCamP.xz), gs = 1.0 - smoothstep(uR * 0.65, uR, gd);
    float gh = transformed.y, ph = gp.x * 0.31 + gp.z * 0.47;
    float sw = (sin(uWind * 2.1 + ph) * 0.6 + sin(uWind * 3.7 + ph * 1.9) * 0.25 + 0.35) * gh * gh * 0.55 * uGust;
    transformed.x += sw; transformed.z += sw * 0.6; transformed.y *= gs; transformed.xz *= mix(0.2, 1.0, gs);`);
    };
    mat.customProgramCacheKey = () => 'bd-grass';
    const mesh = new T.InstancedMesh(tuftGeo(), mat, N);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'grass-tufts'; scene.add(mesh);
    const M = mesh.instanceMatrix.array, CO = mesh.instanceColor.array;
    for (let i = 0; i < N; i++) M[i * 16] = 0;      // every slot starts empty (a zero matrix draws nothing)
    const cellX = new Int32Array(SLOTS).fill(1e9), cellZ = new Int32Array(SLOTS).fill(1e9);
    let R = MAXR, on = true, lastCX = 1e9, lastCZ = 1e9, pending = 0;
    const hash = (i, j, k) => { let x = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967295; };
    const golf = () => B.golfWorld && B.golfWorld.ready ? B.golfWorld : null;

    // downtown sidewalks (town_streetscape.js's W.sidewalkRuns: 1 m samples, walk from kerb offset e to e + w), indexed once into 1.5 m cells
    // ponytail: cell-grid test, so grass also stops up to a cell beyond the walk's outer edge; exact strip test if that ever shows
    let walk = null;
    const wkey = (x, z) => Math.floor(x / 1.5) * 65536 + Math.floor(z / 1.5);
    const onDowntownWalk = (x, z) => {
      if (!walk) { walk = new Set(); for (const r of (W.sidewalkRuns || [])) for (const q of r.pts) for (let d = q.e; d <= q.e + q.w; d += 0.5) walk.add(wkey(q.X + q.nx * d, q.Z + q.nz * d)); }
      return walk.has(wkey(x, z));
    };

    function fill(slot, ix, iz) {
      cellX[slot] = ix; cellZ[slot] = iz; const gw = golf();
      for (let k = 0; k < PER; k++) {
        const o = (slot * PER + k) * 16, x = (ix + hash(ix, iz, k * 2)) * C, z = (iz + hash(ix, iz, k * 2 + 1)) * C;
        let ok = W.maskAt(x, z) === 0 && W.surface(x, z) === 0 && !(W.residential && W.residential.covered && W.residential.covered(x, z)) && !onDowntownWalk(x, z);      // not on hero drives or lots, walks, beds
        if (ok && gw && gw.inCourse(x, -z)) ok = gw.surfaceAt(x, -z) === 'rough';
        if (!ok) { M[o] = M[o + 5] = M[o + 10] = 0; M[o + 13] = -1e4; continue; }
        const a = hash(iz, ix, k) * 6.283, s = 0.6 + hash(ix + 7, iz, k) * 0.55, c = Math.cos(a) * s, sn = Math.sin(a) * s;
        M[o] = c; M[o + 1] = 0; M[o + 2] = -sn; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
        M[o + 8] = sn; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = W.heightXZ(x, z) - 0.02; M[o + 14] = z; M[o + 15] = 1;
        const gc = K.groundColor(x, z, 99), v = 0.82 + hash(ix, iz + 3, k) * 0.3, q = (slot * PER + k) * 3;
        CO[q] = gc.r * v * 0.95; CO[q + 1] = gc.g * v * 1.05; CO[q + 2] = gc.b * v * 0.85;
      }
    }
    function clear(slot) { cellX[slot] = cellZ[slot] = 1e9; for (let k = 0; k < PER; k++) { const o = (slot * PER + k) * 16; M[o] = M[o + 5] = M[o + 10] = 0; } }

    W.animated.push(() => {
      if (!on) return;
      const cx = Math.floor(cam.position.x / C), cz = Math.floor(cam.position.z / C), rc = Math.ceil(R / C);
      if (cx !== lastCX || cz !== lastCZ) {      // the camera crossed a cell: drop the cells that left the field
        lastCX = cx; lastCZ = cz; pending = 1;
        for (let sl = 0; sl < SLOTS; sl++) if (cellX[sl] !== 1e9 && (Math.abs(cellX[sl] - cx) > rc || Math.abs(cellZ[sl] - cz) > rc)) clear(sl);
      }
      if (!pending) return;
      // fill up to 24 missing cells this frame (about 0.5 ms), nearest first (rings outward)
      let budget = 24, changed = false; pending = 0;
      for (let ring = 0; ring <= rc && budget > 0; ring++) for (let dz = -ring; dz <= ring && budget > 0; dz++) for (let dx = -ring; dx <= ring && budget > 0; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const ix = cx + dx, iz = cz + dz; let have = false, free = -1;
        for (let sl = 0; sl < SLOTS; sl++) { if (cellX[sl] === ix && cellZ[sl] === iz) { have = true; break; } if (free < 0 && cellX[sl] === 1e9) free = sl; }
        if (have || free < 0) continue;
        fill(free, ix, iz); budget--; changed = true;
      }
      if (budget === 0) pending = 1;
      if (changed) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
    });

    function setQuality(q) {
      on = q > 0; mesh.visible = on; R = q > 1 ? MAXR : 22; uR.value = R;
      for (let sl = 0; sl < SLOTS; sl++) clear(sl); lastCX = lastCZ = 1e9; mesh.instanceMatrix.needsUpdate = true;
    }
    setQuality(game.settings.quality);
    const setQ0 = W.setQuality; W.setQuality = function (q) { setQ0(q); setQuality(q); };
    B.grass = { setQuality, info() { let n = 0; for (let sl = 0; sl < SLOTS; sl++) if (cellX[sl] !== 1e9) n++; return { cells: n, slots: SLOTS, maxTufts: N, radius: R, on }; } };
  }

  (function wait() {
    const g = B.game, ld = document.getElementById('load');
    if (g && g.world && g.world.kit && g.world.maskAt && ld && ld.hidden) { try { init(g); } catch (e) { console.error('grass failed', e); } return; }
    setTimeout(wait, 150);
  })();
})();
