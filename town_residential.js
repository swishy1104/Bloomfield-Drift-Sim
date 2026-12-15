/* Bloomfield Drift — residential streets (town_residential.js). Registers the town module 'residential' on BD.townBuilders (heroes.js
   runs it after streets.js, landmarks.js and the heroes, before the game builds collision).
   The old grid round the square gets what makes a lived-in street read at driving height:
     - sidewalks: 1.3 m concrete walks behind a 1.8 m tree lawn on the built-up streets of the old town (4+ buildings within 60 m),
       on both sides of most streets, one side or none on a few (fixed per street name); they run across driveways and stop at cross
       streets, buildings, the creek and lidar tree trunks
     - a front walk from every house door landmarks.js drew (W.lightSpots.doors) out to the sidewalk or the street, from the edge of the
       stoop or porch
     - foundation plantings: a mulch bed and clipped shrubs along the street wall of most houses, either side of the door or porch
     - fall on the stoops: pumpkins by the door of two houses in five, a pot of mums at some
   Downtown (town_streetscape.js's box) is left to that module; hero footprints (BD.heroSkip) get nothing.
   Everything is merged into vertex-coloured Lambert meshes: walks in 1 km chunks (polygon offset, receive shadows, frustum-culled), plants
   in 256 m chunks shown only within 180 / 300 / 380 m of the camera (Low / Medium / High; checked twice a second from W.animated), casting
   shadows on Medium and High. Low draws a shrub in two and no pots of mums. Nothing here is solid: walks are flat,
   plants are knee-high and stand against walls the car already hits.
   Public: W.residential = { walkM, frontWalks, shrubs, pumpkins, mums, tris, chunks, covered(X, Z) (on a sidewalk, front walk or mulch bed:
   grass.js keeps its tufts off them) }. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  (B.townBuilders = B.townBuilders || []).push({ id: 'residential', build });

  function build({ scene, W, game }) {
    const T = THREE, U = B.util, hAt = W.heightXZ, lin = U.lin, rnd = U.mulberry(3343), roads = W.roads, kit = B.townKit(W), mask = W.maskAt;
    const Q = game && game.settings ? game.settings.quality : 2;
    const out = { walkM: 0, frontWalks: 0, shrubs: 0, pumpkins: 0, mums: 0, tris: 0, chunks: 0 };
    const downtown = (X, Z) => Math.abs(X) < 262 && Math.abs(Z) < 215;      // town_streetscape.js's box
    const heroFp = B.heroSkip || new Set();
    const RANK = { primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2 };

    // ---------- chunked buffers ----------
    // walks in 1 km chunks (flat, seen from the air too); plants in 256 m chunks drawn only within PLANT_D of the camera
    const CH = 1025, chunks = new Map(), PC = 256, pchunks = new Map(), PLANT_D = [180, 300, 380][Q] || 300;
    const chunk = (X, Z) => { const k = Math.floor((X + W.HALF) / CH) * 64 + Math.floor((Z + W.HALF) / CH); let c = chunks.get(k); if (!c) chunks.set(k, c = { walk: U.Buf() }); return c; };
    const cp = (X, Z) => { const i = Math.floor((X + W.HALF) / PC), j = Math.floor((Z + W.HALF) / PC), k = i * 256 + j; let c = pchunks.get(k); if (!c) pchunks.set(k, c = { b: U.Buf(), x: -W.HALF + (i + 0.5) * PC, z: -W.HALF + (j + 0.5) * PC }); return c.b; };
    function quad(b, p0, p1, p2, p3, c, up) {   // up: wind it so it faces +y whatever order the points came in
      const v = b.pos.length / 3, ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], cx = p3[0] - p0[0], cy = p3[1] - p0[1], cz = p3[2] - p0[2];
      let nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx; const flip = up && ny < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; } const il = 1 / (Math.hypot(nx, ny, nz) || 1);
      for (const p of flip ? [p3, p2, p1, p0] : [p0, p1, p2, p3]) { b.pos.push(p[0], p[1], p[2]); b.nor.push(nx * il, ny * il, nz * il); b.col.push(c.r, c.g, c.b); }
      b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    // a rounded mound: rings of n vertices from the base up to a closed top, radius r, height ry, base at y; smooth normals.
    // k seeds a lumpy outline (shrubs); ribs (pumpkins): every other column pulled in and shaded darker
    const PROF = [[0.78, 0], [1, 0.3], [0.96, 0.62], [0.68, 0.88], [0.22, 1]];
    function blob(b, c, x, y, z, r, ry, k, ribs, sides) {
      const n = sides || (ribs ? 8 : 7), v0 = b.pos.length / 3, rr = U.mulberry(k * 977 + 13), rot = rr() * 6.28;
      for (let i = 0; i < PROF.length; i++) for (let j = 0; j < n; j++) {
        const a = rot + j / n * 6.2832, lump = ribs ? (j & 1 ? 0.9 : 1) : 0.86 + rr() * 0.28, pr = PROF[i][0] * r * lump, py = PROF[i][1];
        const ca = Math.cos(a), sa = Math.sin(a), sh = (ribs ? (j & 1 ? 0.82 : 1) : 0.9 + rr() * 0.2) * (0.62 + 0.38 * py), ny = 0.35 + py * 0.9, nl = 1 / Math.hypot(1, ny);
        b.pos.push(x + ca * pr, y + py * ry, z + sa * pr); b.nor.push(ca * nl, ny * nl, sa * nl); b.col.push(c.r * sh, c.g * sh, c.b * sh);
      }
      for (let i = 0; i < PROF.length - 1; i++) for (let j = 0; j < n; j++) { const a = v0 + i * n + j, e = v0 + i * n + (j + 1) % n; b.idx.push(a, a + n, e, e, a + n, e + n); }
      const top = b.pos.length / 3, L = v0 + (PROF.length - 1) * n; b.pos.push(x, y + ry * 1.02, z); b.nor.push(0, 1, 0); b.col.push(c.r, c.g, c.b);
      for (let j = 0; j < n; j++) b.idx.push(L + j, top, L + (j + 1) % n);
    }
    const gy = (x, z, lift) => Math.max(hAt(x, z) + lift, kit.roadY(x, z) + 0.01);

    // ---------- 1. sidewalks on the built-up streets ----------
    const WALK = lin(0xb7b2a6), JOINT = lin(0x8a867c);
    const BC = 40, bcount = new Map(); for (const b of W.buildings) { const k = Math.floor(b.cz / BC) * 4096 + Math.floor(b.cx / BC); bcount.set(k, (bcount.get(k) || 0) + 1); }
    const density = (X, Z) => { let n = 0; const i0 = Math.floor(X / BC), j0 = Math.floor(Z / BC); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) n += bcount.get(j * 4096 + i) || 0; return n; };
    const treeAt = (() => { const g = new Map(), O = W.obstacles; for (let k = 0; k < O.length; k += 3) if (O[k + 2] === 0.45 || O[k + 2] === 0.3 || O[k + 2] === 0.08) { const key = Math.floor(O[k + 1] / 4) * 8192 + Math.floor(O[k] / 4); let a = g.get(key); if (!a) g.set(key, a = []); a.push(O[k], O[k + 1]); }   // tree trunks, poles, sign posts
      return (X, Z, r) => { const i0 = Math.floor(X / 4), j0 = Math.floor(Z / 4); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const a = g.get(j * 8192 + i); if (a) for (let q = 0; q < a.length; q += 2) if (Math.hypot(a[q] - X, a[q + 1] - Z) < r) return true; } return false; }; })();
    const nameHash = (s) => [...(s || '')].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7);
    const walkLines = [];   // [x0, z0, x1, z1] centre lines, for the front walks to meet
    // ponytail: which streets have walks is a rule (built-up, hashed per street name), not survey data; swap in a per-street table from photos or OSM sidewalk tags when there is one
    const LAWN = 1.8, WW = 1.3;
    for (const s of roads) {
      if (!(RANK[s.cls] >= 2) || s.gravel || s.hw * 2 < 5) continue;
      const h = nameHash(s.name || String(s.X[0])) % 8, sides = !s.name ? [] : h < 5 ? [1, -1] : h === 5 ? [1] : h === 6 ? [-1] : [];
      for (const side of sides) {
        let prev = null, n = 0;
        for (let k = 0; k < s.X.length - 1; k++) {
          const ax = s.X[k], az = s.Z[k], ex = s.X[k + 1] - ax, ez = s.Z[k + 1] - az, L = Math.hypot(ex, ez); if (L < 0.01) continue;
          const tx = ex / L, tz = ez / L, nx = tz * side, nz = -tx * side;
          for (let d = 0; d < L; d += 1.5) {
            const X = ax + tx * d, Z = az + tz * d, o0 = s.hw + LAWN, o1 = o0 + WW, mx = X + nx * (o0 + WW / 2), mz = Z + nz * (o0 + WW / 2);
            let ok = !downtown(mx, mz) && Math.abs(mx) < W.HALF - 30 && Math.abs(mz) < W.HALF - 30 && density(mx, mz) >= 4;
            if (ok) { const r = kit.near(mx, mz, 14); ok = r && r.s === s && Math.abs(r.d - (o0 + WW / 2)) < 0.8; }
            if (ok) for (const o of [o0 - 0.2, o0 + WW / 2, o1 + 0.3]) { const m = mask(X + nx * o, Z + nz * o); if (m === 1 || m === 3 || m === 4 || m === 2) { ok = false; break; } }
            if (ok && treeAt(mx, mz, 1.1)) ok = false;
            if (!ok) { prev = null; continue; }
            const cur = { a: [X + nx * o0, Z + nz * o0], b: [X + nx * o1, Z + nz * o1] };
            if (prev && Math.hypot(cur.a[0] - prev.a[0], cur.a[1] - prev.a[1]) < 2.2) {
              const c = chunk(X, Z), P = (p) => [p[0], gy(p[0], p[1], 0.04), p[1]], tint = (n & 1 ? 0.97 : 1);
              quad(c.walk, P(prev.a), P(cur.a), P(cur.b), P(prev.b), WALK.clone().multiplyScalar(tint), true);
              const j0 = P(cur.a), j1 = P(cur.b); j0[1] += 0.004; j1[1] += 0.004;
              if (Q > 0) quad(c.walk, j0, [j0[0] + tx * 0.05, j0[1], j0[2] + tz * 0.05], [j1[0] + tx * 0.05, j1[1], j1[2] + tz * 0.05], j1, JOINT, true);   // Low: no joints
              out.walkM += 1.5; n++;
              walkLines.push((prev.a[0] + prev.b[0]) / 2, (prev.a[1] + prev.b[1]) / 2, (cur.a[0] + cur.b[0]) / 2, (cur.a[1] + cur.b[1]) / 2);
            }
            prev = cur;
          }
        }
      }
    }
    const WLC = 8, wl = new Map(), index = (k0) => { for (let k = k0; k < walkLines.length; k += 4) { const key = Math.floor(walkLines[k + 1] / WLC) * 8192 + Math.floor(walkLines[k] / WLC); let a = wl.get(key); if (!a) wl.set(key, a = []); a.push(k); } }; index(0);
    const onWalk = (X, Z) => { const i0 = Math.floor(X / WLC), j0 = Math.floor(Z / WLC); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const a = wl.get(j * 8192 + i); if (a) for (const k of a) { const ax = walkLines[k], az = walkLines[k + 1], ex = walkLines[k + 2] - ax, ez = walkLines[k + 3] - az, t = Math.max(0, Math.min(1, ((X - ax) * ex + (Z - az) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(X - ax - ex * t, Z - az - ez * t) < WW / 2) return true; } } return false; };

    // ---------- 2-4. front walks, foundation plantings, pumpkins ----------
    const covers = [];   // front-walk and bed centre lines (per quad), added to walkLines after the doors so walks do not end on each other
    const MULCH = lin(0x3a2a1d), SHRUB = [0x2f4a26, 0x3a5a2a, 0x29402a, 0x4a5e2c, 0x5a3a2a].map(lin), PUMP = [0xd8641a, 0xe07a22, 0xc85a18, 0xe9e2c8].map(lin), STEM = lin(0x4a5a2a), POT = lin(0x6b3a26), MUMS = [0xd9701c, 0xe8a91e, 0x8e1f2c, 0xf0c24a].map(lin);
    for (const d of (W.lightSpots && W.lightSpots.doors) || []) {
      if (d.kind !== 'house' || heroFp.has(d.fp) || downtown(d.x, d.z)) continue;
      const c = chunk(d.x, d.z), ux = d.ux, uz = d.uz, nx = d.nx, nz = d.nz, porch = d.porch, out0 = porch ? porch[2] + 0.02 : 1.02;
      // front walk: from the stoop or porch edge straight out until the sidewalk or the road (at most 30 m); none if a building or another road is in the way
      {
        let end = -1;
        for (let o = out0 + 0.5; o < 30; o += 0.5) {
          const x = d.x + nx * o, z = d.z + nz * o, m = mask(x, z);
          if (m === 4 || m === 3) break;
          if (onWalk(x, z)) { end = o + WW / 2 - 0.1; break; }
          const r = kit.near(x, z, 6); if (r && r.d < r.s.hw + 0.3) { end = o; break; }
        }
        if (end > out0 + 1) {
          const hw = 0.5, n = Math.ceil((end - out0) / 1.5);
          for (let k = 0; k < n; k++) {
            const o0 = out0 + (end - out0) * k / n, o1 = out0 + (end - out0) * (k + 1) / n, P = (o, s) => { const x = d.x + nx * o + ux * s, z = d.z + nz * o + uz * s; return [x, gy(x, z, 0.045), z]; };
            quad(c.walk, P(o0, -hw), P(o0, hw), P(o1, hw), P(o1, -hw), WALK.clone().multiplyScalar(k & 1 ? 0.96 : 1), true);
            covers.push(d.x + nx * o0, d.z + nz * o0, d.x + nx * o1, d.z + nz * o1);
          }
          out.frontWalks++;
        }
      }
      // plantings: a mulch bed along the wall, shrubs on it, clear of the door (and of the porch)
      if (rnd() < 0.72) {
        const keep0 = porch ? porch[0] - 0.3 : -d.w - 0.5, keep1 = porch ? porch[1] + 0.3 : d.w + 0.5, depth = 0.95, col = SHRUB[(rnd() * SHRUB.length) | 0], big = 0.35 + rnd() * 0.18;
        for (const [s0, s1] of [[d.a0 + 0.4, keep0], [keep1, d.a1 - 0.4]]) {
          if (s1 - s0 < 1.2) continue;
          const P = (s, o) => { const x = d.x + ux * s + nx * o, z = d.z + uz * s + nz * o; return [x, gy(x, z, 0.03), z]; };
          if (mask(...[d.x + ux * (s0 + s1) / 2 + nx * 0.6, d.z + uz * (s0 + s1) / 2 + nz * 0.6]) === 5) continue;   // a drive or patio against the wall
          const n = Math.max(1, Math.ceil((s1 - s0) / 3));
          for (let k = 0; k < n; k++) { const sa = s0 + (s1 - s0) * k / n, sb = s0 + (s1 - s0) * (k + 1) / n; quad(c.walk, P(sa, 0.05), P(sb, 0.05), P(sb, depth), P(sa, depth), MULCH, true); covers.push(d.x + ux * sa + nx * 0.5, d.z + uz * sa + nz * 0.5, d.x + ux * sb + nx * 0.5, d.z + uz * sb + nz * 0.5); }
          const step = Q > 0 ? 1.05 : 2.1;
          for (let s = s0 + 0.5; s <= s1 - 0.45; s += step) {
            const p = P(s, 0.5), r = big * (0.85 + rnd() * 0.3); blob(cp(p[0], p[2]), col, p[0], p[1] - 0.05, p[2], r, r * 1.45, (s * 10 + d.x) | 0); out.shrubs++;
          }
        }
      }
      // fall: pumpkins on the step beside the door, sometimes a pot of mums
      if (rnd() < 0.4) {
        const side = rnd() < 0.5 ? -1 : 1, n = 1 + (rnd() * 3 | 0), o = porch ? Math.min(1.2, porch[2] - 0.5) : 0.55, y0 = d.y - 0.04;
        for (let k = 0; k < n; k++) {
          const s = side * (d.w + 0.35 + k * 0.42), x = d.x + ux * s + nx * (o + (k & 1) * 0.25), z = d.z + uz * s + nz * (o + (k & 1) * 0.25), r = 0.16 + rnd() * 0.12, c0 = PUMP[(rnd() * PUMP.length) | 0];
          blob(cp(x, z), c0, x, y0, z, r, r * 1.15, k * 3, true); blob(cp(x, z), STEM, x, y0 + r * 1.1, z, 0.035, 0.09, 0, false, 4); out.pumpkins++;
        }
        if (Q > 0 && rnd() < 0.5) { const s = -side * (d.w + 0.45), x = d.x + ux * s + nx * o, z = d.z + uz * s + nz * o; blob(cp(x, z), POT, x, y0, z, 0.2, 0.32, 1, true, 6); blob(cp(x, z), MUMS[(rnd() * MUMS.length) | 0], x, y0 + 0.28, z, 0.28, 0.26, 2); out.mums++; }
      }
    }

    { const k0 = walkLines.length; for (const v of covers) walkLines.push(v); index(k0); }      // onWalk now answers for front walks and beds too (half-widths 0.5 / 0.45 < WW / 2)

    // ---------- meshes ----------
    const walkMat = new T.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), plantMat = new T.MeshLambertMaterial({ vertexColors: true });
    for (const c of chunks.values()) if (c.walk.idx.length) { const m = new T.Mesh(U.bufGeo(c.walk), walkMat); m.receiveShadow = true; m.name = 'residential-walks'; scene.add(m); out.tris += c.walk.idx.length / 3; out.chunks++; }
    const plants = [];
    for (const c of pchunks.values()) if (c.b.idx.length) { const m = new T.Mesh(U.bufGeo(c.b), plantMat); m.castShadow = Q > 0; m.receiveShadow = true; m.name = 'residential-plants'; m.visible = false; scene.add(m); plants.push({ m, x: c.x, z: c.z }); out.tris += c.b.idx.length / 3; out.chunks++; }
    // distance cull, twice a second: a chunk shows when the camera is within PLANT_D of its nearest edge
    let tCheck = 0, far = PLANT_D;
    if (plants.length) W.animated.push((t, dt, cam) => { if (t < tCheck) return; tCheck = t + 0.5; const cx = cam.position.x, cz = cam.position.z; for (const p of plants) p.m.visible = Math.hypot(Math.max(0, Math.abs(p.x - cx) - PC / 2), Math.max(0, Math.abs(p.z - cz) - PC / 2)) < far; });
    const q0 = W.setQuality; W.setQuality = (q) => { if (q0) q0(q); far = [180, 300, 380][q] || 300; };
    out.walkM = Math.round(out.walkM);
    out.covered = onWalk;
    W.residential = out;
  }
})();
