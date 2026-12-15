/* Bloomfield Drift — pedestrians (people.js). Registers the town module 'people' on BD.townBuilders (heroes.js runs it after
   town_streetscape.js, which leaves W.sidewalkRuns, and after landmarks.js's W.lightSpots.shops).
   What it adds: townspeople on the downtown sidewalks round the courthouse square and along the main streets, a few window-shopping
   at the lit shop fronts, and a few round the Phil Harris clubhouse door.
     - FIGURES: procedural low-poly people in the golfer's plain style (golf_golfer.js): hips, a tapered torso with short sleeves, a
       neck and head, hair or a cap, arms, legs with shoes. Varied by height (1.55-1.92 m), build (slim .. broad), skin, hair and
       outfit (shirt / jacket and trouser colours from a small palette of muted fall clothes). No lettering anywhere.
     - DRAWING: 6 InstancedMeshes (hips, torso, head, hair, arms x2 per person, legs x2 per person; Lambert, per-instance colour),
       so the whole crowd is 6 draw calls (+6 for shadows on High). Each part is posed by writing its instance matrix directly
       (heading x swing about the hip or shoulder, scaled by the person's height and build): a walk cycle (legs and arms swing,
       the body bobs and sways), a run (longer swing, forward lean), a hop (jump aside), and idle breathing for those who stand.
     - BEHAVIOUR: walkers follow the sidewalk runs (a line 55-80 % of the way from the kerb to the shop fronts), and at the end of a
       run turn the corner onto the nearest run that starts or ends within 14 m (round the block), else turn back. Standers face a
       shop window or chat by the clubhouse door, shifting their weight.
     - THE CAR: anyone the player's car will pass within 3.5 m in the next 1.6 s at over 5 m/s, or that is within 5 m of it while
       it moves (on the kerb), hops and runs aside, away from its path, then walks back to the walk once it is clear. Nobody is ever
       hit: if the car still overlaps someone, that person shrinks away in 0.3 s and comes back elsewhere.
     - COUNT: game.settings.quality Low 10, Medium 40, High 80 (re-read every 2 s), placed within 150 m of the car (or of the
       player on foot) and re-placed once further than 165 m; a third as many at night, two thirds at dusk; none when the town is
       out of reach (the crowd is hidden), none during races (game.race running) or in photo mode, none with game.settings.peds false
       (Options: Pedestrians On / Off).
   No per-frame allocations: the pool, paths and candidate spots are typed arrays built once.
   Public: W.people = { count (active), max, paths, spots, ms (last update, milliseconds), dodges, vanished (counts since load), list() (active [x, y, z, kind, fleeing]: tests) }. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  (B.townBuilders = B.townBuilders || []).push({ id: 'people', build });

  function build({ scene, W, game }) {
    const T = THREE, U = B.util, lin = U.lin, rnd = U.mulberry(5150), hAt = (x, z) => W.heightXZ(x, z);
    if (!game || !game.on) return;
    const MAX = 80, R_IN = 150, R_OUT = 165;

    // ---------- 1. paths: one walking line per sidewalk run, linked at the corners ----------
    const runs = W.sidewalkRuns || [];
    const paths = [];   // { x, z, y: Float32Array, c (cumulative length), n, len, next: [[path, atStart] at end 0, at end 1] }
    for (const run of runs) {
      const P = run.pts; if (P.length < 10) continue;
      const lane = 0.55 + rnd() * 0.25, n = Math.ceil(P.length / 2), x = new Float32Array(n), z = new Float32Array(n), y = new Float32Array(n), c = new Float32Array(n);
      for (let i = 0, k = 0; k < n; i += 2, k++) {
        const p = P[Math.min(i, P.length - 1)], o = p.e + 0.55 + Math.max(0.3, (p.w - 0.55) * lane);
        x[k] = p.X + p.nx * o; z[k] = p.Z + p.nz * o; y[k] = Math.max(p.y, hAt(x[k], z[k]) + 0.04);
        c[k] = k ? c[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1]) : 0;
      }
      if (c[n - 1] < 12) continue;
      let ok = true; for (let k = 1; k < n; k++) if (c[k] - c[k - 1] > 4) { ok = false; break; }   // a run that jumps (a gap in the samples) is not walkable
      if (ok) paths.push({ x, z, y, c, n, len: c[n - 1], next: [[], []] });
    }
    for (const a of paths) for (let e = 0; e < 2; e++) {
      const ax = e ? a.x[a.n - 1] : a.x[0], az = e ? a.z[a.n - 1] : a.z[0];
      for (const b of paths) { if (b === a) continue;
        for (let f = 0; f < 2; f++) { const bx = f ? b.x[b.n - 1] : b.x[0], bz = f ? b.z[b.n - 1] : b.z[0]; if (Math.hypot(bx - ax, bz - az) < 14) a.next[e].push(paths.indexOf(b) * 2 + f); }
      }
    }

    // ---------- 2. spots where someone can appear: along the paths every 8 m, shop fronts, the clubhouse ----------
    const SP = [];   // kind 0 walk (path, s), 1 stand (x, z, facing)
    paths.forEach((p, i) => { for (let s = 3; s < p.len - 3; s += 8) SP.push([0, i, s, 0, 0]); });
    const shops = (W.lightSpots && W.lightSpots.shops) || [];
    for (const sh of shops) {
      const mx = (sh.x0 + sh.x1) / 2, mz = (sh.z0 + sh.z1) / 2; if (Math.abs(mx) > 262 || Math.abs(mz) > 215) continue;
      const L = Math.hypot(sh.x1 - sh.x0, sh.z1 - sh.z0); if (L < 2) continue;
      SP.push([1, mx + sh.nx * 0.9, mz + sh.nz * 0.9, Math.atan2(sh.nz, -sh.nx), 0]);   // faces the glass (heading h: forward is (cos h, -sin h), see pose())
    }
    const G = window.BLOOMFIELD_GOLF && window.BLOOMFIELD_GOLF.clubhouse;
    if (G && G.door && G.doorDir) {   // map coords (y north): world X = x, Z = -y
      const dx = G.doorDir[0], dz = -G.doorDir[1], X0 = G.door[0] + dx * 5, Z0 = -G.door[1] + dz * 5;
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + 0.4, r = 1.2 + (k % 2) * 1.6, x = X0 + Math.cos(a) * r + dx * (k > 3 ? 4 : 0), zz = Z0 + Math.sin(a) * r + dz * (k > 3 ? 4 : 0); SP.push([1, x, zz, Math.atan2(-(Z0 - zz), X0 - x), 0]); }   // in small groups facing each other
    }
    const NS = SP.length, spK = new Uint8Array(NS), spA = new Float32Array(NS), spB = new Float32Array(NS), spH = new Float32Array(NS), spX = new Float32Array(NS), spZ = new Float32Array(NS), spUsed = new Uint8Array(NS);
    SP.forEach((s, i) => { spK[i] = s[0]; spA[i] = s[1]; spB[i] = s[2]; spH[i] = s[3];
      if (s[0] === 0) { const p = paths[s[1]]; let k = 0; while (k < p.n - 2 && p.c[k + 1] < s[2]) k++; spX[i] = p.x[k]; spZ[i] = p.z[k]; } else { spX[i] = s[1]; spZ[i] = s[2]; } });
    const out = W.people = { count: 0, max: MAX, paths: paths.length, spots: NS, ms: 0, dodges: 0, vanished: 0 };
    if (!NS) return;

    // ---------- 3. the figure parts (unit person 1.75 m, +X forward, +Y up, +Z right, origin between the feet) ----------
    function geo(build) { const b = U.Buf(); build(b); return U.bufGeo(b); }
    function boxInto(b, x0, y0, z0, x1, y1, z1, tx, tz, sh) {   // a box from (x0,y0,z0) to (x1,y1,z1), top face shrunk by tx (x) / tz (z), shade sh
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0 + tx, y1, z0 + tz], [x1 - tx, y1, z0 + tz], [x1 - tx, y1, z1 - tz], [x0 + tx, y1, z1 - tz]];
      const F = [[0, 1, 2, 3, 0, -1, 0], [4, 7, 6, 5, 0, 1, 0], [0, 4, 5, 1, 0, 0, -1], [1, 5, 6, 2, 1, 0, 0], [2, 6, 7, 3, 0, 0, 1], [3, 7, 4, 0, -1, 0, 0]];
      for (const f of F) { const i0 = b.pos.length / 3; for (let k = 0; k < 4; k++) { const p = v[f[k]]; b.pos.push(p[0], p[1], p[2]); b.nor.push(f[4], f[5], f[6]); b.col.push(sh, sh, sh); } b.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); }
    }
    function ballInto(b, cx, cy, cz, rx, ry, rz, seg, rings, sh, yMin) {   // a low-poly ellipsoid (yMin: cut below, as a cap)
      const i0 = b.pos.length / 3;
      for (let j = 0; j <= rings; j++) { const v = j / rings, th = yMin !== undefined ? Math.acos(yMin) * v : Math.PI * v;
        for (let i = 0; i <= seg; i++) { const ph = i / seg * Math.PI * 2, nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
          b.pos.push(cx + nx * rx, cy + ny * ry, cz + nz * rz); b.nor.push(nx, ny, nz); b.col.push(sh, sh, sh); } }
      for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = i0 + j * (seg + 1) + i, c = a + seg + 1; b.idx.push(a, a + 1, c, a + 1, c + 1, c); }
    }
    // hips (trouser colour): pivot at the hip line, y 0.92 .. 1.04
    const gHips = geo((b) => boxInto(b, -0.11, -0.08, -0.17, 0.11, 0.06, 0.17, 0, 0.01, 1));
    // torso (shirt): waist to shoulders, short sleeves; pivot at the waist (y 1.0)
    const gTorso = geo((b) => { boxInto(b, -0.12, 0, -0.17, 0.12, 0.46, 0.17, 0.01, -0.035, 1); boxInto(b, -0.07, 0.3, -0.25, 0.07, 0.45, -0.17, 0, 0, 0.92); boxInto(b, -0.07, 0.3, 0.17, 0.07, 0.45, 0.25, 0, 0, 0.92); boxInto(b, -0.09, 0.44, -0.12, 0.09, 0.47, 0.12, 0, 0, 0.85); });
    // head and neck (skin): pivot at the neck base (y 1.46)
    const gHead = geo((b) => { boxInto(b, -0.05, -0.02, -0.05, 0.05, 0.07, 0.05, 0, 0, 0.9); ballInto(b, 0.01, 0.18, 0, 0.112, 0.13, 0.098, 8, 6, 1); boxInto(b, 0.1, 0.15, -0.016, 0.135, 0.185, 0.016, 0, 0, 0.95); });
    // hair / cap: a cap over the crown
    const gHair = geo((b) => { ballInto(b, -0.005, 0.195, 0, 0.122, 0.13, 0.106, 8, 4, 1, -0.15); });
    // arm (skin below the sleeve): pivot at the shoulder, hangs along -Y 0.62 m, hand at the end
    const gArm = geo((b) => { boxInto(b, -0.04, -0.56, -0.035, 0.04, -0.06, 0.035, 0, 0, 1); boxInto(b, -0.045, -0.65, -0.03, 0.045, -0.555, 0.03, 0, 0, 0.92); });
    // leg (trousers, dark shoe): pivot at the hip, hangs 0.92 m, shoe pointing +X
    const gLeg = geo((b) => { boxInto(b, -0.07, -0.86, -0.065, 0.07, 0, 0.065, 0, 0, 1); boxInto(b, -0.07, -0.92, -0.055, 0.17, -0.85, 0.055, 0, 0, 0.32); });
    const mat = new T.MeshLambertMaterial({ vertexColors: true });
    const parts = [];
    const mk = (g, per) => { const m = new T.InstancedMesh(g, mat, MAX * per); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.name = 'people'; m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX * per * 3), 3); scene.add(m); parts.push(m); return m; };
    // ponytail: frustumCulled off (instances spread over 300 m; the bounding sphere is the unit person's), cull by hand if the crowd ever grows past a few hundred
    const mHips = mk(gHips, 1), mTorso = mk(gTorso, 1), mHead = mk(gHead, 1), mHair = mk(gHair, 1), mArm = mk(gArm, 2), mLeg = mk(gLeg, 2);

    // ---------- 4. looks ----------
    const SKIN = [0xf1c7a5, 0xe0ac86, 0xc68a5f, 0x9a6440, 0x6e4529, 0xf5d3b8].map(lin);
    const HAIR = [0x2a1c12, 0x4a3020, 0x6b4a2a, 0xb08850, 0xd8c8a8, 0x1a1a1a, 0x8a8a88].map(lin);
    const TOP = [0x7a2e2a, 0x2f4a6b, 0x3d5a3a, 0xc9a24a, 0x5b4a6b, 0xd8d4c8, 0x8c5a2c, 0x3a3a40, 0xa04a3a, 0x4f6f8a, 0x6b6a3a, 0xe0d0b0].map(lin);
    const PANTS = [0x2b3240, 0x3e4b63, 0x4a3c2c, 0x2a2a2c, 0x6a6458, 0x5a4a3a, 0x8a8470].map(lin);
    const CAP = [0x8e1f2c, 0x1f3a6b, 0x2e4a2e, 0xd8d0c0].map(lin);

    // ---------- 5. the pool ----------
    const N = MAX;
    const on = new Uint8Array(N), kind = new Uint8Array(N), spot = new Int32Array(N), pth = new Int32Array(N), seg = new Int32Array(N);
    const s = new Float32Array(N), dir = new Float32Array(N), spd = new Float32Array(N), ph = new Float32Array(N), hd = new Float32Array(N);
    const px = new Float32Array(N), pz = new Float32Array(N), py = new Float32Array(N), ox = new Float32Array(N), oz = new Float32Array(N);
    const scl = new Float32Array(N), wid = new Float32Array(N), fade = new Float32Array(N), fl = new Float32Array(N), fvx = new Float32Array(N), fvz = new Float32Array(N), hop = new Float32Array(N), idleT = new Float32Array(N), yT = new Float32Array(N);
    const cSkin = new Float32Array(N * 3), cHair = new Float32Array(N * 3), cTop = new Float32Array(N * 3), cPants = new Float32Array(N * 3);
    const gone = new Uint8Array(N), turnT = new Float32Array(N);   // 1: shrinking away (the car overlapped), then re-placed
    const put3 = (a, i, c) => { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; };

    function look(i) {
      const h = 1.55 + rnd() * 0.37; scl[i] = h / 1.75; wid[i] = 0.85 + rnd() * 0.35;
      put3(cSkin, i, SKIN[(rnd() * SKIN.length) | 0]); put3(cTop, i, TOP[(rnd() * TOP.length) | 0]); put3(cPants, i, PANTS[(rnd() * PANTS.length) | 0]);
      put3(cHair, i, rnd() < 0.2 ? CAP[(rnd() * CAP.length) | 0] : HAIR[(rnd() * HAIR.length) | 0]);
    }
    function pathPos(i) {   // px, pz, py and the walking heading from path pth / s
      const p = paths[pth[i]]; let k = seg[i];
      while (k < p.n - 2 && p.c[k + 1] < s[i]) k++; while (k > 0 && p.c[k] > s[i]) k--; seg[i] = k;
      const L = p.c[k + 1] - p.c[k] || 1, t = Math.min(1, Math.max(0, (s[i] - p.c[k]) / L)), dx = p.x[k + 1] - p.x[k], dz = p.z[k + 1] - p.z[k];
      px[i] = p.x[k] + dx * t; pz[i] = p.z[k] + dz * t; py[i] = p.y[k] + (p.y[k + 1] - p.y[k]) * t;
      return dir[i] > 0 ? Math.atan2(-dz, dx) : Math.atan2(dz, -dx);
    }
    function place(i, cx, cz, far) {   // a free spot within R_IN of (cx, cz), preferring one out past 50 m (no popping in close)
      let best = -1;
      for (let t = 0; t < 24; t++) {
        const j = (rnd() * NS) | 0; if (spUsed[j] && spK[j] === 1) continue;
        const d = Math.hypot(spX[j] - cx, spZ[j] - cz); if (d > R_IN || d < 18) continue;
        best = j; if (!far || d > 50) break;
      }
      if (best < 0) return false;
      on[i] = 1; gone[i] = 0; fade[i] = 0; fl[i] = 0; hop[i] = 0; ox[i] = 0; oz[i] = 0; spot[i] = best; kind[i] = spK[best]; ph[i] = rnd() * 6.28; idleT[i] = rnd() * 9; yT[i] = 0;
      look(i);
      if (kind[i] === 0) { pth[i] = spA[best]; s[i] = spB[best] + rnd() * 6; seg[i] = 0; dir[i] = rnd() < 0.5 ? 1 : -1; spd[i] = 1.15 + rnd() * 0.4; hd[i] = pathPos(i); }
      else { spUsed[best] = 1; px[i] = spX[best]; pz[i] = spZ[best]; py[i] = hAt(px[i], pz[i]); hd[i] = spH[best] + (rnd() - 0.5) * 0.5; spd[i] = 0; }
      return true;
    }
    out.list = () => { const r = []; for (let i = 0; i < N; i++) if (on[i]) r.push([px[i] + ox[i], py[i], pz[i] + oz[i], kind[i], fl[i] > 0 ? 1 : 0]); return r; };   // for tests and tools: active people (allocates, never called per frame)
    function free(i) { if (on[i] && kind[i] === 1) spUsed[spot[i]] = 0; on[i] = 0; }

    // ---------- 6. posing: writes one part's instance matrix (heading h, swing a about the local Z axis, scale) ----------
    function pose(m, idx, ch, sh, x, y, z, a, sx, sy, sz) {
      const ca = Math.cos(a), sa = Math.sin(a), e = m.instanceMatrix.array, o = idx * 16;
      // R = Ry(h) * Rz(a): columns (ch*ca, sa, -sh*ca), (-ch*sa, ca, sh*sa), (sh, 0, ch)
      e[o] = ch * ca * sx; e[o + 1] = sa * sx; e[o + 2] = -sh * ca * sx; e[o + 3] = 0;
      e[o + 4] = -ch * sa * sy; e[o + 5] = ca * sy; e[o + 6] = sh * sa * sy; e[o + 7] = 0;
      e[o + 8] = sh * sz; e[o + 9] = 0; e[o + 10] = ch * sz; e[o + 11] = 0;
      e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
    }
    const col = (m, idx, a, i) => { const c = m.instanceColor.array; c[idx * 3] = a[i * 3]; c[idx * 3 + 1] = a[i * 3 + 1]; c[idx * 3 + 2] = a[i * 3 + 2]; };

    // ---------- 7. per frame ----------
    let target = 0, setT = 0, level = 0, visible = true, shadowQ = -1;
    const g0 = W.windowGlow; W.windowGlow = (v) => { if (g0) g0(v); level = v; };
    if (W.time) level = { golden: 0.1, midday: 0, dusk: 1.25, night: 1.5 }[W.time] || 0;
    const COUNT = [10, 40, 80];
    function hideAll() { for (let i = 0; i < N; i++) free(i); for (const m of parts) m.count = 0; out.count = 0; }

    game.on('frame', (fdt) => {
      const t0 = performance.now(), car = game.car; if (!car) return;
      const dt = Math.min(0.1, fdt || 0), S = game.settings || {};
      const racing = !!(game.race && game.race.state !== 'done'), photo = !!game.photoMode;
      const show = S.peds !== false && !racing && !photo;
      if (show !== visible) { visible = show; for (const m of parts) m.visible = show; if (!show) hideAll(); }
      if (!show) return;
      if ((setT -= dt) <= 0) {
        setT = 2; const q = S.quality | 0;
        target = Math.round(COUNT[Math.max(0, Math.min(2, q))] * (level >= 1.4 ? 0.34 : level >= 1 ? 0.67 : 1));
        if (shadowQ !== q) { shadowQ = q; for (const m of parts) m.castShadow = q >= 2; }
      }
      const foot = B.player && B.player.onFoot, cx = foot ? B.player.pos[0] : car.x, cz = foot ? -B.player.pos[1] : -car.y;
      // the car: position, heading, velocity (world), footprint
      const fx = Math.cos(car.psi), fz = -Math.sin(car.psi), vang = car.psi + (car.beta || 0), sp = foot ? 0 : Math.abs(car.speed || 0);
      const vx = Math.cos(vang) * sp * Math.sign(car.speed || 1), vz = -Math.sin(vang) * sp * Math.sign(car.speed || 1);
      const hl = (car.spec && car.spec.L ? car.spec.L / 2 : 2.3) + 0.35, hw = (car.spec && car.spec.W ? car.spec.W / 2 : 0.9) + 0.35, kx = car.x, kz = -car.y;
      let active = 0, placed = 0;
      for (let i = 0; i < N; i++) {
        if (!on[i]) continue;
        if (Math.hypot(px[i] - cx, pz[i] - cz) > R_OUT || active >= target) { free(i); continue; }
        active++;
      }
      for (let i = 0; i < N && active < target && placed < 3; i++) if (!on[i]) { if (place(i, cx, cz, out.count > 0)) { active++; placed++; } else break; }

      let n = 0;
      for (let i = 0; i < N; i++) {
        if (!on[i]) continue;
        // --- the car ---
        const X = px[i] + ox[i], Z = pz[i] + oz[i], dx = X - kx, dz = Z - kz, d = Math.hypot(dx, dz);
        if (!gone[i] && d < 40 && !foot) {
          const along = dx * fx + dz * fz, across = -dx * fz + dz * fx;
          if (Math.abs(along) < hl && Math.abs(across) < hw) { gone[i] = 1; out.vanished++; }    // overlapped all the same: shrink away, never hit
          else if (fl[i] <= 0) {
            const v2 = vx * vx + vz * vz; let threat = d < 5 && sp > 1.5;
            if (!threat && sp > 5) { const tt = (dx * vx + dz * vz) / v2; if (tt > 0 && tt < 1.6) { const lx = dx - vx * tt, lz = dz - vz * tt; threat = lx * lx + lz * lz < 12.25; } }
            if (threat) {   // run aside: across the car's path, to the side the person already is on
              let ax = -vz, az = vx; const al = Math.hypot(ax, az); if (al < 0.01) { ax = dx; az = dz; } const nl = Math.hypot(ax, az) || 1; ax /= nl; az /= nl;
              if (ax * dx + az * dz < 0) { ax = -ax; az = -az; }
              fvx[i] = ax * 5.5; fvz[i] = az * 5.5; fl[i] = 1.1; hop[i] = 0.45; hd[i] = Math.atan2(-az, ax); out.dodges++;
            } else if (kind[i] === 0 && d < hl + 2 && (turnT[i] -= dt) <= 0 && Math.cos(hd[i]) * dx - Math.sin(hd[i]) * dz < 0) { dir[i] = -dir[i]; turnT[i] = 3; }   // a parked car across the walk: turn back
          }
        }
        // ponytail: the fade is a shrink (InstancedMesh has no per-instance alpha in r128), patch the Lambert shader with an instanced opacity for a real fade
        // ponytail: people are not solid (the car passes through as they vanish), add them to W.dynamic if they should ever block the car
        if (gone[i]) { fade[i] -= dt / 0.3; if (fade[i] <= 0) { free(i); continue; } }
        else if (fade[i] < 1) fade[i] = Math.min(1, fade[i] + dt / 0.6);
        // --- moving ---
        let moveV = 0, run = 0;
        if (fl[i] > 0) { fl[i] -= dt; ox[i] += fvx[i] * dt; oz[i] += fvz[i] * dt; moveV = 5.5; run = 1; }
        else {
          const off = Math.hypot(ox[i], oz[i]);
          if (off > 0.05) {   // walk back to the line
            const k = Math.min(off, 1.3 * dt) / off; ox[i] -= ox[i] * k; oz[i] -= oz[i] * k; moveV = 1.3;
            const want = Math.atan2(oz[i], -ox[i]); hd[i] += Math.atan2(Math.sin(want - hd[i]), Math.cos(want - hd[i])) * Math.min(1, dt * 6);
          } else if (kind[i] === 0) {
            s[i] += dir[i] * spd[i] * dt; moveV = spd[i];
            const p = paths[pth[i]];
            if (s[i] < 0 || s[i] > p.len) {   // the end of the run: round the corner onto a run that meets it, or turn back
              const e = s[i] > p.len ? 1 : 0, nx = p.next[e];
              if (nx.length && rnd() < 0.85) { const c = nx[(rnd() * nx.length) | 0], q = c >> 1, f = c & 1; pth[i] = q; seg[i] = 0; s[i] = f ? paths[q].len - 0.1 : 0.1; dir[i] = f ? -1 : 1; }
              else { dir[i] = -dir[i]; s[i] = Math.max(0, Math.min(p.len, s[i])); }
            }
            const want = pathPos(i); hd[i] += Math.atan2(Math.sin(want - hd[i]), Math.cos(want - hd[i])) * Math.min(1, dt * 5);
          } else { idleT[i] -= dt; if (idleT[i] < 0) idleT[i] = 6 + rnd() * 10; }
          if (kind[i] === 1 && off <= 0.05) { const want = spH[spot[i]]; hd[i] += Math.atan2(Math.sin(want - hd[i]), Math.cos(want - hd[i])) * Math.min(1, dt * 2); }
        }
        if ((yT[i] -= dt) <= 0 && (ox[i] !== 0 || oz[i] !== 0)) { yT[i] = 0.25; py[i] = Math.max(py[i] - 0.3, hAt(px[i] + ox[i], pz[i] + oz[i]) + (kind[i] === 0 ? 0.04 : 0)); }
        // --- the walk cycle ---
        const sc = scl[i] * fade[i]; if (sc <= 0.001) continue;
        ph[i] += dt * (moveV > 0 ? moveV / (0.75 * scl[i]) * Math.PI * (run ? 0.72 : 1) : 1.2);
        const P = ph[i], sw = moveV > 0 ? (run ? 0.75 : 0.42) : 0, legA = Math.sin(P) * sw, armA = -Math.sin(P) * sw * (run ? 1.1 : 0.85);
        let lift = moveV > 0 ? Math.abs(Math.cos(P)) * (run ? 0.06 : 0.03) * sc : Math.sin(P) * 0.004;
        if (hop[i] > 0) { hop[i] -= dt; const hh = Math.max(0, hop[i]) / 0.45; lift += Math.sin(hh * Math.PI) * 0.35 * sc; }
        const lean = run ? -0.22 : moveV > 0 ? -0.04 : 0, h = hd[i], ch = Math.cos(h), sh = Math.sin(h), bx = wid[i];
        _ch = ch; _sh = sh; _X = px[i] + ox[i]; _Z = pz[i] + oz[i]; _Y = py[i] + lift;
        const sway = moveV > 0 && !run ? Math.sin(P) * 0.02 * sc : 0;
        // hips and legs (hip pivot 0.92)
        lp(0, 0.92 * sc, sway); pose(mHips, n, ch, sh, _x, _y, _z, 0, sc * bx, sc, sc * bx); col(mHips, n, cPants, i);
        for (let k = 0; k < 2; k++) { const side = k ? 1 : -1; lp(0, 0.92 * sc, (0.095 * side * bx) * sc + sway); pose(mLeg, n * 2 + k, ch, sh, _x, _y, _z, side < 0 ? legA : -legA, sc, sc, sc * bx); col(mLeg, n * 2 + k, cPants, i); }
        // torso (waist 0.98), leaning about the waist; shoulders and neck follow the lean
        const cl = Math.cos(lean), sl = Math.sin(lean);
        lp(0, 0.98 * sc, sway); pose(mTorso, n, ch, sh, _x, _y, _z, lean, sc * bx, sc, sc * bx); col(mTorso, n, cTop, i);
        const shY = 0.4 * sc, shX = -sl * shY;   // the shoulder line after the lean
        for (let k = 0; k < 2; k++) { const side = k ? 1 : -1; lp(shX, 0.98 * sc + cl * shY, (0.21 * side * bx) * sc + sway); pose(mArm, n * 2 + k, ch, sh, _x, _y, _z, (side < 0 ? armA : -armA) + lean * 0.5, sc, sc, sc); col(mArm, n * 2 + k, cSkin, i); }
        const nY = 0.47 * sc; lp(-sl * nY, 0.98 * sc + cl * nY, sway); const lk = kind[i] === 1 && moveV === 0 ? Math.sin(idleT[i] * 0.4) * 0.25 : 0;
        pose(mHead, n, Math.cos(h + lk), Math.sin(h + lk), _x, _y, _z, lean * 0.5, sc, sc, sc); col(mHead, n, cSkin, i);
        pose(mHair, n, Math.cos(h + lk), Math.sin(h + lk), _x, _y, _z, lean * 0.5, sc, sc, sc); col(mHair, n, cHair, i);
        n++;
      }
      for (const m of parts) { m.count = m === mArm || m === mLeg ? n * 2 : n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
      out.count = n; out.ms = performance.now() - t0;
    });
    let _x = 0, _y = 0, _z = 0, _ch = 1, _sh = 0, _X = 0, _Y = 0, _Z = 0;
    function lp(lx, ly, lz) { _x = _X + _ch * lx + _sh * lz; _y = _Y + ly; _z = _Z - _sh * lx + _ch * lz; }   // person frame to world
  }
})();
