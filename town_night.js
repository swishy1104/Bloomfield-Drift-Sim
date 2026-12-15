/* Bloomfield Drift — the town after dark (town_night.js). Registers the town module 'night' on BD.townBuilders (heroes.js runs it
   after streets.js, landmarks.js and the heroes, before the game builds collision).
   Adds, all generated from what the other modules placed:
     - street lights on the residential utility poles (streets.js's poles and the map's own): a curved bracket and a cobra-head at
       7.6 m on about one pole in two, never closer than 48 m to another street light (streets.js's lamps included)
     - a porch light beside the doors landmarks.js drew (W.lightSpots.doors, two houses in three; every shop, church and public door):
       a lantern on the wall, a wash of light on the wall around it and a pool on the step and path in front
     - lit shop windows downtown (W.lightSpots.shops): warm glazing and the spill of light on the sidewalk in front
   Day: the fittings only (cobra-head lenses grey). Dusk: lenses and lanterns lit, pools at half strength. Night: everything.
   Light is faked, never a THREE light: soft additive decals draped on the terrain and on the walls, and one Points draw of halos
   per kind, so the cost does not grow with the lamp count beyond fill rate. Low quality drops the porch and shop-spill pools.
   Draw calls: 1 fittings (Lambert, vertex colours), 1 lit glass and lenses (Basic), pools in 512 m chunks (Basic additive,
   frustum-culled; hidden by day), 2 halo Points (hidden by day). No per-frame work: it switches by wrapping W.windowGlow
   (world.js calls it from W.setTime: 0..0.1 day, 1.25 dusk, 1.5 night) and W.setQuality.
   Public: W.townNight = { streetLights, porchLights, shopWindows, pools, tris }; the cobra-head positions are appended to W.lampHeads
   (weather.js's wet-road reflections). Solids: each new bracket is on a pole that is already solid. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  (B.townBuilders = B.townBuilders || []).push({ id: 'night', build });

  function build({ scene, W, M, game }) {
    const T = THREE, U = B.util, hAt = W.heightXZ, lin = U.lin, rnd = U.mulberry(4417);
    const Q = game && game.settings ? game.settings.quality : 2;
    const out = { streetLights: 0, porchLights: 0, shopWindows: 0, pools: 0, tris: 0 };

    // ---------- buffers ----------
    const fit = U.Buf(), lit = U.Buf();                 // fittings (lit by the scene), glowing parts (lenses, lantern panes, shop glass)
    const POOL = 512, pools = new Map();                // additive decals by 512 m chunk and kind: key -> { b, kind }
    const halo = { street: [], porch: [] };
    function quad(b, p0, p1, p2, p3, c, uv) {           // p* = [x, y, z]; c = Color; uv = [u0, v0, u1, v1] or none
      const v = b.pos.length / 3, nx0 = p1[0] - p0[0], ny0 = p1[1] - p0[1], nz0 = p1[2] - p0[2], nx1 = p3[0] - p0[0], ny1 = p3[1] - p0[1], nz1 = p3[2] - p0[2];
      let nx = ny0 * nz1 - nz0 * ny1, ny = nz0 * nx1 - nx0 * nz1, nz = nx0 * ny1 - ny0 * nx1; const il = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= il; ny *= il; nz *= il;
      for (const p of [p0, p1, p2, p3]) { b.pos.push(p[0], p[1], p[2]); b.nor.push(nx, ny, nz); b.col.push(c.r, c.g, c.b); }
      if (uv) b.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); else b.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    // box: centre of the base at (x, y, z), w along (ux, uz), d across, h tall; no bottom unless asked
    function box(b, c, x, y, z, w, h, d, ux, uz, bottom) {
      const P = (a, e, yy) => [x + ux * a * w / 2 - uz * e * d / 2, yy, z + uz * a * w / 2 + ux * e * d / 2], Qd = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const lo = Qd.map((q) => P(q[0], q[1], y)), hi = Qd.map((q) => P(q[0], q[1], y + h));
      for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; quad(b, lo[j], lo[k], hi[k], hi[j], c); }
      quad(b, hi[3], hi[2], hi[1], hi[0], c); if (bottom) quad(b, lo[0], lo[1], lo[2], lo[3], c);
    }
    // a soft round pool of light draped on the ground: n x n grid over a square of half size R centred at (x, z), lifted 0.18 m
    function pool(kind, x, z, R, c, n) {
      const key = kind + ':' + Math.floor((x + W.HALF) / POOL) + ',' + Math.floor((z + W.HALF) / POOL); let p = pools.get(key);
      if (!p) pools.set(key, p = { b: U.Buf(), kind }); const b = p.b, v0 = b.pos.length / 3;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const px = x + (2 * i / n - 1) * R, pz = z + (2 * j / n - 1) * R; b.pos.push(px, Math.max(hAt(px, pz), roadY(px, pz)) + 0.18, pz); b.nor.push(0, 1, 0); b.col.push(c.r, c.g, c.b); b.uv.push(i / n, j / n);
        if (i && j) { const a = v0 + j * (n + 1) + i; b.idx.push(a - n - 2, a - 1, a - n - 1, a - 1, a, a - n - 1); }
      }
      out.pools++;
    }
    // an upright soft wash on a wall: centre (x, y, z), facing (nx, nz), w wide, h tall (uses the pool texture too)
    function wash(kind, x, y, z, nx, nz, w, h, c) {
      const key = kind + ':' + Math.floor((x + W.HALF) / POOL) + ',' + Math.floor((z + W.HALF) / POOL); let p = pools.get(key);
      if (!p) pools.set(key, p = { b: U.Buf(), kind }); const ux = -nz, uz = nx, X = x + nx * 0.06, Z = z + nz * 0.06;
      quad(p.b, [X + ux * w / 2, y - h / 2, Z + uz * w / 2], [X - ux * w / 2, y - h / 2, Z - uz * w / 2], [X - ux * w / 2, y + h / 2, Z - uz * w / 2], [X + ux * w / 2, y + h / 2, Z + uz * w / 2], c);   // wound to face (nx, nz)
    }
    // the road surface (roads sit a little above the terrain): the highest road ribbon under the point, or -inf
    const kit = B.townKit(W), roadY = kit.roadY;

    // ---------- 1. street lights on the utility poles ----------
    // ponytail: lights go only where a pole stands (streets.js's and the map's), so a street without poles stays dark; add free-standing posts if that shows
    const GALV = lin(0x8a8f93), HEAD = lin(0x6f7478), LENS_DAY = lin(0x9a9a92), SODIUM = lin(0xffc483);
    const lamps = [];
    {
      const O = W.obstacles, have = [];   // existing street lights: streets.js's posts (r 0.16 ornamental, 0.14 cobra-heads)
      const r0 = W.streets ? W.streets.obstacles : [0, 0];
      for (let k = r0[0]; k < r0[1]; k += 3) if (O[k + 2] === 0.16 || O[k + 2] === 0.14) have.push(O[k], O[k + 1]);
      const poles = [];
      for (let k = r0[0]; k < r0[1]; k += 3) if (O[k + 2] === 0.3) poles.push([O[k], O[k + 1]]);
      for (const p of M.poles) if (p[2] === 0) poles.push([p[0], -p[1]]);
      // junction poles first (a street light at the corner is the commonest kind), then the rest in a fixed shuffle
      const nearJ = (x, z) => { const r = W.nearestRoad(x, z, 30); if (!r) return 99; let best = 99; for (const a of [-1, 1]) { const q = W.nearestRoad(x + r.tx * a * 14, z + r.tz * a * 14, 20); if (q && q.name !== r.name) best = 14; } return best; };
      poles.forEach((p) => { p.j = nearJ(p[0], p[1]) < 20 ? 0 : 1; p.r = rnd(); });
      poles.sort((a, b) => a.j - b.j || a.r - b.r);
      const near = (x, z, d) => { for (let k = 0; k < have.length; k += 2) if (Math.abs(have[k] - x) < d && Math.hypot(have[k] - x, have[k + 1] - z) < d) return true; return false; };
      for (const [x, z] of poles) {
        if (Math.abs(x) > W.HALF - 20 || Math.abs(z) > W.HALF - 20) continue;
        const r = kit.near(x, z, 16); if (!r || /track|service|unknown/.test(r.s.cls) || r.d > r.s.hw + 6 || r.d < r.s.hw) continue;
        if (near(x, z, 48)) continue; have.push(x, z);
        // toward the road: the arm points at the nearest centreline point
        const S = r.s, cx = S.X[r.k] + (S.X[r.k + 1] - S.X[r.k]) * r.t, cz = S.Z[r.k] + (S.Z[r.k + 1] - S.Z[r.k]) * r.t;
        let dx = cx - x, dz = cz - z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const y = hAt(x, z), reach = Math.min(2.2, Math.max(1.2, L - S.hw + 1.4)), ya = y + 7.4;
        // bracket: a strap round the pole, a rising tube out to the head (3 pieces), the head (body, lens) at its end
        box(fit, GALV, x, ya - 0.15, z, 0.36, 0.3, 0.36, dx, dz);
        let px = x + dx * 0.15, pz = z + dz * 0.15, py = ya;
        for (let s = 1; s <= 3; s++) { const t = s / 3, nx = x + dx * (0.15 + reach * t), nz = z + dz * (0.15 + reach * t), ny = ya + 0.45 * Math.sin(t * Math.PI / 2); const mx = (px + nx) / 2, mz = (pz + nz) / 2, seg = Math.hypot(nx - px, nz - pz);
          box(fit, GALV, mx, Math.min(py, ny) - 0.03, mz, seg + 0.05, Math.abs(ny - py) + 0.07, 0.07, dx, dz); px = nx; pz = nz; py = ny; }
        const hx = px + dx * 0.32, hz = pz + dz * 0.32, hy = py - 0.06;
        box(fit, HEAD, hx, hy - 0.08, hz, 0.78, 0.16, 0.34, dx, dz, true);
        box(fit, HEAD, hx - dx * 0.05, hy + 0.08, hz - dz * 0.05, 0.6, 0.08, 0.26, dx, dz);
        const lv = lit.pos.length / 3; box(lit, LENS_DAY, hx + dx * 0.04, hy - 0.13, hz + dz * 0.04, 0.5, 0.05, 0.24, dx, dz, true); lamps.push([lv, lit.pos.length / 3]);
        halo.street.push(hx + dx * 0.04, hy - 0.2, hz + dz * 0.04);
        pool('street', hx + dx * 1.5, hz + dz * 1.5, 12, SODIUM, 6);
        out.streetLights++;
      }
    }

    // ---------- 2. porch lights beside the doors ----------
    const LANTERN = lin(0x1d1f21), WARM = lin(0xffd9a0), PORCH = lin(0xffcf8f);
    const porchPanes = [];
    const doors = (W.lightSpots && W.lightSpots.doors) || [];
    for (const d of doors) {
      const house = d.kind === 'house'; if (house && rnd() > 0.68) continue;
      const side = rnd() < 0.5 ? -1 : 1, t = side * (d.w + 0.22), x = d.x + d.ux * t + d.nx * 0.1, z = d.z + d.uz * t + d.nz * 0.1, y = d.y + Math.min(d.h, 2.3) - 0.35;
      if (W.maskAt(x + d.nx * 0.4, z + d.nz * 0.4) === 4) continue;
      // lantern: back plate, cap, glowing box between
      box(fit, LANTERN, x - d.nx * 0.05, y - 0.22, z - d.nz * 0.05, 0.12, 0.46, 0.04, d.ux, d.uz);
      box(fit, LANTERN, x + d.nx * 0.05, y + 0.12, z + d.nz * 0.05, 0.22, 0.06, 0.22, d.ux, d.uz);
      const pv = lit.pos.length / 3; box(lit, lin(0xb8b2a0), x + d.nx * 0.05, y - 0.16, z + d.nz * 0.05, 0.16, 0.28, 0.16, d.ux, d.uz, true); porchPanes.push([pv, lit.pos.length / 3]);
      halo.porch.push(x + d.nx * 0.08, y - 0.02, z + d.nz * 0.08);
      wash('porch', x, y - 0.1, z, d.nx, d.nz, 3.4, 3.4, PORCH);
      pool('porchPool', x + d.nx * 1.7, z + d.nz * 1.7, 2.6, PORCH, 4);
      out.porchLights++;
    }

    // ---------- 3. lit shop windows and the spill on the sidewalk ----------
    const SHOP = lin(0xffd79a), SPILL = lin(0xffc98a);
    const shopB = U.Buf();   // lit interiors: one texture of shelves and ceiling lights, repeated every 2.6 m, row picked per shop
    for (let s of (W.lightSpots && W.lightSpots.shops) || []) {
      if ((s.z1 - s.z0) * s.nx - (s.x1 - s.x0) * s.nz < 0) s = { ...s, x0: s.x1, z0: s.z1, x1: s.x0, z1: s.z0 };   // ends in the order that faces the quad outward
      const ox = s.nx * 0.005, oz = s.nz * 0.005, len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), row = (rnd() * 4 | 0) / 4, shift = rnd();
      quad(shopB, [s.x1 + ox, s.y0, s.z1 + oz], [s.x0 + ox, s.y0, s.z0 + oz], [s.x0 + ox, s.y1, s.z0 + oz], [s.x1 + ox, s.y1, s.z1 + oz], SHOP.clone().multiplyScalar(0.7 + rnd() * 0.3), [shift + len / 2.6, row + 0.004, shift, row + 0.246]);
      // the spill: a strip on the ground in front, bright at the wall fading out ~3.5 m (v runs out from the wall); split in ~3 m pieces to follow the grade
      const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), n = Math.max(1, Math.round(L / 3)), mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, rd = kit.near(mx + s.nx * 2, mz + s.nz * 2, 20);
      const D = rd ? Math.max(0.8, Math.min(3.6, rd.d + 2 - rd.s.hw - 0.15)) : 3.6;   // up to the kerb, not out over the street
      const key = 'spill:' + Math.floor((s.x0 + W.HALF) / POOL) + ',' + Math.floor((s.z0 + W.HALF) / POOL); let p = pools.get(key); if (!p) pools.set(key, p = { b: U.Buf(), kind: 'spill' });
      for (let k = 0; k < n; k++) {
        const a = k / n, e = (k + 1) / n, ax = s.x0 + (s.x1 - s.x0) * a, az = s.z0 + (s.z1 - s.z0) * a, ex = s.x0 + (s.x1 - s.x0) * e, ez = s.z0 + (s.z1 - s.z0) * e;
        const g = (px, pz) => Math.max(hAt(px, pz), roadY(px, pz)) + 0.12;
        const P0 = [ax, g(ax, az), az], P1 = [ex, g(ex, ez), ez], P2 = [ex + s.nx * D, g(ex + s.nx * D, ez + s.nz * D), ez + s.nz * D], P3 = [ax + s.nx * D, g(ax + s.nx * D, az + s.nz * D), az + s.nz * D];
        quad(p.b, P0, P1, P2, P3, SPILL, [k === 0 ? 0.04 : 0.5, 0, k === n - 1 ? 0.96 : 0.5, 1]);
      }
      out.shopWindows++;
    }

    // ---------- meshes ----------
    const soft = (inner) => U.canvasTex(64, 64, (c, w) => { const gr = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, '#fff'); gr.addColorStop(inner, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, w); });
    // spill: bright along the wall (v 0) fading out (v 1), soft at the two ends of the run (u 0 / 1)
    const spillTex = U.canvasTex(64, 64, (c, w, h) => { const img = c.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = j / (h - 1), u = i / (w - 1), a = Math.pow(1 - v, 1.8) * Math.min(1, Math.min(u, 1 - u) * 5); const o = (j * w + i) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = 255 * a; } c.putImageData(img, 0, 0); });
    const poolTex = soft(0.4);
    const addMat = (map, c) => new T.MeshBasicMaterial({ map, color: c, transparent: true, blending: T.AdditiveBlending, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
    const mats = { street: addMat(poolTex, new T.Color(0.5, 0.5, 0.5)), porch: addMat(soft(0.25), new T.Color(0.42, 0.42, 0.42)), porchPool: addMat(poolTex, new T.Color(0.4, 0.4, 0.4)), spill: addMat(spillTex, new T.Color(0.4, 0.4, 0.4)) };
    const base = {}; for (const k in mats) base[k] = mats[k].color.r;
    const groups = [];
    for (const p of pools.values()) {
      if (!p.b.idx.length) continue;
      const m = new T.Mesh(U.bufGeo(p.b), mats[p.kind]); m.geometry.computeBoundingSphere(); m.renderOrder = 2; m.name = 'town-night-' + p.kind; m.visible = false; m.userData.kind = p.kind;
      scene.add(m); groups.push(m); out.tris += p.b.idx.length / 3;
    }
    let fitMesh = null, litMesh = null;
    if (fit.idx.length) { fitMesh = new T.Mesh(U.bufGeo(fit), new T.MeshLambertMaterial({ vertexColors: true })); fitMesh.castShadow = true; fitMesh.name = 'town-night-fittings'; scene.add(fitMesh); out.tris += fit.idx.length / 3; }
    if (lit.idx.length) { litMesh = new T.Mesh(U.bufGeo(lit), new T.MeshBasicMaterial({ vertexColors: true })); litMesh.name = 'town-night-lit'; scene.add(litMesh); out.tris += lit.idx.length / 3; }
    // a lit shop interior seen through the glass, 4 rows (one per shop look) of a 2.6 m bay: warm ceiling glow, light fittings, shelf units and goods in silhouette
    const shopTex = U.canvasTex(256, 512, (g) => {
      const r = U.mulberry(77);
      for (let row = 0; row < 4; row++) {
        const y0 = row * 128, gr = g.createLinearGradient(0, y0, 0, y0 + 128); gr.addColorStop(0, '#fff6dc'); gr.addColorStop(0.45, '#f4d9a2'); gr.addColorStop(1, '#b98a52'); g.fillStyle = gr; g.fillRect(0, y0, 256, 128);
        g.fillStyle = 'rgba(255,255,250,0.9)'; for (let x = 18; x < 256; x += 80) g.fillRect(x + row * 9 % 30, y0 + 6, 46, 5);   // ceiling lights
        const kind = row % 4;
        if (kind < 3) for (let x = 6 + row * 13 % 40; x < 256; x += 70 + (r() * 30 | 0)) {   // shelf units: dark frame, shelves, goods
          const w = 40 + r() * 20, top = y0 + 40 + r() * 18; g.fillStyle = 'rgba(70,46,26,0.85)'; g.fillRect(x, top, w, y0 + 128 - top);
          for (let sy = top + 8; sy < y0 + 124; sy += 16) { g.fillStyle = 'rgba(230,205,160,0.9)'; g.fillRect(x + 3, sy, w - 6, 2); for (let gx = x + 4; gx < x + w - 6; gx += 5 + r() * 4) { g.fillStyle = ['#c84a3a', '#3a6aa8', '#e8c050', '#4f8a4a', '#f0ece0', '#8a4aa0'][r() * 6 | 0]; g.fillRect(gx, sy - 4 - r() * 6, 3 + r() * 3, 4 + r() * 6); } }
        }
        else for (let x = 10; x < 256; x += 64) { g.fillStyle = 'rgba(60,40,24,0.8)'; g.fillRect(x, y0 + 86, 40, 4); g.fillRect(x + 4, y0 + 90, 3, 38); g.fillRect(x + 33, y0 + 90, 3, 38); g.fillRect(x - 6, y0 + 72, 3, 56); g.fillRect(x + 43, y0 + 72, 3, 56); }   // a diner: tables and chairs
        g.fillStyle = 'rgba(80,52,30,0.55)'; g.fillRect(0, y0 + 118, 256, 10);   // the floor line
      }
    }, true);
    let shopMesh = null;
    if (shopB.idx.length) { shopMesh = new T.Mesh(U.bufGeo(shopB), new T.MeshBasicMaterial({ map: shopTex, vertexColors: true })); shopMesh.name = 'town-night-shops'; shopMesh.visible = false; scene.add(shopMesh); out.tris += shopB.idx.length / 3; }
    const halos = [];
    for (const [k, pts, size, c] of [['street', halo.street, 2.4, 0xffd8a0], ['porch', halo.porch, 0.9, 0xffe2b0]]) {
      if (!pts.length) continue;
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pts), 3)); g.computeBoundingSphere();
      const h = new T.Points(g, new T.PointsMaterial({ size, map: soft(0.18), color: lin(c).multiplyScalar(0.85), transparent: true, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
      h.frustumCulled = false; h.visible = false; h.name = 'town-night-halo-' + k; scene.add(h); halos.push(h);   // ponytail: one Points per kind for the whole town (never culled); chunk it if the count grows past a few thousand
    }

    // ---------- day / dusk / night switch ----------
    // lit colours: the lit mesh's vertex colours are rewritten between their day and night values (lenses, lantern panes, shop glass)
    const col = litMesh && litMesh.geometry.attributes.color, dayCol = col && Float32Array.from(col.array);
    const set = (ranges, c, k) => { for (const [a, e] of ranges) for (let v = a; v < e; v++) col.setXYZ(v, c.r * k, c.g * k, c.b * k); };
    let level = -1, quality = Q;
    function apply() {
      const on = level >= 1, full = level >= 1.4;
      if (col) {
        col.array.set(dayCol);
        if (on) { set(lamps, lin(0xfff1d6), 1); set(porchPanes, WARM, 1.1); }
        col.needsUpdate = true;
      }
      if (shopMesh) shopMesh.visible = on;   // by day the landmarks' dark glazing shows
      const k = full ? 1 : 0.5;
      for (const m of groups) { const kind = m.userData.kind; m.visible = on && (quality > 0 || (kind !== 'porchPool' && kind !== 'spill')); m.material.color.setScalar(base[kind] * k); }
      for (const h of halos) h.visible = on;
    }
    const g0 = W.windowGlow; W.windowGlow = (v) => { if (g0) g0(v); level = v; apply(); };
    const q0 = W.setQuality; W.setQuality = (q) => { if (q0) q0(q); quality = q; apply(); };
    if (W.time) { level = { golden: 0.1, midday: 0, dusk: 1.25, night: 1.5 }[W.time] || 0; apply(); }
    W.lampHeads = (W.lampHeads || []).concat(halo.street);      // weather.js reflects these heads in wet asphalt too (world.js appends its own)
    W.townNight = out;
  }
})();
