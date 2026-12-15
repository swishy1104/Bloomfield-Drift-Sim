/* Bloomfield Drift — the school campus (town_schools.js). Registers the town module 'schools' on BD.townBuilders (heroes.js runs it
   after streets.js, landmarks.js and the heroes, before the game builds collision).
   The school district's yellow buses parked for the weekend in a row on the campus pavement: for each 'school' area in the map, the
   longest row (up to 8) of 11.6 m bus bays that fits wholly on paved ground (world.js's surface mask) clear of everything solid,
   squared up to the nearest street. Plain bodies, no lettering: school-bus yellow, black rub rails and bumpers, white roof, a dark band
   of side windows, the stop arm folded, six wheels.
   Draw calls: 1 merged mesh (Lambert, vertex colours, casts shadows). Solids: each bus's outline on W.walls.
   Public: W.schools = { rows: [{ x, z, n }], buses, tris }. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  (B.townBuilders = B.townBuilders || []).push({ id: 'schools', build });

  function build({ scene, W, M }) {
    const T = THREE, U = B.util, hAt = W.heightXZ, lin = U.lin, mask = W.maskAt, kit = B.townKit(W);
    const out = { rows: [], buses: 0, tris: 0 }, b = U.Buf();
    // solids already placed (cars, posts, trees): 4 m cells
    const O = W.obstacles, oc = new Map(); for (let k = 0; k < O.length; k += 3) { const key = Math.floor(O[k + 1] / 4) * 8192 + Math.floor(O[k] / 4); let a = oc.get(key); if (!a) oc.set(key, a = []); a.push(O[k], O[k + 1], O[k + 2]); }
    const clear = (X, Z, r) => { const i0 = Math.floor(X / 4), j0 = Math.floor(Z / 4); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const a = oc.get(j * 8192 + i); if (a) for (let q = 0; q < a.length; q += 3) if (Math.hypot(a[q] - X, a[q + 1] - Z) < r + a[q + 2]) return false; } return true; };
    const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < p[j] + (y - p[j + 1]) / (p[i + 1] - p[j + 1]) * (p[i] - p[j])) c = !c; return c; };
    const LEN = 11.6, WID = 2.5, BAY = 3.7;
    // a bus at (X, Z) with its length along (ux, uz) fits: paved under it and a margin, nothing solid within
    const fits = (X, Z, ux, uz) => {
      for (let s = -LEN / 2 - 0.6; s <= LEN / 2 + 0.6; s += 1.4) for (const o of [-WID / 2 - 0.3, 0, WID / 2 + 0.3]) { const x = X + ux * s - uz * o, z = Z + uz * s + ux * o; if (mask(x, z) !== 5 || kit.roadY(x, z) > -1e8) return false; }
      for (let s = -LEN / 2 + 1.3; s <= LEN / 2; s += 2.6) if (!clear(X + ux * s, Z + uz * s, 1.6)) return false;
      return true;
    };
    for (const area of (M.areas || []).filter((a) => a.k === 'school')) {
      const p = area.p; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
      const r = kit.near((x0 + x1) / 2, -(y0 + y1) / 2, 400); let tx = 1, tz = 0; if (r) { const S = r.s, ex = S.X[r.k + 1] - S.X[r.k], ez = S.Z[r.k + 1] - S.Z[r.k], l = Math.hypot(ex, ez) || 1; tx = ex / l; tz = ez / l; }
      let best = null;
      for (const [ux, uz] of [[tx, tz], [-tz, tx]]) for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
        const X = x, Z = -y; if (!inPoly(p, x, y) || !fits(X, Z, ux, uz)) continue;
        let n = 1; while (n < 8 && fits(X - uz * BAY * n, Z + ux * BAY * n, ux, uz)) n++;   // bays side by side across the bus
        if (!best || n > best.n) best = { X, Z, ux, uz, n };
        if (best.n >= 8) break;
      }
      if (!best || best.n < 3) continue;
      out.rows.push({ x: +best.X.toFixed(1), z: +best.Z.toFixed(1), n: best.n });
      for (let k = 0; k < best.n; k++) { const X = best.X - best.uz * BAY * k, Z = best.Z + best.ux * BAY * k; const f = (k * 7 + 3) % 5 < 3 ? 1 : -1; bus(X, Z, best.ux * f, best.uz * f); }   // most nose the same way
    }

    // ---------- the bus: body along +u, front at +LEN/2 ----------
    function quad(p0, p1, p2, p3, c) {
      const v = b.pos.length / 3, ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], cx = p3[0] - p0[0], cy = p3[1] - p0[1], cz = p3[2] - p0[2];
      let nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx; const il = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= il; ny *= il; nz *= il;
      for (const p of [p0, p1, p2, p3]) { b.pos.push(p[0], p[1], p[2]); b.nor.push(nx, ny, nz); b.col.push(c.r, c.g, c.b); }
      b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    // a box in the bus frame: s0..s1 along, o0..o1 across (left +), y0..y1 above the ground at the bus
    function bx(F, s0, s1, o0, o1, y0, y1, c, bottom) {
      const P = (s, o, y) => [F.X + F.ux * s - F.uz * o, F.y + y, F.Z + F.uz * s + F.ux * o];
      const a = P(s0, o0, y0), e = P(s1, o0, y0), f = P(s1, o1, y0), g = P(s0, o1, y0), A = P(s0, o0, y1), E = P(s1, o0, y1), Fp = P(s1, o1, y1), G = P(s0, o1, y1);
      quad(A, E, e, a, c); quad(E, Fp, f, e, c); quad(Fp, G, g, f, c); quad(G, A, a, g, c); quad(G, Fp, E, A, c); if (bottom) quad(e, f, g, a, c);   // wound outward
    }
    function bus(X, Z, ux, uz) {
      const y = Math.min(hAt(X + ux * 5, Z + uz * 5), hAt(X - ux * 5, Z - uz * 5), hAt(X, Z)) - 0.02, F = { X, Z, ux, uz, y }, H = LEN / 2, w = WID / 2;
      const YEL = lin(0xf2a900), BLK = lin(0x1b1b1b), WIN = lin(0x1d2630), ROOF = lin(0xe9e4d4), TYRE = lin(0x141414), RIM = lin(0x8a8a86), RED = lin(0xb3201b), AMB = lin(0xe08a1a);
      bx(F, -H, H - 1.9, -w, w, 0.55, 2.95, YEL, true);                 // the body
      bx(F, H - 1.9, H, -w + 0.05, w - 0.05, 0.55, 1.65, YEL, true);     // the hood (a conventional nose)
      bx(F, H - 2.0, H - 1.85, -w + 0.12, w - 0.12, 1.65, 2.7, WIN);     // windshield
      bx(F, -H - 0.01, H - 1.9, -w - 0.01, w + 0.01, 1.75, 2.45, WIN);  // the window band (both sides and the rear)
      for (let s = -H + 0.6; s < H - 2.2; s += 0.82) bx(F, s, s + 0.08, -w - 0.02, w + 0.02, 1.75, 2.45, YEL);   // pillars between the windows
      bx(F, -H - 0.02, H - 1.9, -w - 0.015, w + 0.015, 1.12, 1.2, BLK); bx(F, -H - 0.02, H - 1.9, -w - 0.015, w + 0.015, 0.78, 0.86, BLK);   // rub rails
      bx(F, -H + 0.05, H - 1.95, -w + 0.05, w - 0.05, 2.95, 3.05, ROOF);
      bx(F, H - 0.05, H + 0.22, -w - 0.05, w + 0.05, 0.45, 0.7, BLK, true); bx(F, -H - 0.22, -H + 0.05, -w - 0.05, w + 0.05, 0.45, 0.7, BLK, true);   // bumpers
      bx(F, H + 0.005, H + 0.02, -0.55, 0.55, 0.85, 1.4, BLK);   // grille
      for (const o of [-w + 0.25, w - 0.35]) { bx(F, -H - 0.03, -H, o, o + 0.1, 2.7, 2.85, RED); bx(F, H - 1.93, H - 1.86, o, o + 0.1, 2.7, 2.85, AMB); }   // warning lamps
      bx(F, H - 2.6, H - 2.1, w + 0.02, w + 0.08, 1.5, 1.95, RED);   // the stop arm, folded
      for (const s of [H - 2.6, -H + 2.5, -H + 3.6]) for (const o of [-w + 0.02, w - 0.32]) { bx(F, s - 0.5, s + 0.5, o, o + 0.3, 0.0, 1.0, TYRE, true); bx(F, s - 0.25, s + 0.25, o < 0 ? o - 0.01 : o + 0.3, o < 0 ? o + 0.0 : o + 0.31, 0.25, 0.75, RIM); }
      W.walls.push(X - ux * H - uz * w, Z - uz * H + ux * w, X + ux * H - uz * w, Z + uz * H + ux * w, X + ux * H - uz * w, Z + uz * H + ux * w, X + ux * H + uz * w, Z + uz * H - ux * w,
        X + ux * H + uz * w, Z + uz * H - ux * w, X - ux * H + uz * w, Z - uz * H - ux * w, X - ux * H + uz * w, Z - uz * H - ux * w, X - ux * H - uz * w, Z - uz * H + ux * w);
      out.buses++;
    }

    if (b.idx.length) { const m = new T.Mesh(U.bufGeo(b), new T.MeshLambertMaterial({ vertexColors: true })); m.castShadow = true; m.receiveShadow = true; m.name = 'school-buses'; scene.add(m); out.tris = b.idx.length / 3; }
    W.schools = out;
  }
})();
