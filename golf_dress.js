/* Bloomfield Drift — Phil Harris Golf Course: the course furniture and flags (BD.golfDress). Loads after golf_world.js and builds
   once BD.golfWorld is ready, from the course data in golf_course.js (holes: tee, centre line, green, pin; the 1 m surface raster
   through BD.golfWorld.surfaceAt). Everything is procedural (shapes and canvas drawings made here; no logos, only plain words):
   - FLAGS that wave: one mesh for all 18 cloths, moved in the vertex shader (a travelling wave that grows toward the fly end and
     with the wind, streaming downwind with the round's wind from BD.golf.state, hanging limp in a calm), each with its hole number
     (red flags on the front nine, yellow on the back); white poles with a ferrule; CUPS: a white liner ring round a dark hole.
   - TEES: three pairs of markers (white at the hole's tee; red forward and blue back where the tee box reaches), a tee sign on a
     post facing the golfer (hole number, par, yards and a little drawing of the hole: tee, centre line, green), a ball washer and
     a bench at every tee.
   - YARDAGE: 100 (red), 150 (white) and 200 (blue) yard plates on the centre line, measured to the green's centre, with a matching
     post at the edge of the fairway.
   - BUNKERS: a rake lying across the lip of every bunker (bunkers found in the surface raster; the lip and raked sand are drawn by
     golf_world.js's ground shader).
   Cost: 5 draw calls (furniture, signs, poles, cups, cloths), about 40k triangles; shown within 1.5 km of the course.
   Public: BD.golfDress = { ready, flag(n, visible), info: { tris, bunkers } }. golf_world.js routes BD.golfWorld.flag here and skips
   its own box flags and tee markers when this file is loaded. No per-frame allocations (two uniforms per frame). */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {}), D = window.BLOOMFIELD_GOLF;
  if (!T || !D) return;
  const hyp = Math.hypot, PI = Math.PI, YD = 1.09361;
  const DR = (B.golfDress = { ready: false, info: { rakes: [], posts: [] }, flag() {} });
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _s = new T.Vector3(), _t = new T.Vector3(), _n = new T.Matrix3();

  function geoInto(b, geo, col, x, y, z, rx, ry, rz, sx, sy, sz) {     // a three.js primitive transformed into a Buf (pos, nor, col, idx)
    _e.set(rx || 0, ry || 0, rz || 0, 'YXZ'); _q.setFromEuler(_e); _t.set(x, y, z); _s.set(sx || 1, sy || 1, sz || 1); _m.compose(_t, _q, _s); _n.getNormalMatrix(_m);
    const p = geo.attributes.position, n = geo.attributes.normal, v0 = b.pos.length / 3, v = new T.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(_m); b.pos.push(v.x, v.y, v.z); v.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(_n).normalize(); b.nor.push(v.x, v.y, v.z); b.col.push(col.r, col.g, col.b); }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) b.idx.push(v0 + geo.index.getX(i)); else for (let i = 0; i < p.count; i++) b.idx.push(v0 + i);
  }
  // the centre line: total length, the point at an arc length, the projection's arc length
  const plen = (P) => { let s = 0; for (let k = 0; k + 1 < P.length; k++) s += hyp(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]); return s; };
  function pointAt(P, s) { let acc = 0; for (let k = 0; k + 1 < P.length; k++) { const ax = P[k][0], ay = P[k][1], ex = P[k + 1][0] - ax, ey = P[k + 1][1] - ay, L = hyp(ex, ey); if (acc + L >= s) { const t = (s - acc) / (L || 1); return [ax + ex * t, ay + ey * t, ex / (L || 1), ey / (L || 1)]; } acc += L; } const q = P[P.length - 1], r = P[P.length - 2] || q, L = hyp(q[0] - r[0], q[1] - r[1]) || 1; return [q[0], q[1], (q[0] - r[0]) / L, (q[1] - r[1]) / L]; }

  function build() {
    const G = B.golfWorld, U = B.util, lin = U.lin, scene = B.game.scene, W = B.game.world, hAt = (x, y) => G.heightAt(x, y), sAt = (x, y) => G.surfaceAt(x, y);
    const C = (hex) => lin(hex), WHITE = C(0xf4f4f0), RED = C(0xc8202b), BLUE = C(0x2d5fb8), YEL = C(0xf0c020), DGREEN = C(0x1f4a2c), WOODC = C(0x8a6a44), STEEL = C(0xb8bcc2), DARK = C(0x1a1a1c), POST = C(0x3a2a1c);
    const box = new T.BoxGeometry(1, 1, 1), sph = new T.SphereGeometry(1, 12, 8), cyl8 = new T.CylinderGeometry(1, 1, 1, 8), cyl16 = new T.CylinderGeometry(1, 1, 1, 16);
    const fur = U.Buf(), sig = U.Buf(), poles = U.Buf(), cups = U.Buf();
    const yawOf = (dx, dy) => Math.atan2(dy, dx);          // map heading -> rotation.y (local +X along the heading)

    // ---------- tee signs: one canvas atlas, 6 x 3 cells ----------
    const CW = 256, CH = 160, atlas = U.canvasTex(CW * 6, CH * 3, (g) => {
      for (const h of D.holes) {
        const i = h.n - 1, ox = (i % 6) * CW, oy = (i / 6 | 0) * CH;
        g.fillStyle = '#1f4a2c'; g.fillRect(ox, oy, CW, CH); g.strokeStyle = '#f2ead6'; g.lineWidth = 5; g.strokeRect(ox + 6, oy + 6, CW - 12, CH - 12);
        g.fillStyle = '#f2ead6'; g.textBaseline = 'alphabetic'; g.font = 'bold 26px ' + U.TEXT_FONT; g.fillText('HOLE', ox + 18, oy + 40);
        g.font = 'bold 74px ' + U.SIGN_FONT; g.fillText(String(h.n), ox + 16, oy + 108); g.font = 'bold 26px ' + U.TEXT_FONT; g.fillText('PAR ' + h.par, ox + 18, oy + 140); g.fillText(h.yards + ' YDS', ox + 92, oy + 140);
        // the hole drawn to fit the right half: tee dot, centre line, green
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of h.path.concat(h.green.poly)) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
        const bx = ox + 150, by = oy + 18, bw = 92, bh = 124, sc = Math.min(bw / (x1 - x0 || 1), bh / (y1 - y0 || 1)), mx = bx + (bw - (x1 - x0) * sc) / 2, my = by + (bh - (y1 - y0) * sc) / 2, P = (p) => [mx + (p[0] - x0) * sc, my + (y1 - p[1]) * sc];
        g.strokeStyle = '#6aa838'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); h.path.forEach((p, k) => { const q = P(p); if (k) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.stroke();
        g.fillStyle = '#9ad25a'; g.beginPath(); h.green.poly.forEach((p, k) => { const q = P(p); if (k) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); g.fill();
        const tq = P(h.tee); g.fillStyle = '#f2ead6'; g.beginPath(); g.arc(tq[0], tq[1], 5, 0, PI * 2); g.fill(); const pq = P(h.pin); g.fillStyle = '#c8202b'; g.fillRect(pq[0] - 1.5, pq[1] - 12, 3, 12); g.fillRect(pq[0], pq[1] - 12, 8, 5);
      }
    });
    const signQuad = (n, cx, cy, cz, yaw, w, hgt) => {      // the board's face, facing the heading `yaw` (map), textured from the atlas
      const i = n - 1, u0 = (i % 6) / 6, u1 = u0 + 1 / 6, v1 = 1 - (i / 6 | 0) / 3, v0 = v1 - 1 / 3, fx = Math.cos(yaw), fz = -Math.sin(yaw), rx = fz, rz = -fx, hw = w / 2, hh = hgt / 2, b = sig, k = b.pos.length / 3;
      b.pos.push(cx - rx * hw, cy - hh, cz - rz * hw, cx + rx * hw, cy - hh, cz + rz * hw, cx + rx * hw, cy + hh, cz + rz * hw, cx - rx * hw, cy + hh, cz - rz * hw);
      for (let q = 0; q < 4; q++) b.nor.push(fx, 0, fz); b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1); b.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };

    // ---------- per hole: tees, sign, washer, bench, yardage, the pin's cup and pole ----------
    const FL = [];       // flag records for the cloth: { n, x, y, z }
    for (const h of D.holes) {
      const t = h.tee, p1 = h.path.length > 1 ? h.path[1] : h.pin, L0 = hyp(p1[0] - t[0], p1[1] - t[1]) || 1, dx = (p1[0] - t[0]) / L0, dy = (p1[1] - t[1]) / L0, lx = -dy, ly = dx, yaw = yawOf(dx, dy);
      const marker = (x, y, col) => { const z = hAt(x, y); geoInto(fur, cyl16, col, x, z + 0.03, -y, 0, 0, 0, 0.055, 0.06, 0.055); geoInto(fur, sph, col, x, z + 0.11, -y, 0, 0, 0, 0.085, 0.075, 0.085); };
      for (const [f, col] of [[1, WHITE], [-14, BLUE], [22, RED]]) {      // white at the tee; blue back, red forward where the tee box reaches
        const cx = t[0] + dx * f, cy = t[1] + dy * f; if (f !== 1 && sAt(cx, cy) !== 'tee') continue;
        for (const sd of [-1, 1]) marker(cx + lx * sd * 2.6, cy + ly * sd * 2.6, col);
      }
      // the sign: behind the tee to the right, facing the golfer on the tee (its face toward the tee)
      { const sx = t[0] - dx * 3.8 - lx * 3.4, sy = t[1] - dy * 3.8 - ly * 3.4, z = hAt(sx, sy), fy = yawOf(t[0] - sx, t[1] - sy) ;
        for (const o of [-0.32, 0.32]) geoInto(fur, box, POST, sx - Math.sin(fy) * o, z + 0.55, -(sy + Math.cos(fy) * o), 0, fy, 0, 0.07, 1.1, 0.07);
        geoInto(fur, box, DGREEN, sx, z + 1.15, -sy, 0, fy, 0, 0.05, 0.5, 0.78);
        signQuad(h.n, sx + Math.cos(fy) * 0.03, z + 1.15, -(sy + Math.sin(fy) * 0.03), fy, 0.72, 0.45);
      }
      // ball washer and bench on the left
      { const wx = t[0] - dx * 3.2 + lx * 3.6, wy = t[1] - dy * 3.2 + ly * 3.6, z = hAt(wx, wy); geoInto(fur, cyl8, DGREEN, wx, z + 0.45, -wy, 0, 0, 0, 0.035, 0.9, 0.035); geoInto(fur, box, DGREEN, wx, z + 0.98, -wy, 0, yaw, 0, 0.16, 0.2, 0.1); geoInto(fur, cyl8, STEEL, wx, z + 1.12, -wy, 0, 0, 0, 0.012, 0.1, 0.012); geoInto(fur, sph, C(0x202020), wx, z + 1.17, -wy, 0, 0, 0, 0.025, 0.025, 0.025);
        const bx = t[0] - dx * 5.5 + lx * 4.4, by = t[1] - dy * 5.5 + ly * 4.4, bz = hAt(bx, by), byaw = yaw + PI / 2;
        for (const o of [-0.7, 0.7]) geoInto(fur, box, DARK, bx + dx * o, bz + 0.22, -(by + dy * o), 0, byaw, 0, 0.42, 0.44, 0.05);
        for (const k of [0, 1, 2]) geoInto(fur, box, WOODC, bx - lx * (0.12 - k * 0.12), bz + 0.46, -(by - ly * (0.12 - k * 0.12)), 0, byaw, 0, 0.1, 0.035, 1.7);
        for (const k of [0, 1]) geoInto(fur, box, WOODC, bx - lx * 0.24, bz + 0.62 + k * 0.14, -(by - ly * 0.24), 0, byaw, 0, 0.03, 0.1, 1.7);
      }
      // yardage plates on the centre line (to the green's centre) and posts at the fairway's edge
      const P = h.path, tot = plen(P), gc = h.green.c, endD = hyp(gc[0] - P[P.length - 1][0], gc[1] - P[P.length - 1][1]);
      for (const [yd, col] of [[100, RED], [150, WHITE], [200, BLUE]]) {
        const s = tot + endD - yd / YD; if (s < 25 || s > tot) continue;
        const q = pointAt(P, s), z = hAt(q[0], q[1]); geoInto(fur, cyl16, col, q[0], z + 0.012, -q[1], 0, 0, 0, 0.2, 0.03, 0.2);
        const nx = -q[3], ny = q[2]; let e = 0; while (e < 34 && sAt(q[0] + nx * e, q[1] + ny * e) === 'fairway') e += 1;
        const ex = q[0] + nx * (e + 1.2), ey = q[1] + ny * (e + 1.2), ez = hAt(ex, ey); if (sAt(ex, ey) === 'water' || sAt(ex, ey) === 'oob') continue;
        DR.info.posts.push([ex, ey, yd, h.n]); geoInto(fur, box, col, ex, ez + 0.32, -ey, 0, 0, 0, 0.1, 0.64, 0.1); geoInto(fur, box, col === WHITE ? DARK : WHITE, ex, ez + 0.66, -ey, 0, 0, 0, 0.12, 0.05, 0.12);
      }
      // the cup and the pole
      { const x = h.pin[0], y = h.pin[1], z = hAt(x, y); const ring = new T.RingGeometry(0.054, 0.066, 20); ring.rotateX(-PI / 2); geoInto(cups, ring, WHITE, x, z + 0.006, -y); ring.dispose(); const disc = new T.CircleGeometry(0.054, 20); disc.rotateX(-PI / 2); geoInto(cups, disc, C(0x0b0b0b), x, z + 0.007, -y); disc.dispose();
        const v0 = poles.pos.length / 3; geoInto(poles, cyl8, WHITE, x, z + 1.16, -y, 0, 0, 0, 0.012, 2.3, 0.012); geoInto(poles, cyl8, C(0xd0d2d6), x, z + 0.03, -y, 0, 0, 0, 0.016, 0.06, 0.016); geoInto(poles, sph, WHITE, x, z + 2.32, -y, 0, 0, 0, 0.02, 0.02, 0.02);
        FL.push({ n: h.n, x, y: z + 2.3, z: -y, p0: v0, p1: poles.pos.length / 3 }); }
    }
    // ---------- rakes: one across the lip of every bunker (bunkers = 4-connected clusters of bunker cells in the raster) ----------
    let nb = 0; {
      const r = G.rect, NX = Math.round(r.x1 - r.x0), NY = Math.round(r.y1 - r.y0), bk = new Uint8Array(NX * NY), seen = new Uint8Array(NX * NY), stack = new Int32Array(NX * NY);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) bk[j * NX + i] = sAt(r.x0 + i + 0.5, r.y0 + j + 0.5) === 'bunker' ? 1 : 0;
      for (let s0 = 0; s0 < NX * NY; s0++) {
        if (!bk[s0] || seen[s0]) continue; let sp = 0, n = 0, cx = 0, cy = 0, edge = -1, ed = -1; stack[sp++] = s0; seen[s0] = 1;
        while (sp) { const k = stack[--sp], i = k % NX, j = k / NX | 0; n++; cx += i; cy += j;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue; const q = jj * NX + ii; if (!bk[q]) { const sc = (i * 7 + j * 13) % 97; if (sc > ed) { ed = sc; edge = k * 4 + (di === 1 ? 0 : di === -1 ? 1 : dj === 1 ? 2 : 3); } continue; } if (!seen[q]) { seen[q] = 1; stack[sp++] = q; } } }
        if (n < 8 || edge < 0) continue; nb++; DR.info.rakes.push([r.x0 + (edge >> 2) % NX + 0.5, r.y0 + ((edge >> 2) / NX | 0) + 0.5]);
        const k = edge >> 2, dir = edge & 3, i = k % NX, j = k / NX | 0, ox = [1, -1, 0, 0][dir], oy = [0, 0, 1, -1][dir];
        const ex = r.x0 + i + 0.5 + ox * 0.5, ey = r.y0 + j + 0.5 + oy * 0.5, hx = ex - ox * 0.55, hy = ey - oy * 0.55, a = yawOf(ox, oy), z = hAt(hx, hy);
        geoInto(fur, box, C(0x2a2a2a), hx, z + 0.03, -hy, 0, a + PI / 2, 0, 0.05, 0.05, 0.62);                                    // the head, in the sand
        for (let tq = -4; tq <= 4; tq++) geoInto(fur, box, C(0x2a2a2a), hx - ox * 0.04 + Math.cos(a + PI / 2) * tq * 0.07, z + 0.01, -(hy - oy * 0.04 + Math.sin(a + PI / 2) * tq * 0.07), 0, a, 0, 0.06, 0.02, 0.012);
        const mx = hx + ox * 0.8, my = hy + oy * 0.8, z2 = (hAt(mx, my) + z) / 2; geoInto(fur, cyl8, C(0xd9c48a), mx, z2 + 0.05, -my, 0, a, PI / 2, 0.015, 1.6, 0.015);      // the handle over the lip
      }
    }
    // ---------- the meshes ----------
    const mk = (b, mat, name, shadow) => { const m = new T.Mesh(U.bufGeo(b), mat); m.name = name; m.castShadow = !!shadow; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m); return m; };
    const furM = mk(fur, new T.MeshLambertMaterial({ vertexColors: true }), 'golf:furniture', true);
    const sigM = mk(sig, new T.MeshLambertMaterial({ map: atlas }), 'golf:signs', false);
    const poleM = mk(poles, new T.MeshLambertMaterial({ vertexColors: true }), 'golf:poles', true);
    const cupM = mk(cups, new T.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 'golf:cups', false);
    // ---------- the cloths: 9 x 4 vertices each; the vertex shader places and waves them ----------
    const FNX = 9, FNY = 4, flagTex = U.canvasTex(1024, 128, (g) => {
      for (let i = 0; i < 18; i++) { const cx = (i % 9) * 112, cy = (i / 9 | 0) * 64; g.fillStyle = i < 9 ? '#c8202b' : '#f0c020'; g.fillRect(cx, cy, 112, 64); g.fillStyle = i < 9 ? '#f6f2e8' : '#141414'; g.font = 'bold 44px ' + U.TEXT_FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), cx + 56, cy + 34); }
    });
    const nF = FL.length, nv = nF * FNX * FNY, fpos = new Float32Array(nv * 3), fbase = new Float32Array(nv * 3), fuv = new Float32Array(nv * 2), uv = new Float32Array(nv * 2), fidx = [];
    FL.forEach((f, k) => {
      const i = f.n - 1, u0 = (i % 9) * 112 / 1024, v0 = 1 - (i / 9 | 0) * 64 / 128, du = 112 / 1024, dv = 64 / 128; f.v0 = k * FNX * FNY;
      for (let b = 0; b < FNY; b++) for (let a = 0; a < FNX; a++) { const q = f.v0 + b * FNX + a; fpos[3 * q] = fbase[3 * q] = f.x; fpos[3 * q + 1] = fbase[3 * q + 1] = f.y; fpos[3 * q + 2] = fbase[3 * q + 2] = f.z; fuv[2 * q] = a / (FNX - 1); fuv[2 * q + 1] = b / (FNY - 1); uv[2 * q] = u0 + du * a / (FNX - 1); uv[2 * q + 1] = v0 - dv * b / (FNY - 1); }
      for (let b = 0; b < FNY - 1; b++) for (let a = 0; a < FNX - 1; a++) { const q = f.v0 + b * FNX + a; fidx.push(q, q + FNX, q + 1, q + 1, q + FNX, q + FNX + 1); }
    });
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(fpos, 3)); fg.setAttribute('normal', new T.BufferAttribute(new Float32Array(nv * 3).fill(0.5), 3)); fg.setAttribute('fbase', new T.BufferAttribute(fbase, 3)); fg.setAttribute('fuv', new T.BufferAttribute(fuv, 2)); fg.setAttribute('uv', new T.BufferAttribute(uv, 2)); fg.setIndex(fidx);
    const uni = { uT: { value: 0 }, uWind: { value: new T.Vector3(1, 0.5, 0) } };
    const clothMat = new T.MeshLambertMaterial({ map: flagTex, side: T.DoubleSide });
    clothMat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = uni.uT; sh.uniforms.uWind = uni.uWind;
      sh.vertexShader = 'attribute vec3 fbase;\nattribute vec2 fuv;\nuniform float uT;\nuniform vec3 uWind;\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `float fs = clamp(uWind.y, 0.0, 1.0), fph = fbase.x * 0.37 + fbase.z * 0.11;
  vec3 fdir = normalize(vec3(uWind.x, 0.0, uWind.z) + vec3(1e-4, 0.0, 0.0));
  vec3 falong = normalize(mix(vec3(0.0, -1.0, 0.0) + fdir * 0.25, fdir + vec3(0.0, -0.08, 0.0), 0.2 + 0.8 * fs));
  vec3 fside = normalize(cross(falong, vec3(0.0, 1.0, 0.0)) + vec3(0.0, 0.0, 1e-4));
  float fu = fuv.x, fw = (sin(fu * 7.0 - uT * (4.0 + 7.0 * fs) + fph) * (0.035 + 0.075 * fs) + sin(fu * 13.0 - uT * 10.0 + fph * 2.0) * 0.012 * (0.4 + fs)) * fu;
  float fdw = cos(fu * 7.0 - uT * (4.0 + 7.0 * fs) + fph) * 7.0 * (0.035 + 0.075 * fs) * fu;
  vec3 fP = fbase - vec3(0.0, fuv.y * 0.36, 0.0) + falong * (fu * 0.55) + fside * fw;
  vec3 objectNormal = normalize(fside - falong * fdw * 0.55);`)
        .replace('#include <begin_vertex>', 'vec3 transformed = fP;');
    };
    const cloth = new T.Mesh(fg, clothMat); cloth.name = 'golf:flags'; cloth.frustumCulled = false; cloth.visible = false; scene.add(cloth);
    // hide / show one hole's flag (pole and cloth) by sinking its vertices
    const hidden = {};
    DR.flag = (n, visible) => {
      const f = FL.find((q) => q.n === n); if (!f || !!hidden[n] === !visible) return; hidden[n] = !visible; const d = visible ? 1000 : -1000;
      const pa = poleM.geometry.attributes.position; for (let k = f.p0; k < f.p1; k++) pa.array[3 * k + 1] += d; pa.needsUpdate = true;
      const fb = fg.attributes.fbase; for (let k = f.v0; k < f.v0 + FNX * FNY; k++) fb.array[3 * k + 1] += d; fb.needsUpdate = true;
    };
    // per frame: the wind into the shader, shown near the course
    const all = [furM, sigM, poleM, cupM, cloth], R = G.rect; let on = false;
    W.animated.push((t, dt, cam) => {
      const cx = cam.position.x, cz = cam.position.z, d = hyp(cx - Math.max(R.x0, Math.min(R.x1, cx)), -cz - Math.max(R.y0, Math.min(R.y1, -cz))), want = d < 1500;
      if (want !== on) { on = want; for (const m of all) m.visible = on; }
      if (!on) return;
      uni.uT.value = t; const st = B.golf && B.golf.state, w = st && st.on ? st.wind : null, spd = w ? w.spd : 3.2, dir = w ? w.dir : 0.6;
      uni.uWind.value.set(Math.cos(dir), Math.min(1, spd / 9), -Math.sin(dir));
    });
    let tris = 0; for (const m of all) tris += m.geometry.index.count / 3; DR.info.tris = Math.round(tris); DR.info.bunkers = nb; DR.ready = true;
    for (const g of [box, sph, cyl8, cyl16]) g.dispose();
  }
  const poll = setInterval(() => { if (!(B.golfWorld && B.golfWorld.ready && B.game && B.game.scene && B.game.world && B.game.world.animated && B.util)) return; clearInterval(poll); try { build(); } catch (e) { console.error('golf dress', e); } }, 200);
})();
