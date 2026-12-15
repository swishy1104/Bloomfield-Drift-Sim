/* Bloomfield Drift — AI drivers on the real road network (BD.ai): the shared driving brain of the police (pursuit.js) and the
   street racers (events.js).
   - ROAD GRAPH from W.roads (primary .. residential and service, no gravel or tracks): a node wherever samples of two roads come within
     6 m (bridges, 2.5 m apart in height, are not junctions; parallel neighbours are not either, as in traffic.js) clustered to 12 m,
     plus every road end; an edge per road piece between two nodes, weighted by length x class (service x 1.8, residential x 1.15).
   - PATHS: A* over the graph from the road sample nearest a point to the one nearest another point; the result is the chain of road
     samples (2.5 m) between them, rounded at the joins and given a speed profile (lateral grip and braking limits per driver, scaled
     live by wet asphalt's grip, DriftPhysics.SURF[1].mu, when it rains).
   - AGENTS: kinematic cars (the same model as the player's: BD.buildCar) that follow a path in a lane (lat metres right of the
     centreline) with acceleration, braking and grip limits, slow for or swerve round the player and each other, or drive DIRECT to a
     moving target (a police car closing in, off-road if it must); pushed out of walls by W.collide; two circles each in W.dynamic, so
     the player's car bumps them (game.js) and hit() reports the knock.
   Per driver: look (m ahead it watches for you) and swerve (m it moves over): short and small = a driver who leans on you;
   laneAuto keeps right like traffic.js (min(hw / 2, 2.1)); every lane stays 1.1 m inside the kerb (paths carry the road half-width PW).
   Public: BD.ai = { ready, net (once built), path(x0, z0, x1, z1, out, append) -> metres or 0, locate(X, Z, maxD) -> { ri, k, d } | null,
     agent(opts) -> Agent, agents (live list), roadAhead(X, Z, hx, hz, metres) -> [X, Z, tx, tz] | null }.
   Agent: { on, x, z (world), hx, hz (heading), v, s, n, mode 'path' | 'direct' | 'hold', lat, latT, spec, view, hits, lastHit,
     setPath(x1, z1) -> bool, follow(PX, PZ, n) , place(X, Z, hx, hz), direct(X, Z, vT), hold(), show(bool), remove(), step(dt) }.
   World coordinates (X east, Z south) everywhere; map y = -Z. Built lazily on the first frame with collision (W.collide).
   No per-frame allocations: paths live in fixed typed arrays (CAP samples); the A* heap and score arrays are allocated once. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  const COST = { primary: 1, secondary: 1, tertiary: 1, unclassified: 1.05, residential: 1.15, service: 1.8 };
  const CAP = 4096, GC = 20;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const ai = B.ai = { ready: false, net: null, agents: [], path, locate, agent, roadAhead };
  let W = null, game = null;

  // ------------------------------------------------------------------ graph
  function buildNet() {
    const R = [];
    for (const s of W.roads) {
      if (!COST[s.cls] || s.gravel || s.X.length < 2) continue;
      const n = s.X.length, S = new Float32Array(n);
      for (let k = 1; k < n; k++) S[k] = S[k - 1] + Math.hypot(s.X[k] - s.X[k - 1], s.Z[k] - s.Z[k - 1]);
      R.push({ X: s.X, Z: s.Z, H: s.H, n, S, c: COST[s.cls], hw: s.hw, name: s.name, cls: s.cls, ent: [] });
    }
    // sample grid (GC m cells): junction search and locate()
    const grid = new Map(), key = (X, Z) => Math.floor(X / GC) * 65536 + Math.floor(Z / GC);
    R.forEach((o, ri) => { for (let k = 0; k < o.n; k++) { const q = key(o.X[k], o.Z[k]); let a = grid.get(q); if (!a) grid.set(q, a = []); a.push(ri, k); } });
    const nx = (o, k) => { const a = Math.max(0, k - 1), c = Math.min(o.n - 1, k + 1), l = Math.hypot(o.X[c] - o.X[a], o.Z[c] - o.Z[a]) || 1; return [(o.X[c] - o.X[a]) / l, (o.Z[c] - o.Z[a]) / l]; };
    const nodes = [], ncell = new Map();
    function cluster(X, Z) {
      const ci = Math.floor(X / 12), cj = Math.floor(Z / 12);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = ncell.get((ci + i) * 65536 + cj + j); if (a) for (const id of a) { const c = nodes[id]; if ((c.x - X) ** 2 + (c.z - Z) ** 2 < 144) return c; } }
      const c = { id: nodes.length, x: X, z: Z, sx: 0, sz: 0, m: 0 }; nodes.push(c); const q = ci * 65536 + cj; (ncell.get(q) || ncell.set(q, []).get(q)).push(c.id); return c;
    }
    const hits = [];
    R.forEach((o, ri) => {
      for (let k = 0; k < o.n; k++) {
        const X = o.X[k], Z = o.Z[k], end = k === 0 || k === o.n - 1; let touch = false;
        for (let i = -1; i <= 1 && !touch; i++) for (let j = -1; j <= 1 && !touch; j++) {
          const a = grid.get(key(X + i * GC, Z + j * GC)); if (!a) continue;
          for (let q = 0; q < a.length && !touch; q += 2) {
            const p = R[a[q]], kj = a[q + 1]; if (p === o || (p.X[kj] - X) ** 2 + (p.Z[kj] - Z) ** 2 > 36 || Math.abs(p.H[kj] - o.H[k]) > 2.5) continue;
            if (!end && kj > 0 && kj < p.n - 1) { const u = nx(o, k), v = nx(p, kj); if (Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.9) continue; }
            touch = true;
          }
        }
        if (touch) hits.push(ri, k);
      }
    });
    for (let q = 0; q < hits.length; q += 2) { const o = R[hits[q]], k = hits[q + 1], c = cluster(o.X[k], o.Z[k]); c.m++; c.sx += o.X[k]; c.sz += o.Z[k]; c.x = c.sx / c.m; c.z = c.sz / c.m; }
    // each road meets a cluster at its nearest sample
    const near = new Map();
    for (let q = 0; q < hits.length; q += 2) {
      const ri = hits[q], k = hits[q + 1], o = R[ri], c = cluster(o.X[k], o.Z[k]), kk = ri * 100000 + c.id, d = (o.X[k] - c.x) ** 2 + (o.Z[k] - c.z) ** 2, b = near.get(kk);
      if (!b || d < b.d) near.set(kk, { ri, k, id: c.id, d });
    }
    near.forEach((b) => R[b.ri].ent.push([b.k, b.id]));
    R.forEach((o) => {      // road ends that meet nothing are nodes of their own (dead ends)
      for (const k of [0, o.n - 1]) if (!o.ent.some((e) => Math.abs(o.S[e[0]] - o.S[k]) < 8)) { const c = { id: nodes.length, x: o.X[k], z: o.Z[k], m: 1 }; nodes.push(c); o.ent.push([k, c.id]); }
      o.ent.sort((a, b) => a[0] - b[0]);
      o.EK = Int32Array.from(o.ent.map((e) => e[0])); o.EN = Int32Array.from(o.ent.map((e) => e[1])); delete o.ent;
    });
    // edges (both directions), CSR adjacency
    const ed = [];
    R.forEach((o, ri) => { for (let e = 0; e + 1 < o.EK.length; e++) { const a = o.EN[e], b = o.EN[e + 1]; if (a === b) continue; const L = (o.S[o.EK[e + 1]] - o.S[o.EK[e]]) * o.c; ed.push([a, b, ri, o.EK[e], o.EK[e + 1], L], [b, a, ri, o.EK[e + 1], o.EK[e], L]); } });
    const N = nodes.length, start = new Int32Array(N + 1);
    for (const e of ed) start[e[0] + 1]++;
    for (let i = 0; i < N; i++) start[i + 1] += start[i];
    const fill = start.slice(0, N), E = ed.length, eTo = new Int32Array(E), eR = new Int32Array(E), eK0 = new Int32Array(E), eK1 = new Int32Array(E), eL = new Float32Array(E);
    for (const e of ed) { const i = fill[e[0]]++; eTo[i] = e[1]; eR[i] = e[2]; eK0[i] = e[3]; eK1[i] = e[4]; eL[i] = e[5]; }
    const NX = Float32Array.from(nodes.map((c) => c.x)), NZ = Float32Array.from(nodes.map((c) => c.z));
    return { R, grid, key, N, NX, NZ, start, eTo, eR, eK0, eK1, eL, g: new Float32Array(N), f: new Float32Array(N), prevE: new Int32Array(N), seen: new Uint32Array(N), closed: new Uint32Array(N), heap: new Int32Array(E + N + 8), stamp: 0 };
  }

  /** Nearest drivable road sample to (X, Z) within maxD metres (default 150): { ri, k, d } or null. Reuses one result object. */
  const LOC = { ri: -1, k: 0, d: 0 }, LOC2 = { ri: -1, k: 0, d: 0 };
  function locate(X, Z, maxD, out) {
    const net = ai.net; if (!net) return null; out = out || LOC; maxD = maxD || 150;
    const ci = Math.floor(X / GC), cj = Math.floor(Z / GC), r = Math.ceil(maxD / GC); let bd = maxD * maxD, bri = -1, bk = 0;
    for (let ring = 0; ring <= r; ring++) {
      for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const a = net.grid.get((ci + i) * 65536 + cj + j); if (!a) continue;
        for (let q = 0; q < a.length; q += 2) { const o = net.R[a[q]], k = a[q + 1], d = (o.X[k] - X) ** 2 + (o.Z[k] - Z) ** 2; if (d < bd) { bd = d; bri = a[q]; bk = k; } }
      }
      if (bri >= 0 && Math.sqrt(bd) < (ring - 1) * GC) break;      // nothing in a farther ring can be nearer
    }
    if (bri < 0) return null;
    out.ri = bri; out.k = bk; out.d = Math.sqrt(bd); return out;
  }

  // binary heap on f[] (node ids), reused
  let hn = 0;
  function hpush(net, id) { const h = net.heap, f = net.f; let i = hn++; h[i] = id; while (i > 0) { const p = (i - 1) >> 1; if (f[h[p]] <= f[id]) break; h[i] = h[p]; i = p; } h[i] = id; }
  function hpop(net) {
    const h = net.heap, f = net.f, top = h[0], last = h[--hn]; let i = 0;
    for (;;) { const l = 2 * i + 1, r = l + 1; let m = i, fm = f[last]; if (l < hn && f[h[l]] < fm) { m = l; fm = f[h[l]]; } if (r < hn && f[h[r]] < fm) m = r; if (m === i) break; h[i] = h[m]; i = m; }
    if (hn > 0) h[i] = last; return top;
  }
  // which road piece a sample sits on: the entry index e with EK[e] <= k <= EK[e + 1]
  function piece(o, k) { let e = 0; while (e + 2 < o.EK.length && o.EK[e + 1] < k) e++; return e; }

  /** Road path from (x0, z0) to (x1, z1) into out = { PX, PZ, n } (Float32Array(CAP) each). append: keep out's points and add on
      (the first new point is skipped if it repeats the last). Returns the path length in metres, or 0 when no road is near either end. */
  function path(x0, z0, x1, z1, out, append) {
    const net = ai.net; if (!net) return 0;
    const a = locate(x0, z0, 200, LOC), b = a && locate(x1, z1, 200, LOC2); if (!a || !b) return 0;
    if (!append) out.n = 0;
    const ra = net.R[a.ri], rb = net.R[b.ri], ak = a.k, bk = b.k, ari = a.ri, bri = b.ri;
    const emit = (o, k0, k1) => { const d = k1 >= k0 ? 1 : -1; for (let k = k0; ; k += d) { push(out, o.X[k], o.Z[k], o.hw); if (k === k1) break; } };
    const n0 = out.n;
    if (ari === bri) {      // same road: along it (through any junctions on it)
      emit(ra, ak, bk);
    } else {
      const st = ++net.stamp, g = net.g, f = net.f, pe = net.prevE, seen = net.seen, closed = net.closed; hn = 0;
      const ea = piece(ra, ak), eb = piece(rb, bk);
      const seed = (id, cost, k) => { if (seen[id] !== st || cost < g[id]) { seen[id] = st; g[id] = cost; pe[id] = -1 - k; f[id] = cost + Math.hypot(net.NX[id] - x1, net.NZ[id] - z1); hpush(net, id); } };
      seed(ra.EN[ea], Math.abs(ra.S[ak] - ra.S[ra.EK[ea]]) * ra.c, ra.EK[ea]);
      if (ea + 1 < ra.EK.length) seed(ra.EN[ea + 1], Math.abs(ra.S[ra.EK[ea + 1]] - ra.S[ak]) * ra.c, ra.EK[ea + 1]);
      const gA = rb.EN[eb], gB = eb + 1 < rb.EK.length ? rb.EN[eb + 1] : -1, xA = Math.abs(rb.S[bk] - rb.S[rb.EK[eb]]) * rb.c, xB = gB >= 0 ? Math.abs(rb.S[rb.EK[eb + 1]] - rb.S[bk]) * rb.c : 0;
      let best = 1e18, bestN = -1;
      while (hn > 0) {
        const u = hpop(net); if (closed[u] === st) continue; closed[u] = st;
        if (f[u] >= best) break;
        if (u === gA && g[u] + xA < best) { best = g[u] + xA; bestN = u; }
        if (u === gB && g[u] + xB < best) { best = g[u] + xB; bestN = u; }
        for (let e = net.start[u]; e < net.start[u + 1]; e++) {
          const v = net.eTo[e], c = g[u] + net.eL[e]; if (closed[v] === st) continue;
          if (seen[v] !== st || c < g[v]) { seen[v] = st; g[v] = c; pe[v] = e; f[v] = c + Math.hypot(net.NX[v] - x1, net.NZ[v] - z1); hpush(net, v); }
        }
      }
      if (bestN < 0) return 0;
      // walk back: the edge chain into a scratch list (in reverse), then emit forward
      let m = 0, u = bestN; while (pe[u] >= 0 && m < CHAIN.length) { CHAIN[m++] = pe[u]; u = nodeFrom(net, pe[u]); }
      const k0 = -1 - pe[u];      // the seed: the sample on road a where the path joins the graph
      emit(ra, ak, k0);
      for (let i = m - 1; i >= 0; i--) { const e = CHAIN[i]; emit(net.R[net.eR[e]], net.eK0[e], net.eK1[e]); }
      const kb = bestN === gA ? rb.EK[eb] : rb.EK[eb + 1]; emit(rb, kb, bk);
    }
    smooth(out, Math.max(n0 - 1, 0));
    let L = 0; for (let i = Math.max(n0, 1); i < out.n; i++) L += Math.hypot(out.PX[i] - out.PX[i - 1], out.PZ[i] - out.PZ[i - 1]);
    return L || 0.01;
  }
  const CHAIN = new Int32Array(4096);
  function nodeFrom(net, e) { let lo = 0, hi = net.N - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (net.start[m] <= e) lo = m; else hi = m - 1; } return lo; }
  function push(out, X, Z, hw) { const n = out.n; if (n >= CAP) return; if (n && Math.abs(X - out.PX[n - 1]) + Math.abs(Z - out.PZ[n - 1]) < 0.3) return; out.PX[n] = X; out.PZ[n] = Z; if (out.PW) out.PW[n] = hw || 3.5; out.n = n + 1; }
  function smooth(out, from) {      // round the joins between roads and the mapped kinks: 3 passes of [1 2 1] / 4
    const X = out.PX, Z = out.PZ, n = out.n;
    for (let it = 0; it < 3; it++) { let px = X[from], pz = Z[from]; for (let k = from + 1; k < n - 1; k++) { const cx = X[k], cz = Z[k]; X[k] = (px + 2 * cx + X[k + 1]) / 4; Z[k] = (pz + 2 * cz + Z[k + 1]) / 4; px = cx; pz = cz; } }
  }

  /** The point `metres` along the road ahead of (X, Z) in the direction (hx, hz), following the road it is on: [X, Z, tx, tz] or null. */
  const AHEAD = [0, 0, 0, 0];
  function roadAhead(X, Z, hx, hz, metres) {
    const a = locate(X, Z, 40, LOC); if (!a) return null; const o = ai.net.R[a.ri];
    const k0 = a.k, kn = Math.min(o.n - 1, k0 + 1), kp = Math.max(0, k0 - 1), d = (o.X[kn] - o.X[kp]) * hx + (o.Z[kn] - o.Z[kp]) * hz >= 0 ? 1 : -1;
    let k = k0; while (k + d >= 0 && k + d < o.n && Math.abs(o.S[k] - o.S[k0]) < metres) k += d;
    if (Math.abs(o.S[k] - o.S[k0]) < metres * 0.6) return null;
    const kk = clamp(k + d, 0, o.n - 1), km = clamp(k - d, 0, o.n - 1), l = Math.hypot(o.X[kk] - o.X[km], o.Z[kk] - o.Z[km]) || 1;
    AHEAD[0] = o.X[k]; AHEAD[1] = o.Z[k]; AHEAD[2] = (o.X[kk] - o.X[km]) / l; AHEAD[3] = (o.Z[kk] - o.Z[km]) / l;      // kk is ahead of km: already the direction of travel
    return AHEAD;
  }

  // ------------------------------------------------------------------ agents
  const F = [0, 0];
  function at(a, s) {      // a point on the agent's path at arc length s (clamped to the ends)
    let i = a.ci; const n = a.n; while (i < n - 2 && a.PS[i + 1] < s) i++; while (i > 0 && a.PS[i] > s) i--;
    const L = a.PS[i + 1] - a.PS[i], t = L > 1e-4 ? clamp((s - a.PS[i]) / L, 0, 1) : 0;
    F[0] = a.PX[i] + (a.PX[i + 1] - a.PX[i]) * t; F[1] = a.PZ[i] + (a.PZ[i + 1] - a.PZ[i]) * t; return i;
  }
  /** opts: { spec (a DriftPhysics car spec, for the model and its size), color (paint, optional), vtop m/s, alat m/s2 (grip),
      accel m/s2, decel m/s2, lat (lane offset, m right of the centreline), onHit(agent, dv) } */
  function agent(opts) {
    const a = {
      on: false, x: 1e6, z: 1e6, h: 0, hx: 1, hz: 0, v: 0, s: 0, n: 0, ci: 0, mode: 'hold', lat: opts.lat || 0, latT: opts.lat || 0, lat0: opts.lat || 0, ox: 0, oz: 0,
      vtop: opts.vtop || 30, alat: opts.alat || 7, accel: opts.accel || 4, decel: opts.decel || 8, k: 1, tx: 0, tz: 0, vT: 0, hits: 0, lastHit: -9, spin: 0, stuck: 0,
      spec: opts.spec, color: opts.color, view: null, onHit: opts.onHit || null, avoid: opts.avoid !== false, len: (opts.spec && opts.spec.L) || 4.8,
      PX: new Float32Array(CAP), PZ: new Float32Array(CAP), PS: new Float32Array(CAP), PV: new Float32Array(CAP), PW: new Float32Array(CAP).fill(3.5),
      look: opts.look || 26, swerve: opts.swerve === undefined ? 2.4 : opts.swerve, laneAuto: !!opts.laneAuto,
      d0: { x: 1e6, z: 1e6, r: 0.98, vx: 0, vz: 0, hit: null }, d1: { x: 1e6, z: 1e6, r: 0.98, vx: 0, vz: 0, hit: null },
    };
    const off = a.len / 2 - 1.0;
    a.d0.hit = a.d1.hit = (sp, nx, nz) => { a.v = Math.max(0, a.v + sp * (nx * a.hx + nz * a.hz)); a.ox += nx * Math.min(0.4, sp * 0.06); a.oz += nz * Math.min(0.4, sp * 0.06); a.hits++; a.lastHit = game ? game.time : 0; if (a.onHit) a.onHit(a, sp); };
    a.setPath = (x1, z1) => { const L = path(a.x, a.z, x1, z1, a, false); if (!L) return false; prep(a, true); return true; };
    a.follow = () => { prep(a, false); };
    a.place = (X, Z, hx, hz) => { a.x = X; a.z = Z; const l = Math.hypot(hx, hz) || 1; a.hx = hx / l; a.hz = hz / l; a.ox = a.oz = 0; a.v = 0; a.mode = 'hold'; a.n = 0; ground(a, X, Z); a.d0.x = X + a.hx * a.off; a.d0.z = Z + a.hz * a.off; a.d1.x = X - a.hx * a.off; a.d1.z = Z - a.hz * a.off; draw(a, 0); };
    a.direct = (X, Z, vT) => { a.mode = 'direct'; a.tx = X; a.tz = Z; a.vT = vT; };
    a.hold = () => { a.mode = 'hold'; };
    a.show = (on) => show(a, on);
    a.remove = () => show(a, false);
    a.step = (dt) => step(a, dt);
    a.off = off;
    return a;
  }
  // after a new path: arc lengths, speed profile, and (rejoin) the agent's offset from its new path start so it does not jump
  function prep(a, rejoin) {
    const n = a.n, X = a.PX, Z = a.PZ, S = a.PS, V = a.PV; S[0] = 0;
    for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
    for (let i = 0; i < n; i++) {      // grip limit from the curvature over +-3 samples (about 7.5 m)
      const p = Math.max(0, i - 3), q = Math.min(n - 1, i + 3), ux = X[i] - X[p], uz = Z[i] - Z[p], wx = X[q] - X[i], wz = Z[q] - Z[i], lu = Math.hypot(ux, uz), lw = Math.hypot(wx, wz);
      const ang = lu > 0.1 && lw > 0.1 ? Math.acos(clamp((ux * wx + uz * wz) / (lu * lw), -1, 1)) : 0, Rr = (lu + lw) / Math.max(ang, 1e-3);
      V[i] = Math.sqrt(a.alat * Rr);      // uncapped: step() applies vtop after the wet-grip scale
    }
    if (n) V[n - 1] = Math.min(V[n - 1], a.endV === undefined ? 0 : a.endV);
    for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] * V[i + 1] + 2 * a.decel * (S[i + 1] - S[i])));
    a.ci = 0; a.s = 0;
    if (rejoin && n > 1) { at(a, 0); a.ox = a.x - F[0]; a.oz = a.z - F[1]; const m = Math.hypot(a.ox, a.oz); if (m > 6) { a.ox *= 6 / m; a.oz *= 6 / m; } }
    a.mode = n > 1 ? 'path' : 'hold';
  }
  function show(a, on) {
    if (on && !a.view && B.buildCar && game && game.scene) {
      const spec = a.color !== undefined ? Object.assign({}, a.spec, { color: a.color }) : a.spec;
      a.view = B.buildCar(spec, false); a.view.group.rotation.order = 'YZX'; game.scene.add(a.view.group);
      if (a.view.setLights && W.time) a.view.setLights(W.time === 'dusk' || W.time === 'night', false);
    }
    if (on && !a.on) { a.on = true; if (!ai.agents.includes(a)) ai.agents.push(a); if (!W.dynamic.includes(a.d0)) W.dynamic.push(a.d0, a.d1); }
    if (!on && a.on) { a.on = false; const i = ai.agents.indexOf(a); if (i >= 0) ai.agents.splice(i, 1); a.d0.x = a.d0.z = a.d1.x = a.d1.z = 1e6; a.d0.vx = a.d0.vz = a.d1.vx = a.d1.vz = 0; a.x = a.z = 1e6; }
    if (a.view) { a.view.group.visible = !!on; if (on && a.view.setLights) a.view.setLights(W.time === 'dusk' || W.time === 'night', false); }      // lamps for the time of day (a night race)
  }

  // the player's car as two circles (world), refreshed once a frame
  const PC = [0, 0, 0, 0, 0, 0]; let pR = 1, pvx = 0, pvz = 0, pv = 0;
  function playerCircles() {
    const car = game.car, sp = car.spec, cs = Math.cos(car.psi), sn = Math.sin(car.psi), off = (sp.a - sp.b) / 2, d = sp.L / 2 - sp.W / 2;
    PC[0] = car.x + cs * (off + d); PC[1] = -(car.y + sn * (off + d)); PC[2] = car.x + cs * (off - d); PC[3] = -(car.y + sn * (off - d)); PC[4] = car.x; PC[5] = -car.y;
    pR = sp.W / 2; pvx = car.vx; pvz = -car.vy; pv = Math.hypot(pvx, pvz);
  }
  // nearest thing ahead in the agent's lane: the player and other agents. Returns gap (m) and fills BLK = [closing speed, lateral side]
  const BLK = [0, 0];
  let gap = 1e9;
  function look(a, range, X, Z, r, vx, vz) {
    const dx = X - a.x, dz = Z - a.z, f = dx * a.hx + dz * a.hz; if (f < 0 || f > range) return;
    const l = dz * a.hx - dx * a.hz; if (Math.abs(l) > r + 1.0) return;      // lateral (right of the agent +)
    const g = f - a.len / 2 - r; if (g < gap) { gap = g; BLK[0] = a.v - (vx * a.hx + vz * a.hz); BLK[1] = l; }
  }
  function ahead(a, range) {
    gap = 1e9;
    if (a.avoidPlayer !== false && !B.player?.onFoot) { look(a, range, PC[0], PC[1], pR, pvx, pvz); look(a, range, PC[4], PC[5], pR, pvx, pvz); }
    for (let i = 0; i < ai.agents.length; i++) { const b = ai.agents[i]; if (b !== a && Math.abs(b.x - a.x) < range + 5 && Math.abs(b.z - a.z) < range + 5) look(a, range, b.x, b.z, 1.0, b.v * b.hx, b.v * b.hz); }
    const tc = W.traffic && W.traffic.cars;      // traffic.js's ambient cars
    if (tc) for (let i = 0; i < tc.length; i++) { const u = tc[i]; if (u.on && Math.abs(u.x - a.x) < range + 5 && Math.abs(u.z - a.z) < range + 5) look(a, range, u.x, u.z, 1.0, u.v * u.hx, u.v * u.hz); }
    return Math.max(0, gap);
  }
  function step(a, dt) {
    if (!a.on || dt <= 0) return;
    let vT = 0, accMax = a.accel * (1 - clamp(a.v / (a.vtop * 1.05), 0, 1) * 0.85);
    if (a.mode === 'path') {
      // the slowest the profile asks for over the next stretch we can still brake for (the profile already holds the braking ramps)
      let i = at(a, a.s); a.ci = i; vT = a.PV[i];
      for (let q = i; q < a.n && a.PS[q] - a.s < 60; q++) if (a.PV[q] < vT) vT = Math.min(vT, Math.sqrt(a.PV[q] * a.PV[q] + 2 * a.decel * Math.max(0, a.PS[q] - a.s)));
      const DP = window.DriftPhysics; vT = Math.min(a.vtop, vT * (DP ? Math.sqrt(DP.SURF[1].mu) : 1)) * a.k;      // rain: corner and brake on wet asphalt's grip (weather.js)
      if (a.s >= a.PS[a.n - 1] - 0.5) vT = 0;
    } else if (a.mode === 'direct') {
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz) || 1;
      // turn toward the target no faster than a 6 m circle (or 1.7 rad/s) allows
      const want = Math.atan2(dz, dx), cur = Math.atan2(a.hz, a.hx); let da = want - cur; da = Math.atan2(Math.sin(da), Math.cos(da));
      const rate = Math.min(1.7, Math.max(a.v, 2) / 6) * dt, t = clamp(da, -rate, rate), c = Math.cos(t), s = Math.sin(t), hx = a.hx * c - a.hz * s, hz = a.hx * s + a.hz * c;
      a.hx = hx; a.hz = hz; vT = Math.min(a.vT, a.vtop) * clamp(1 - Math.abs(da) / 2.2, 0.35, 1);
    }
    // traffic sense: slow for what is in the lane, swerve round it when there is room
    if (a.avoid && a.mode !== 'hold' && a.k > 0) {
      const g = ahead(a, a.look);
      if (g < a.look) {
        const want = BLK[1] > 0 ? -a.swerve : a.swerve; a.latT = clamp(a.lat0 + want, -3.2, 3.2);
        if (BLK[0] > 0) vT = Math.min(vT, Math.max(0, a.v - BLK[0]) + Math.max(0, g - 3) * 0.8);
        if (g < 2.5) vT = Math.min(vT, 1);
      } else a.latT += (a.lat0 - a.latT) * Math.min(1, dt * 0.5);
      a.lat += clamp(a.latT - a.lat, -2 * dt, 2 * dt);
    }
    const dv = vT - a.v; a.v = clamp(a.v + clamp(dv, -a.decel * dt * 1.2, accMax * dt), 0, a.vtop * 1.15);
    if (a.mode === 'path') { a.s += a.v * dt; pose(a, dt); }
    else if (a.mode === 'direct') {
      const px = a.x, pz = a.z; a.x += a.hx * a.v * dt; a.z += a.hz * a.v * dt; collide(a);
      const moved = Math.hypot(a.x - px, a.z - pz); a.stuck = a.v > 2 && moved < a.v * dt * 0.3 ? a.stuck + dt : Math.max(0, a.stuck - dt); if (a.stuck > 0.6) a.v *= 0.5;
      ground(a, a.x, a.z);
    } else { a.v = Math.max(0, a.v - a.decel * dt); ground(a, a.x, a.z); }
    a.d0.x = a.x + a.hx * a.off; a.d0.z = a.z + a.hz * a.off; a.d1.x = a.x - a.hx * a.off; a.d1.z = a.z - a.hz * a.off;
    a.d0.vx = a.d1.vx = a.v * a.hx; a.d0.vz = a.d1.vz = a.v * a.hz;
    draw(a, dt);
  }
  function collide(a) {
    for (let q = 0; q < 4 && W.collide; q++) {
      const sg = q & 1 ? -a.off : a.off, h = W.collide(a.x + a.hx * sg, a.z + a.hz * sg, 0.98);
      if (h) { a.x += h.nx * h.depth; a.z += h.nz * h.depth; a.walls = (a.walls || 0) + h.depth; } else if (q) break;      // walls: metres of push-out so far (tools)
    }
  }
  function pose(a, dt) {
    const ax = a.len * 0.3;
    at(a, a.s + ax); const fx = F[0], fz = F[1]; at(a, a.s - ax);
    let hx = fx - F[0], hz = fz - F[1]; const l = Math.hypot(hx, hz); if (l > 0.2) { a.hx = hx / l; a.hz = hz / l; }
    const k = Math.max(0, 1 - 1.2 * (dt || 0)); a.ox *= k; a.oz *= k;
    // the lane: laneAuto drivers keep right like traffic.js (min(hw / 2, 2.1)); every lane stays 1.1 m inside the kerb
    const hw = a.PW[a.ci] || 3.5, room = Math.max(0, hw - 1.1), base = a.laneAuto ? Math.min(hw / 2, 2.1) : 0, lat = clamp(base + a.lat, -room, room);
    a.x = (fx + F[0]) / 2 - a.hz * lat + a.ox; a.z = (fz + F[1]) / 2 + a.hx * lat + a.oz;
    collide(a); ground(a, a.x, a.z);
  }
  function ground(a, X, Z) { const L = a.len * 0.3; a.yf = W.heightXZ(X + a.hx * L, Z + a.hz * L); a.yr = W.heightXZ(X - a.hx * L, Z - a.hz * L); a.h = (a.yf + a.yr) / 2; }
  function draw(a, dt) {
    const v = a.view; if (!v) return; const g = v.group;
    g.position.set(a.x, a.h + 0.06, a.z); g.rotation.set(0, Math.atan2(-a.hz, a.hx), Math.atan2(a.yf - a.yr, a.len * 0.6));
    a.spin -= a.v / ((a.spec && a.spec.R) || 0.33) * dt; for (const w of v.wheels) w.rotation.z = a.spin;
  }

  // ------------------------------------------------------------------ boot: wait for the world and its collision
  function boot() {
    game = B.game; if (!game) return;
    game.on('frame', () => {
      if (ai.ready) { if (game.mode === 'drive') playerCircles(); return; }
      W = game.world; if (!W || !W.collide || !W.roads) return;
      const t0 = performance.now(); ai.net = buildNet(); ai.ready = true; ai.buildMs = performance.now() - t0; ai.W = W;
      playerCircles();
    });
  }
  boot();
})();
