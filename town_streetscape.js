/* Bloomfield Drift — downtown streetscape (town_streetscape.js). Registers the town module 'streetscape' on BD.townBuilders (heroes.js
   runs it after streets.js, landmarks.js and the heroes, before the game builds collision).
   Finds the storefront sidewalks downtown (the blocks round the square and along Main Street: pavement from the kerb back to a building
   wall, in world.js's surface mask) and furnishes them the way a small Indiana county seat does:
     - a concrete kerb along the road edge wherever a sidewalk meets it (a 12 cm lip that ramps back to the walk), with a ramp gap at
       every crossing
     - street trees in square iron grates near the kerb (the town's own crown model and fall colours), about every 14 m
     - between them: benches (cast-iron ends, wood slats) and litter bins, planters with fall mums, bike racks and the odd pair of
       newspaper boxes (plain colours, no lettering)
   No parking meters: the square has free kerb parking. Furniture keeps clear of the doors (W.lightSpots), the lamps, hydrants and
   signs streets.js placed (W.obstacles), crossings and driveways (a sidewalk run must continue 4 m either side).
   Draw calls: 1 merged mesh (Lambert, vertex colours, casts shadows) + 1 instanced mesh for the trees (world.js's crown material).
   Solids: trees and planters on W.obstacles (r 0.4, 0.55), bins (0.3, break away like posts), benches and racks on W.walls.
   Medium and High: everything. Low: no newspaper boxes and bike racks, trees without the shadow pass.
   Public: W.streetscape = { kerbM, trees, benches, bins, planters, racks, boxes, tris }. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  (B.townBuilders = B.townBuilders || []).push({ id: 'streetscape', build });

  function build({ scene, W, game }) {
    const T = THREE, U = B.util, hAt = W.heightXZ, lin = U.lin, rnd = U.mulberry(9071), roads = W.roads;
    const Q = game && game.settings ? game.settings.quality : 2;
    const out = { kerbM: 0, walkM2: 0, trees: 0, benches: 0, bins: 0, planters: 0, racks: 0, boxes: 0, tris: 0 };
    const downtown = (X, Z) => Math.abs(X) < 262 && Math.abs(Z) < 215;      // as streets.js: the blocks round the square and Main Street
    const RANK = { primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2 };
    const b = U.Buf();

    // ---------- geometry helpers (world coords) ----------
    function quad(p0, p1, p2, p3, c) {
      const v = b.pos.length / 3, ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], cx = p3[0] - p0[0], cy = p3[1] - p0[1], cz = p3[2] - p0[2];
      let nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx; const il = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= il; ny *= il; nz *= il;
      for (const p of [p0, p1, p2, p3]) { b.pos.push(p[0], p[1], p[2]); b.nor.push(nx, ny, nz); b.col.push(c.r, c.g, c.b); }
      b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    // box: centre of its base at (x, y, z), w along (ux, uz), d across, h tall
    function box(c, x, y, z, w, h, d, ux, uz) {
      const P = (a, e, yy) => [x + ux * a * w / 2 - uz * e * d / 2, yy, z + uz * a * w / 2 + ux * e * d / 2], Qd = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const lo = Qd.map((q) => P(q[0], q[1], y)), hi = Qd.map((q) => P(q[0], q[1], y + h));
      for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; quad(lo[j], lo[k], hi[k], hi[j], c); }
      quad(hi[0], hi[1], hi[2], hi[3], c);
    }
    // surface of revolution about (x, z): prof = [[r, y], ...] bottom to top, n sides
    function lathe(c, x, y, z, prof, n) {
      for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < n; k++) {
        const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
        quad([x + Math.cos(a0) * r0, y + y0, z + Math.sin(a0) * r0], [x + Math.cos(a0) * r1, y + y1, z + Math.sin(a0) * r1], [x + Math.cos(a1) * r1, y + y1, z + Math.sin(a1) * r1], [x + Math.cos(a1) * r0, y + y0, z + Math.sin(a1) * r0], c);
      }
      const [rt, yt] = prof[prof.length - 1]; if (rt > 0.01) for (let k = 0; k < n; k += 2) { const a = (q) => [x + Math.cos(q / n * Math.PI * 2) * rt, y + yt, z + Math.sin(q / n * Math.PI * 2) * rt]; quad(a(k), [x, y + yt, z], a(k + 2), a(k + 1), c); }
    }
    const ico = new T.IcosahedronGeometry(1, 0).toNonIndexed().attributes.position;
    function blob(c, x, y, z, r, ry) {   // low-poly ball (flower clump)
      for (let k = 0; k < ico.count; k += 3) { const v0 = b.pos.length / 3; for (let q = 0; q < 3; q++) { const px = ico.getX(k + q), py = ico.getY(k + q), pz = ico.getZ(k + q); b.pos.push(x + px * r, y + py * ry, z + pz * r); b.nor.push(px, py, pz); b.col.push(c.r, c.g, c.b); } b.idx.push(v0, v0 + 1, v0 + 2); }
    }

    // ---------- lookups ----------
    const O = W.obstacles, ocell = new Map(), okey = (X, Z) => Math.floor(Z / 6) * 4096 + Math.floor(X / 6);
    const oput = (X, Z, r) => { const k = okey(X, Z); let a = ocell.get(k); if (!a) ocell.set(k, a = []); a.push(X, Z, r); };
    for (let k = 0; k < O.length; k += 3) if (downtown(O[k], O[k + 1])) oput(O[k], O[k + 1], O[k + 2]);
    const clear = (X, Z, r) => { const i0 = Math.floor(X / 6), j0 = Math.floor(Z / 6); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const a = ocell.get(j * 4096 + i); if (a) for (let q = 0; q < a.length; q += 3) if (Math.hypot(a[q] - X, a[q + 1] - Z) < r + a[q + 2]) return false; } return true; };
    const solid = (X, Z, r) => { W.obstacles.push(X, Z, r); oput(X, Z, r); };
    const doors = ((W.lightSpots && W.lightSpots.doors) || []).filter((d) => downtown(d.x, d.z));
    const byDoor = (X, Z, r) => doors.some((d) => Math.hypot(d.x + d.nx - X, d.z + d.nz - Z) < r);
    const mask = W.maskAt;
    // road surface height under a point near road s, sample k (roads sit a little above the terrain)
    const kit = B.townKit(W);

    // ---------- 1. find the sidewalks: for each downtown street, both sides, every metre ----------
    // A sample runs from the road edge out to the first building face (exact, from the footprints) when one stands within 8 m: a storefront
    // walk. Elsewhere downtown the walk is 2.4 m wide over grass or pavement. It stops at a cross street (another road nearer), at the
    // courthouse lawn (its own walks) and in front of the hero buildings, which draw their own sidewalks.
    const KERB = lin(0xb9b4a8), KERBTOP = lin(0xcfcac0), runs = [];
    const BC = 24, bcell = new Map(), heroFp = B.heroSkip || new Set();
    for (const bd of W.buildings) {
      const xs = bd.pts.map((p) => p[0]), zs = bd.pts.map((p) => p[1]); if (!downtown(bd.cx, bd.cz) && !downtown(Math.min(...xs), Math.min(...zs)) && !downtown(Math.max(...xs), Math.max(...zs))) continue;
      for (let j = Math.floor(Math.min(...zs) / BC); j <= Math.floor(Math.max(...zs) / BC); j++) for (let i = Math.floor(Math.min(...xs) / BC); i <= Math.floor(Math.max(...xs) / BC); i++) { const k = j * 4096 + i; let a = bcell.get(k); if (!a) bcell.set(k, a = []); a.push(bd); }
    }
    // distance along the ray (x, z) + t (dx, dz), t in [0, L], to the first footprint wall: { t, b } or null
    function hit(x, z, dx, dz, L) {
      let best = null; const seen = new Set();
      for (let t = 0; t <= L + BC; t += BC / 2) { const a = bcell.get(Math.floor((z + dz * Math.min(t, L)) / BC) * 4096 + Math.floor((x + dx * Math.min(t, L)) / BC)); if (a) for (const bd of a) seen.add(bd); }
      for (const bd of seen) { const P = bd.pts; for (let k = 0; k < P.length; k++) {
        const p = P[k], q = P[(k + 1) % P.length], ex = q[0] - p[0], ez = q[1] - p[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((p[0] - x) * ez - (p[1] - z) * ex) / den, u = ((p[0] - x) * dz - (p[1] - z) * dx) / den;
        if (t >= 0 && t <= L && u >= 0 && u <= 1 && (!best || t < best.t)) best = { t, b: bd };
      } }
      return best;
    }
    const lawn = (X, Z) => X > -41 && X < 41.5 && Z > -36 && Z < 47.5;    // the courthouse block (map.js's commercial area round it)
    for (const s of roads) {
      if (!(RANK[s.cls] >= 2) || s.gravel) continue;
      const n = s.X.length; let any = false; for (let k = 0; k < n; k++) if (downtown(s.X[k], s.Z[k])) { any = true; break; } if (!any) continue;
      for (const side of [1, -1]) {
        let run = null;
        const flush = () => { if (run && run.pts.length >= 6) runs.push(run); run = null; };
        for (let k = 0; k < n - 1; k++) {
          const ax = s.X[k], az = s.Z[k], ex = s.X[k + 1] - ax, ez = s.Z[k + 1] - az, L = Math.hypot(ex, ez); if (L < 0.01) continue;
          const tx = ex / L, tz = ez / L, nx = tz * side, nz = -tx * side;
          for (let d = 0; d < L; d += 1) {
            const X = ax + tx * d, Z = az + tz * d, e = s.hw; if (!downtown(X, Z)) { flush(); continue; }
            const ox = X + nx * (e + 1.2), oz = Z + nz * (e + 1.2);
            const r = kit.near(ox, oz, 20), own = r && (r.s === s || (r.s.name && r.s.name === s.name)) && Math.abs(r.d - (e + 1.2)) < 1.2;
            if (!own || lawn(ox, oz) || mask(ox, oz) === 1 || mask(ox, oz) === 3) { flush(); continue; }
            const h = hit(X + nx * e, Z + nz * e, nx, nz, 8);
            if (h && heroFp.has(h.b.fp)) { flush(); continue; }
            if (h && h.t < 1.2) { flush(); continue; }                     // a wall at the kerb: no walk
            let w = h ? h.t - 0.02 : 2.4;
            for (let o = 1; o < w; o += 0.5) { const m = mask(X + nx * (e + o), Z + nz * (e + o)); if (m === 1 || m === 3) { w = o - 0.3; break; } }   // never onto another road or the creek
            if (w < 1.2) { flush(); continue; }
            if (!run) run = { s, side, pts: [] };
            run.pts.push({ X, Z, tx, tz, nx, nz, e, w, back: !!h, y: (s.H ? s.H[k] + (s.H[k + 1] - s.H[k]) * d / L : hAt(X, Z)) + (s.lift || 0.06) });
          }
        }
        flush();
      }
    }
    // a gap of up to 6 m between two storefront stretches (an alley mouth, a narrow lot) keeps the storefront width
    for (const run of runs) { const P = run.pts; let last = -1; for (let i = 0; i < P.length; i++) if (P[i].back) { if (last >= 0 && i - last > 1 && i - last <= 6) for (let j = last + 1; j < i; j++) P[j].w = Math.min(P[j].w + 9, Math.min(P[last].w, P[i].w)); last = i; } }

    // ---------- 2. kerbs and walks ----------
    // ponytail: kerbs and walks are drawn only (the tyres read the terrain, a car on the walk sits 4-12 cm in it); raise W.heightXZ under them if physics ever wants kerbs
    const wb = U.Buf(), WALK = lin(0xbdb8ad), JOINT = lin(0x8d897f);
    function wquad(p0, p1, p2, p3, c) {   // upward-facing quad into the walk buffer, wound so it faces up
      const v = wb.pos.length / 3, ax = p1[0] - p0[0], az = p1[2] - p0[2], cx = p3[0] - p0[0], cz = p3[2] - p0[2], up = az * cx - ax * cz > 0;
      for (const p of up ? [p0, p1, p2, p3] : [p3, p2, p1, p0]) { wb.pos.push(p[0], p[1], p[2]); wb.nor.push(0, 1, 0); wb.col.push(c.r, c.g, c.b); }
      wb.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    for (const run of runs) {
      const P = run.pts;
      for (let i = 0; i < P.length - 1; i++) {
        let a = P[i], c = P[i + 1]; if (Math.hypot(c.X - a.X, c.Z - a.Z) > 1.6) continue;
        if (run.side < 0) { const t = a; a = c; c = t; }   // keep the faces wound outward on both sides of the street
        const pt = (p, o, dy) => [p.X + p.nx * o, p.y + dy, p.Z + p.nz * o];
        const ry = (p) => p.y;
        // face (road side), top, back slope down to the walk
        quad(pt(a, a.e, -0.05), pt(c, c.e, -0.05), pt(c, c.e, 0.12), pt(a, a.e, 0.12), KERB);
        quad(pt(a, a.e, 0.12), pt(c, c.e, 0.12), pt(c, c.e + 0.22, 0.12), pt(a, a.e + 0.22, 0.12), KERBTOP);
        const back = (p) => { const x = p.X + p.nx * (p.e + 0.55), z = p.Z + p.nz * (p.e + 0.55); return [x, Math.max(hAt(x, z) + 0.04, ry(p) - 0.02), z]; };
        quad(pt(a, a.e + 0.22, 0.12), pt(c, c.e + 0.22, 0.12), back(c), back(a), KERBTOP);
        out.kerbM++;
        // the walk: concrete from the back of the kerb to the shop fronts, 4 cm over the ground, in 2 m panels with dark joints
        const wa = a.w, wc = c.w, off = [0.55, (0.55 + Math.min(wa, wc)) / 2 + 0.2, 1];
        const wp = (p, o, w) => { const oo = o === 1 ? p.e + w : p.e + Math.min(o, w); const x = p.X + p.nx * oo, z = p.Z + p.nz * oo; return [x, Math.max(hAt(x, z) + 0.04, ry(p) - 0.02 - (oo - p.e - 0.55) * 0.01), z]; };
        const tint = ((i >> 1) & 1 ? 0.96 : 1) * (0.97 + 0.03 * Math.sin(i * 1.7 + run.s.hw));
        for (let q = 0; q < 2; q++) { const c0 = WALK.clone().multiplyScalar(tint); wquad(wp(a, off[q], wa), wp(c, off[q], wc), wp(c, off[q + 1], wc), wp(a, off[q + 1], wa), c0); }
        if (Q > 0 && i % 2 === 0) { const j0 = wp(a, 0.55, wa), j1 = wp(a, 1, wa); const jx = (c.X - a.X) * 0.03, jz = (c.Z - a.Z) * 0.03; wquad([j0[0], j0[1] + 0.004, j0[2]], [j0[0] + jx, j0[1] + 0.004, j0[2] + jz], [j1[0] + jx, j1[1] + 0.004, j1[2] + jz], [j1[0], j1[1] + 0.004, j1[2]], JOINT); }
        out.walkM2 += (wa + wc) / 2 - 0.55;
      }
    }

    // ---------- 3. furniture ----------
    const IRON = lin(0x1f2a24), IRON2 = lin(0x26332c), WOOD = lin(0x7a5236), GRATE = lin(0x2a2826), CONC = lin(0xa8a397), SOIL = lin(0x3b2a1e);
    const MUMS = [0xd9701c, 0xe8a91e, 0x8e1f2c, 0xc94a1c, 0xf0c24a].map(lin), LEAF = lin(0x3f5a2a), GALV = lin(0x9aa0a4), BOXC = [0x2f5d9a, 0xb8322a, 0xe3b52a, 0x3f7a4a, 0xe8e4da].map(lin);
    const trees = [];
    const tree = (X, Z, nx, nz) => {
      const y = hAt(X, Z) + 0.02;
      quad([X - 0.65, y, Z - 0.65], [X - 0.65, y, Z + 0.65], [X + 0.65, y, Z + 0.65], [X + 0.65, y, Z - 0.65], GRATE);   // the grate (square to the world: the town grid is)
      for (let k = -2; k <= 2; k++) { quad([X - 0.6, y + 0.01, Z + k * 0.22 - 0.03], [X - 0.6, y + 0.01, Z + k * 0.22 + 0.03], [X + 0.6, y + 0.01, Z + k * 0.22 + 0.03], [X + 0.6, y + 0.01, Z + k * 0.22 - 0.03], lin(0x141312)); }
      trees.push({ X, Z, y: y - 0.15, sx: 3.8 + rnd() * 1.4, sy: 6.8 + rnd() * 1.8, rot: rnd() * 6.28 });
      solid(X, Z, 0.4); out.trees++;
    };
    const bench = (X, Z, ux, uz, nx, nz) => {   // seat along (ux, uz), facing (nx, nz)
      const y = hAt(X, Z);
      for (const s of [-0.8, 0.8]) {   // cast ends: leg pair + arm
        const ex = X + ux * s, ez = Z + uz * s;
        box(IRON, ex + nx * 0.18, y, ez + nz * 0.18, 0.06, 0.45, 0.06, ux, uz); box(IRON, ex - nx * 0.22, y, ez - nz * 0.22, 0.06, 0.85, 0.06, ux, uz);
        box(IRON, ex, y + 0.42, ez, 0.06, 0.05, 0.5, ux, uz); box(IRON2, ex, y + 0.62, ez, 0.06, 0.05, 0.45, ux, uz);
      }
      for (let k = 0; k < 3; k++) box(WOOD, X + nx * (0.15 - k * 0.14), y + 0.45, Z + nz * (0.15 - k * 0.14), 1.75, 0.04, 0.11, ux, uz);
      for (let k = 0; k < 2; k++) box(WOOD, X - nx * (0.24 + k * 0.02), y + 0.58 + k * 0.17, Z - nz * (0.24 + k * 0.02), 1.75, 0.11, 0.04, ux, uz);
      W.walls.push(X - ux * 0.9, Z - uz * 0.9, X + ux * 0.9, Z + uz * 0.9); oput(X, Z, 0.9); out.benches++;
    };
    const bin = (X, Z) => { const y = hAt(X, Z); lathe(IRON, X, y, Z, [[0.27, 0], [0.29, 0.85], [0.31, 0.88], [0.31, 0.92], [0.18, 1.02], [0.06, 1.05], [0, 1.05]], 8); solid(X, Z, 0.3); out.bins++; };
    const planter = (X, Z) => {
      const y = hAt(X, Z); lathe(CONC, X, y, Z, [[0.42, 0], [0.5, 0.55], [0.56, 0.6], [0.56, 0.66], [0.5, 0.66], [0.47, 0.58], [0, 0.58]], 10);
      for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28 + rnd(), r = k ? 0.27 : 0, c = MUMS[(rnd() * MUMS.length) | 0]; blob(LEAF, X + Math.cos(a) * r, y + 0.62, Z + Math.sin(a) * r, 0.2, 0.12); blob(c, X + Math.cos(a) * r, y + 0.72, Z + Math.sin(a) * r, 0.17, 0.12); }
      solid(X, Z, 0.55); out.planters++;
    };
    const rack = (X, Z, ux, uz) => {   // three inverted-U hoops across the walk
      const y = hAt(X, Z);
      for (const s of [-0.5, 0, 0.5]) { const x = X + ux * s, z = Z + uz * s, px = -uz, pz = ux; for (const e of [-0.3, 0.3]) box(GALV, x + px * e, y, z + pz * e, 0.05, 0.8, 0.05, ux, uz); box(GALV, x, y + 0.78, z, 0.05, 0.05, 0.65, ux, uz); }
      W.walls.push(X - ux * 0.55, Z - uz * 0.55, X + ux * 0.55, Z + uz * 0.55); oput(X, Z, 0.6); out.racks++;
    };
    const boxes = (X, Z, ux, uz, nx, nz) => {
      const y = hAt(X, Z);
      for (const s of [-0.3, 0.3]) { const c = BOXC[(rnd() * BOXC.length) | 0], x = X + ux * s, z = Z + uz * s; box(GALV, x, y, z, 0.42, 0.55, 0.36, ux, uz); box(c, x, y + 0.55, z, 0.48, 0.6, 0.42, ux, uz); box(lin(0x20262b), x + nx * 0.215, y + 0.78, z + nz * 0.215, 0.34, 0.28, 0.01, ux, uz); }
      solid(X, Z, 0.34); out.boxes++;
    };

    for (const run of runs) {
      const P = run.pts, storefront = P.filter((p) => p.back).length > P.length * 0.4; if (!storefront || P.length < 12) continue;
      // slots every ~7 m, 4 m in from each end of the run (crossings, driveways); trees on every other slot, something else between
      let k = 0;
      for (let i = 4 + (rnd() * 3 | 0); i < P.length - 4; i += 7, k++) {
        const p = P[i]; if (p.w < 2.2) continue;
        const ux = p.tx, uz = p.tz, nx = p.nx, nz = p.nz;
        const kx = p.X + nx * (p.e + 0.95), kz = p.Z + nz * (p.e + 0.95);   // the kerb zone: 0.95 m in from the road edge
        if (byDoor(kx, kz, 2.4)) continue;
        if (k % 2 === 0) { if (p.w >= 2.8 && clear(kx, kz, 1.4)) tree(kx, kz, nx, nz); continue; }
        const roll = rnd();
        if (roll < 0.38) {   // bench at the kerb facing the shops, a bin beside it
          const bx = p.X + nx * (p.e + 1.05), bz = p.Z + nz * (p.e + 1.05); if (p.w < 2.6 || !clear(bx, bz, 1.1)) continue;
          bench(bx, bz, ux, uz, nx, nz); const sx = bx + ux * 1.4, sz = bz + uz * 1.4; if (clear(sx, sz, 0.45)) bin(sx, sz);
        } else if (roll < 0.66) { if (clear(kx, kz, 0.8)) planter(kx, kz); }
        else if (roll < 0.8) { if (Q > 0 && clear(kx, kz, 0.9)) rack(kx, kz, nx, nz); }
        else if (roll < 0.9) { if (Q > 0 && clear(kx, kz, 0.6)) boxes(kx, kz, ux, uz, -nx, -nz); }
        else if (clear(kx, kz, 0.45)) bin(kx, kz);
      }
    }

    // ---------- meshes ----------
    if (wb.idx.length) { const m = new T.Mesh(U.bufGeo(wb), new T.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = true; m.name = 'streetscape-walks'; scene.add(m); out.tris += wb.idx.length / 3; }
    if (b.idx.length) { const m = new T.Mesh(U.bufGeo(b), new T.MeshLambertMaterial({ vertexColors: true })); m.castShadow = true; m.receiveShadow = true; m.name = 'streetscape'; scene.add(m); out.tris += b.idx.length / 3; }
    const src = W.treeChunks && W.treeChunks.find((c) => c.near), fall = W.kit && W.kit.fallColor;
    if (trees.length && src && fall) {
      const g0 = src.near.geometry, g = new T.BufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.setIndex(g0.index);
      g.boundingSphere = new T.Sphere(new T.Vector3(0, hAt(0, 0) + 5, 0), 380);   // instances spread over downtown: r128 culls an InstancedMesh by its geometry's sphere
      const m = new T.InstancedMesh(g, src.near.material, trees.length), d = new T.Object3D(), r = U.mulberry(611);
      trees.forEach((t, k) => { d.position.set(t.X, t.y, t.Z); d.scale.set(t.sx, t.sy, t.sx); d.rotation.set(0, t.rot, 0); d.updateMatrix(); m.setMatrixAt(k, d.matrix); m.setColorAt(k, fall(r, false)); });
      m.customDepthMaterial = src.near.customDepthMaterial; m.castShadow = Q > 0; m.name = 'streetscape-trees'; scene.add(m); out.tris += g.index.count / 3 * trees.length;
    }
    out.tris = Math.round(out.tris); out.walkM2 = Math.round(out.walkM2); out.runs = runs.length;
    W.streetscape = out;
    W.sidewalkRuns = runs;   // people.js walks these: [{ s (road), side, pts: [{ X, Z, nx, nz, e (kerb offset), w (walk width), y }] }]
  }
})();
