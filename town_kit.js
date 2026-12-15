/* Bloomfield Drift — shared helpers for the town modules (town_kit.js; load before the other town_*.js files).
   BD.townKit(W) -> kit, made once per world and cached on W._townKit:
     kit.near(X, Z, maxD) -> { s (road), k (segment start), d (distance to the segment, m), t (0..1 along it), y (road surface there) } | null:
       the nearest road segment of any class (W.nearestRoad measures to the nearest polyline vertex, too coarse for kerbs)
     kit.roadY(X, Z) -> height of the road surface under the point, or -1e9 when no road covers it
     kit.groundY(X, Z) -> the higher of the terrain and any road surface under the point
   Reads W.roads (X, Z, H per vertex, hw, lift), W.heightXZ, W.HALF. No settings, no DOM, no scene objects. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  B.townKit = function (W) {
    if (W._townKit) return W._townKit;
    const roads = W.roads, HALF = W.HALF, GC = 16, GN = Math.ceil(2 * HALF / GC), cell = new Map();
    const ci = (v) => Math.max(0, Math.min(GN - 1, (v + HALF) / GC | 0));
    roads.forEach((s, ri) => { for (let k = 0; k < s.X.length - 1; k++) {   // every cell a segment's box touches
      const x0 = Math.min(s.X[k], s.X[k + 1]) - s.hw, x1 = Math.max(s.X[k], s.X[k + 1]) + s.hw, z0 = Math.min(s.Z[k], s.Z[k + 1]) - s.hw, z1 = Math.max(s.Z[k], s.Z[k + 1]) + s.hw;
      for (let j = ci(z0); j <= ci(z1); j++) for (let i = ci(x0); i <= ci(x1); i++) { const key = j * GN + i; let a = cell.get(key); if (!a) cell.set(key, a = []); a.push(ri, k); }
    } });
    const res = { s: null, k: 0, d: 0, t: 0, y: 0 };
    function near(X, Z, maxD) {
      const R = Math.ceil((maxD || 16) / GC), i0 = ci(X), j0 = ci(Z); let bd = maxD || 16, hitAny = false;
      for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) {
        if (i < 0 || j < 0 || i >= GN || j >= GN) continue; const a = cell.get(j * GN + i); if (!a) continue;
        for (let q = 0; q < a.length; q += 2) {
          const s = roads[a[q]], k = a[q + 1], ax = s.X[k], az = s.Z[k], ex = s.X[k + 1] - ax, ez = s.Z[k + 1] - az;
          const t = Math.max(0, Math.min(1, ((X - ax) * ex + (Z - az) * ez) / (ex * ex + ez * ez || 1))), d = Math.hypot(X - ax - ex * t, Z - az - ez * t);
          if (d < bd) { bd = d; hitAny = true; res.s = s; res.k = k; res.d = d; res.t = t; res.y = (s.H ? s.H[k] + (s.H[k + 1] - s.H[k]) * t : W.heightXZ(X, Z)) + (s.lift || 0.06); }
        }
      }
      return hitAny ? { s: res.s, k: res.k, d: res.d, t: res.t, y: res.y } : null;
    }
    function roadY(X, Z) {   // the highest road ribbon covering the point
      let y = -1e9; const i = ci(X), j = ci(Z), a = cell.get(j * GN + i); if (!a) return y;
      for (let q = 0; q < a.length; q += 2) {
        const s = roads[a[q]], k = a[q + 1], ax = s.X[k], az = s.Z[k], ex = s.X[k + 1] - ax, ez = s.Z[k + 1] - az;
        const t = Math.max(0, Math.min(1, ((X - ax) * ex + (Z - az) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(X - ax - ex * t, Z - az - ez * t) <= s.hw + 0.15) y = Math.max(y, (s.H ? s.H[k] + (s.H[k + 1] - s.H[k]) * t : W.heightXZ(X, Z)) + (s.lift || 0.06));
      }
      return y;
    }
    return (W._townKit = { near, roadY, groundY: (X, Z) => Math.max(W.heightXZ(X, Z), roadY(X, Z)) });
  };
})();
