/* Bloomfield Drift — the golfer: a procedural, articulated person for the player and the AI golfers at Phil Harris (BD.golfer).
   What this file adds: BD.golfer.make(look) builds one golfer as a single SkinnedMesh (one draw call, shadows included): every body
   part (hips, polo shirt with collar, head with cap / visor / hair, arms with short sleeves and a glove on the lead hand, trousers,
   shoes, the club: grip, shaft and a driver / iron / putter head, and a stand bag with club heads) is a primitive rigidly bound to
   one of 21 bones, so the parts stay crisp while the whole person costs one draw. The bones are posed every frame by this file's own
   solver (no animation clips): forward kinematics for the hips, the bent and twisting spine and the head, analytic two-bone IK for
   the arms (to the hands on the grip, or swinging at the sides) and the legs (to planted or stepping feet). Motions:
   - WALK and RUN: a gait cycle from the speed (walk to 2.4 m/s, a run above it: longer stride, knee lift, forward lean, bent arms
     pumping), hip sway, counter-twisting shoulders, a bob, the bag on the back; IDLE breathes.
   - THE SWING, driven by the 3-click meter (act.golf.back follows the meter, act.golf.t counts from the accuracy click): ADDRESS (the
     stance from the club: width, spine angle, distance to the ball, a waggle), BACKSWING (the hands travel a circle in the swing plane
     through the ball, the wrists hinge, the shoulders turn up to 90 degrees and the hips half that, all proportional to the power),
     TOP, DOWNSWING (accelerating, hips first, the wrists hold their lag and release into IMPACT exactly at act.golf.down seconds),
     FOLLOW-THROUGH and FINISH (chest to the target, the head comes up, the trail heel lifts, the wrists re-hinge). CHIP: a narrow
     stance, little wrist and body; PUTT: bent over, a shoulder-rocked pendulum with quiet wrists and a symmetric stroke.
   The bag is set down beside the golfer while it plays a shot and slung on the back again when it walks.
   Frame: the golfer's group has +X forward, +Y up, +Z right, origin between the feet on the ground (callers set group.position and
   group.rotation.y = heading, as player.js does). A right-hander: the target is on the left (-Z).
   Public: BD.golfer = { make(look) -> golfer, stanceOffset(clubId, kind, height) (metres from the ball to the golfer's origin along
   the facing direction; face aim - 90 deg), kindFor(clubId, distance m, putt) ('full' | 'chip' | 'putt'), downTime(kind) (seconds
   from the accuracy click to impact), CLUB_LEN, LOOKS (the player and three AI looks) }.
   golfer = { group, mesh, look, bag (true: carries its bag), update(dt, act) where act = { speed (m/s), golf: null | { kind, club, back (0..1.1 the meter),
   t (s since the accuracy click, < 0 before it), down } }, setShadow(bool) }. No per-frame allocations. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {});
  if (!T) return;
  const PI = Math.PI, DEG = PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lin = (hex) => new T.Color(hex).convertSRGBToLinear();

  // club lengths (m, playing length) and stances. KIND: w = half stance width, bend = spine angle (rad), px / py = the pelvis, rA = the
  // swing-circle radius of the hands, back = full backswing angle of the hands, cock = full wrist hinge, turn = shoulder turn per swing
  // angle, fin = finish angle (full) or ratio to the backswing (chip, putt), down = downswing seconds (accuracy click to impact)
  const CLUB_LEN = { Dr: 1.14, '3W': 1.08, Hy: 1.0, '4i': 0.975, '5i': 0.96, '6i': 0.95, '7i': 0.935, '8i': 0.925, '9i': 0.91, PW: 0.9, SW: 0.89, LW: 0.885, Pt: 0.86 };
  const KIND = {
    full: { w: 0.21, bend: 0.56, px: -0.1, py: 0.935, rA: 0.52, back: 138 * DEG, cock: 95 * DEG, turn: 0.64, fin: 150 * DEG, down: 0.26, shift: 0.07, heel: 1 },
    chip: { w: 0.12, bend: 0.62, px: -0.08, py: 0.925, rA: 0.5, back: 78 * DEG, cock: 42 * DEG, turn: 0.42, fin: 0.85, down: 0.32, shift: 0.025, heel: 0 },
    putt: { w: 0.14, bend: 0.84, px: -0.06, py: 0.915, rA: 0.42, back: 30 * DEG, cock: 0, turn: 0.1, fin: 1.05, down: 0.4, shift: 0, heel: 0 },
  };
  const LEN = { th: 0.45, sh: 0.44, ua: 0.29, fa: 0.27 }, HIPW = 0.1, SHW = 0.19, BALLH = 0.03;
  const BN = { root: 0, pelvis: 1, chest: 2, head: 3, uaL: 4, faL: 5, hL: 6, uaR: 7, faR: 8, hR: 9, thL: 10, shL: 11, ftL: 12, thR: 13, shR: 14, ftR: 15, club: 16, hdW: 17, hdI: 18, hdP: 19, bag: 20 }, NB = 21;
  const headKind = (id) => (id === 'Pt' ? BN.hdP : id === 'Dr' || id === '3W' || id === 'Hy' ? BN.hdW : BN.hdI);
  const LOOKS = [
    { name: 'Happy G', shirt: 0xf6ead3, pants: 0x2a2c33, skin: 0xc98f68, hat: 'cap', hatC: 0xc8202b, hair: 0x3a2618, shoe: 0x1b1a1c, sole: 0xe8e4da, glove: 0xf4f4f0, bag: 0x3a2a1c, bag2: 0xc8a060, h: 1 },
    { name: 'Dale', shirt: 0x23395d, pants: 0xc8b89a, skin: 0xe2b08c, hat: 'visor', hatC: 0xf2f2ee, hair: 0x6b5a48, shoe: 0xf0eeea, sole: 0x2a2a2a, glove: 0xf4f4f0, bag: 0x1d2a44, bag2: 0xd8d8d8, h: 1.03 },
    { name: 'Marcy', shirt: 0x2f7a4a, pants: 0xf0eee6, skin: 0x8d5a3b, hat: 'pony', hatC: 0x2f7a4a, hair: 0x1e130c, shoe: 0xf0eeea, sole: 0x3a3a3a, glove: 0xf4f4f0, bag: 0xe8e4dc, bag2: 0x2f7a4a, h: 0.95 },
    { name: 'Gene', shirt: 0x7a1f2b, pants: 0x3c4048, skin: 0xd8a07a, hat: 'cap', hatC: 0xf0f0ea, hair: 0xb8b2a8, shoe: 0x2a1c14, sole: 0x111111, glove: 0xf4f4f0, bag: 0x101418, bag2: 0x7a1f2b, h: 1.0 },
  ];

  // ------------------------------------------------------------------ geometry: primitives rigidly bound to bones, merged into one skinned geometry
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _s = new T.Vector3(), _t = new T.Vector3();
  function Builder() { this.pos = []; this.nor = []; this.col = []; this.si = []; this.sw = []; this.idx = []; }
  Builder.prototype.add = function (geo, bone, hex, x, y, z, rx, ry, rz, sx, sy, sz) {
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); _t.set(x || 0, y || 0, z || 0); _s.set(sx || 1, sy || 1, sz || 1); _m.compose(_t, _q, _s);
    const g = geo.clone(); g.applyMatrix4(_m); const p = g.attributes.position, n = g.attributes.normal, c = lin(hex), v0 = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); this.col.push(c.r, c.g, c.b); this.si.push(bone, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(v0 + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.idx.push(v0 + i);
    g.dispose();
  };
  Builder.prototype.geometry = function () {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3)); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 2.6); return g;
  };
  const GEO = {};
  function prims() {
    if (GEO.sph) return GEO;
    GEO.sph = new T.SphereGeometry(1, 14, 10); GEO.sphLo = new T.SphereGeometry(1, 9, 7); GEO.hemi = new T.SphereGeometry(1, 14, 8, 0, PI * 2, 0, PI / 2);
    GEO.cyl = (r0, r1, h, n) => new T.CylinderGeometry(r0, r1, h, n || 12); GEO.box = new T.BoxGeometry(1, 1, 1); GEO.torus = new T.TorusGeometry(1, 0.28, 6, 16);
    return GEO;
  }
  function body(look) {
    const G = prims(), b = new Builder(), cyl = (bone, hex, r0, r1, y0, y1, n, x, z, sx, sz) => { const g = G.cyl(r1, r0, y1 - y0, n); b.add(g, bone, hex, x || 0, (y0 + y1) / 2, z || 0, 0, 0, 0, sx || 1, 1, sz || 1); g.dispose(); };
    const L = look;
    // hips (pelvis bone: origin at the hip centre, +X forward)
    cyl(BN.pelvis, L.pants, 0.17, 0.165, -0.1, 0.1, 14, 0, 0, 0.74, 1.1);
    cyl(BN.pelvis, 0x1d1b1a, 0.172, 0.17, 0.06, 0.11, 14, 0, 0, 0.75, 1.11);                    // belt
    b.add(G.box, BN.pelvis, 0xc9b27a, 0.128, 0.085, 0, 0, 0, 0, 0.012, 0.035, 0.05);              // buckle
    // torso (chest bone: origin at the spine base, the polo shirt up to the collar)
    cyl(BN.chest, L.shirt, 0.165, 0.2, 0.0, 0.36, 16, 0, 0, 0.66, 1);
    cyl(BN.chest, L.shirt, 0.2, 0.15, 0.36, 0.47, 16, 0, 0, 0.66, 1);
    for (const sd of [-1, 1]) b.add(G.sph, BN.chest, L.shirt, 0, 0.43, sd * SHW, 0, 0, 0, 0.075, 0.07, 0.08);
    b.add(G.torus, BN.chest, L.shirt, 0.005, 0.475, 0, PI / 2, 0, 0, 0.07, 0.065, 0.06);            // collar
    b.add(G.box, BN.chest, L.shirt, 0.112, 0.4, 0, 0, 0, 0.2, 0.01, 0.1, 0.035);                     // placket
    cyl(BN.chest, L.skin, 0.048, 0.045, 0.45, 0.54, 10);                                             // neck
    // head (head bone at the top of the neck)
    b.add(G.sph, BN.head, L.skin, 0.01, 0.1, 0, 0, 0, 0, 0.1, 0.118, 0.092);
    b.add(G.sph, BN.head, L.skin, 0.09, 0.085, 0, 0, 0, 0, 0.022, 0.026, 0.018);                     // nose
    for (const sd of [-1, 1]) { b.add(G.sphLo, BN.head, L.skin, 0.0, 0.1, sd * 0.09, 0, 0, 0, 0.018, 0.028, 0.012); b.add(G.sphLo, BN.head, 0x16120f, 0.085, 0.125, sd * 0.034, 0, 0, 0, 0.008, 0.009, 0.012); }
    b.add(G.hemi, BN.head, L.hair, -0.012, 0.105, 0, 0, 0, 0.35, 0.104, 0.11, 0.096);                // hair
    if (L.hat === 'cap') { b.add(G.hemi, BN.head, L.hatC, 0.0, 0.135, 0, 0, 0, 0.12, 0.108, 0.085, 0.1); const br = G.cyl(0.07, 0.07, 0.012, 14); b.add(br, BN.head, L.hatC, 0.1, 0.14, 0, 0, 0, -0.12, 1.25, 1, 1.15); br.dispose(); }
    else if (L.hat === 'visor') { const bd = G.cyl(0.104, 0.104, 0.03, 16, 0); b.add(bd, BN.head, L.hatC, 0.006, 0.165, 0, 0, 0, 0.1, 1.02, 1, 0.98); bd.dispose(); const br = G.cyl(0.065, 0.065, 0.01, 14); b.add(br, BN.head, L.hatC, 0.1, 0.158, 0, 0, 0, -0.14, 1.3, 1, 1.2); br.dispose(); }
    else if (L.hat === 'pony') { b.add(G.sph, BN.head, L.hair, -0.12, 0.1, 0, 0, 0, 0.5, 0.035, 0.08, 0.035); b.add(G.sphLo, BN.head, L.hatC, -0.095, 0.135, 0, 0, 0, 0, 0.018, 0.018, 0.022); }
    // arms: upper (sleeve then skin), forearm, hand (lead = left wears the glove)
    for (const [ua, fa, h, glove] of [[BN.uaL, BN.faL, BN.hL, true], [BN.uaR, BN.faR, BN.hR, false]]) {
      cyl(ua, L.shirt, 0.064, 0.056, -0.02, 0.16, 12); cyl(ua, L.skin, 0.045, 0.04, 0.12, LEN.ua, 10); b.add(G.sphLo, ua, L.skin, 0, LEN.ua, 0, 0, 0, 0, 0.04, 0.04, 0.04);
      cyl(fa, L.skin, 0.041, 0.033, 0, LEN.fa, 10);
      b.add(G.sph, h, glove ? L.glove : L.skin, 0, 0.045, 0, 0, 0, 0, 0.036, 0.055, 0.042); b.add(G.sphLo, h, glove ? L.glove : L.skin, 0.01, 0.06, 0.03, 0, 0, 0, 0.018, 0.03, 0.018);
    }
    // legs: thigh, shin (trousers), shoes (foot bone at the ankle, +X toe)
    for (const [th, sh, ft] of [[BN.thL, BN.shL, BN.ftL], [BN.thR, BN.shR, BN.ftR]]) {
      cyl(th, L.pants, 0.088, 0.066, -0.02, LEN.th, 12); b.add(G.sphLo, th, L.pants, 0, LEN.th, 0, 0, 0, 0, 0.064, 0.064, 0.064);
      cyl(sh, L.pants, 0.064, 0.056, 0, LEN.sh - 0.02, 12);
      b.add(G.box, ft, L.shoe, 0.045, -0.045, 0, 0, 0, 0, 0.2, 0.065, 0.098); b.add(G.sph, ft, L.shoe, 0.14, -0.05, 0, 0, 0, 0, 0.07, 0.035, 0.05);
      b.add(G.box, ft, L.sole, 0.06, -0.08, 0, 0, 0, 0, 0.27, 0.014, 0.1);
    }
    // the club: grip and shaft along the club bone's +Y (a unit shaft, scaled to the club's length); three heads on their own bones
    // (head frame: +Y up the shaft, +Z the face normal, -X the toe)
    cyl(BN.club, 0x141414, 0.0125, 0.01, -0.03, 0.26, 8); cyl(BN.club, 0xb8bcc2, 0.0062, 0.0042, 0.26, 1.0, 6);
    b.add(G.sph, BN.hdW, 0x1a1a1c, -0.055, -0.012, -0.045, 0, 0, 0, 0.062, 0.03, 0.05); b.add(G.box, BN.hdW, 0x9a9da2, -0.055, -0.04, -0.04, 0, 0, 0, 0.1, 0.006, 0.07);
    b.add(G.box, BN.hdI, 0xc9ccd0, -0.04, -0.012, -0.006, 0, 0, 0, 0.085, 0.046, 0.012); b.add(G.box, BN.hdI, 0xa0a4aa, -0.042, -0.03, -0.012, 0, 0, 0, 0.088, 0.01, 0.022);
    b.add(G.box, BN.hdP, 0x2a2c30, -0.05, -0.012, -0.01, 0, 0, 0, 0.105, 0.022, 0.028); b.add(G.box, BN.hdP, 0xd0d2d6, -0.05, -0.006, 0.006, 0, 0, 0, 0.09, 0.012, 0.004);
    // the stand bag (bag bone at its foot, +Y up the bag): body, collar, strap, the club heads poking out, two stand legs
    cyl(BN.bag, L.bag, 0.1, 0.11, 0, 0.82, 14); cyl(BN.bag, L.bag2, 0.118, 0.118, 0.7, 0.8, 14); cyl(BN.bag, L.bag2, 0.106, 0.104, 0.05, 0.14, 14);
    b.add(G.box, BN.bag, 0x16130f, 0.105, 0.42, 0, 0, 0, 0, 0.02, 0.5, 0.05); b.add(G.box, BN.bag, L.bag2, 0.11, 0.38, 0, 0, 0, 0, 0.03, 0.18, 0.08);
    for (let k = 0; k < 7; k++) { const a = k / 7 * PI * 2, r = 0.06, x = Math.cos(a) * r, z = Math.sin(a) * r, wood = k < 3; cyl(BN.bag, 0xb8bcc2, 0.005, 0.005, 0.78, 0.96 + (k % 3) * 0.03, 5, x, z); b.add(wood ? G.sphLo : G.box, BN.bag, wood ? 0x1a1a1c : 0xc0c4c8, x, 0.99 + (k % 3) * 0.03, z, 0, 0, 0, wood ? 0.04 : 0.05, wood ? 0.03 : 0.035, wood ? 0.035 : 0.012); }
    for (const sd of [-1, 1]) cyl(BN.bag, 0x9a9da2, 0.006, 0.006, 0.1, 0.72, 5, -0.12, sd * 0.06);
    return b.geometry();
  }

  // ------------------------------------------------------------------ the pose (golfer-local targets) and the solver
  function Pose() {
    this.pel = new T.Vector3(); this.pyaw = 0; this.bend = 0; this.twist = 0; this.hyaw = 0; this.hpitch = 0;
    this.hL = new T.Vector3(); this.hR = new T.Vector3(); this.apole = new T.Vector3(); this.fL = new T.Vector3(); this.fR = new T.Vector3();
    this.fpL = 0; this.fpR = 0; this.fyL = 0; this.fyR = 0; this.kpole = new T.Vector3(1, 0.2, 0);
  }
  function mixPose(o, a, b, t) {
    o.pel.lerpVectors(a.pel, b.pel, t); o.pyaw = lerp(a.pyaw, b.pyaw, t); o.bend = lerp(a.bend, b.bend, t); o.twist = lerp(a.twist, b.twist, t); o.hyaw = lerp(a.hyaw, b.hyaw, t); o.hpitch = lerp(a.hpitch, b.hpitch, t);
    o.hL.lerpVectors(a.hL, b.hL, t); o.hR.lerpVectors(a.hR, b.hR, t); o.apole.lerpVectors(a.apole, b.apole, t); o.fL.lerpVectors(a.fL, b.fL, t); o.fR.lerpVectors(a.fR, b.fR, t);
    o.fpL = lerp(a.fpL, b.fpL, t); o.fpR = lerp(a.fpR, b.fpR, t); o.fyL = lerp(a.fyL, b.fyL, t); o.fyR = lerp(a.fyR, b.fyR, t); o.kpole.lerpVectors(a.kpole, b.kpole, t);
  }
  const UP = new T.Vector3(0, 1, 0), AY = new T.Vector3(0, 1, 0), AZ = new T.Vector3(0, 0, 1), AX = new T.Vector3(1, 0, 0);
  const _d = new T.Vector3(), _p = new T.Vector3(), _v = new T.Vector3(), _w = new T.Vector3(), _qa = new T.Quaternion(), _qb = new T.Quaternion(), _mb = new T.Matrix4();
  function ik(A, Tg, l1, l2, pole, mid, end) {        // analytic two-bone IK: joint `mid` bends toward `pole`; `end` = the reachable target
    _d.subVectors(Tg, A); let d = _d.length(); if (d < 1e-6) { _d.set(0, -1, 0); d = 1e-6; } else _d.divideScalar(d);
    d = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    _p.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_p.lengthSq() < 1e-8) _p.set(-_d.y, _d.x, 0); _p.normalize();
    mid.copy(A).addScaledVector(_d, a).addScaledVector(_p, h); end.copy(A).addScaledVector(_d, d);
  }
  function seg(bone, A, Bp) { bone.position.copy(A); _v.subVectors(Bp, A); const l = _v.length(); if (l > 1e-6) bone.quaternion.setFromUnitVectors(UP, _v.divideScalar(l)); bone.scale.set(1, 1, 1); }

  // the swing circle for a kind and club, in golfer-local metres for a golfer of height h: hub, unit vector hub -> ball (u), radius
  function circle(kind, club, h, out) {
    const k = KIND[kind] || KIND.full, by = k.py + 0.1, cb = Math.cos(k.bend), sb = Math.sin(k.bend);
    out.hx = k.px + 0.08 * cb + 0.4 * sb; out.hy = by - 0.08 * sb + 0.4 * cb;
    const L = (CLUB_LEN[club] || 0.93) / (h || 1), R = k.rA + L, dy = out.hy - BALLH;
    out.R = R; out.off = out.hx + Math.sqrt(Math.max(0.01, R * R - dy * dy)); return out;
  }
  const _c = { hx: 0, hy: 0, R: 0, off: 0 };
  function stanceOffset(club, kind, h) { circle(kind, club, h || 1, _c); return _c.off * (h || 1); }
  function kindFor(club, dist, putt) { if (putt || club === 'Pt') return 'putt'; const wood = club === 'Dr' || club === '3W' || club === 'Hy'; return !wood && dist < 42 ? 'chip' : 'full'; }
  const downTime = (kind) => (KIND[kind] || KIND.full).down;

  // ------------------------------------------------------------------ one golfer
  function make(look) {
    look = Object.assign({}, LOOKS[0], look || {});
    const geo = body(look), mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02, skinning: true });
    const group = new T.Group(), bones = [];
    for (let i = 0; i < NB; i++) { const bn = new T.Bone(); bones.push(bn); if (i) bones[0].add(bn); }
    const mesh = new T.SkinnedMesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = false;
    group.add(bones[0]); group.add(mesh); bones[0].updateMatrixWorld(true); mesh.bind(new T.Skeleton(bones));
    group.scale.setScalar(look.h || 1);
    const bn = (k) => bones[BN[k]];
    // state
    const st = { t: 0, ph: 0, sp: 0, s: 0, phi: 0, phiTop: 0, cTop: 0, kind: 'full', club: '7i', run: 0 };
    const PW = new Pose(), PG = new Pose(), P = new Pose(), cu = new T.Vector3(), cz = new T.Vector3(0, 0, 1), cd = new T.Vector3(), grip = new T.Vector3(), face = new T.Vector3();
    const base = new T.Vector3(), Qc = new T.Quaternion(), S = new T.Vector3(), E = new T.Vector3(), W = new T.Vector3(), M = new T.Vector3(), hp = new T.Vector3(), pole = new T.Vector3();
    const circ = { hx: 0, hy: 0, R: 0, off: 0 };
    let clubLen = 0.9, golfing = false, bagGround = false;

    function locomotion(dt) {      // PW: walk / run / idle
      const v = st.sp, run = st.run = lerp(st.run, v > 2.6 ? 1 : 0, Math.min(1, dt * 5)), k = clamp(v / 1.4, 0, 1);
      const f = v < 0.05 ? 0 : run > 0.5 ? 1.2 + 0.13 * v : 0.85 + 0.22 * v; st.ph += f * dt * PI * 2;
      const A = Math.min(run > 0.5 ? 0.46 : 0.36, v / Math.max(f, 0.5) / 4) * k, lift = (0.1 + 0.18 * run) * k, ph = st.ph;
      const breath = Math.sin(st.t * 1.7) * 0.012;
      PW.pel.set(0.02 * run, 0.945 - 0.06 * run + 0.022 * Math.cos(2 * ph) * k + breath * 0.3, 0); PW.pyaw = 0.14 * Math.sin(ph) * k; PW.bend = 0.04 + 0.2 * run + breath;
      PW.twist = -0.16 * Math.sin(ph) * k * (1 - 0.4 * run); PW.hyaw = -PW.twist * 0.7; PW.hpitch = 0.08 - 0.12 * run;
      for (let i = 0; i < 2; i++) {
        const q = ph + i * PI, sx = Math.sin(q), cx = Math.cos(q), z = i ? HIPW + 0.005 : -HIPW - 0.005, fo = i ? PW.fR : PW.fL;
        const up = lift * Math.max(0, cx) * (1 + 1.4 * run * Math.max(0, -sx));
        fo.set(A * sx + 0.03, 0.085 + up, z);
        if (i) { PW.fpR = 0.35 * sx * k - 0.5 * run * Math.max(0, cx) * Math.max(0, -sx); PW.fyR = -0.06; } else { PW.fpL = 0.35 * sx * k - 0.5 * run * Math.max(0, cx) * Math.max(0, -sx); PW.fyL = 0.06; }
        const hand = i ? PW.hR : PW.hL, aa = (0.22 + 0.2 * run) * k;
        hand.set(-aa * sx + 0.04 + 0.12 * run, 0.9 + 0.26 * run + 0.04 * run * Math.abs(sx), (i ? 1 : -1) * (SHW + 0.06 - 0.06 * run));
      }
      PW.apole.set(-1, -0.3 + 0.5 * run, 0); PW.kpole.set(1, 0.1, 0);
    }
    function golfPose(dt, g) {     // PG: address, swing, finish
      const k = KIND[g.kind] || KIND.full;
      if (g.kind !== st.kind || g.club !== st.club || !golfing) { st.kind = g.kind; st.club = g.club; st.phi = 0; }
      circle(st.kind, st.club, look.h, circ); clubLen = circ.R - k.rA;
      const hub = _w.set(circ.hx, circ.hy, 0); cu.set(circ.off - circ.hx, BALLH - circ.hy, 0).normalize();
      const maxB = k.back * (st.club === 'Dr' ? 1.08 : 1);
      let phi = st.phi, c = 0, tw, hipT = 0, shift = 0, heel = 0, lk = 1;
      if (!(g.t >= 0)) {
        const want = maxB * Math.pow(clamp(g.back || 0, 0, 1.1), 0.9);
        const wag = g.back > 0.001 || st.kind === 'putt' ? 0 : 0.11 * Math.sin(st.t * 3.1) * Math.max(0, Math.sin(st.t * 0.9));
        phi += (want + wag - phi) * Math.min(1, dt * (g.back > 0.001 ? 14 : 6));
        st.phiTop = phi; c = k.cock * sstep(0.18 * maxB, 0.7 * maxB, phi); st.cTop = c; tw = -k.turn * phi;
      } else if (g.t < g.down) {
        const s = g.t / g.down; phi = st.phiTop * (1 - s * s); c = st.cTop * (1 - sstep(0.5, 0.98, s));
        tw = -k.turn * phi; hipT = 0.45 * k.turn * sstep(0, 0.7, s); shift = -k.shift * sstep(0, 1, s);
      } else {
        const u = g.t - g.down, fin = st.kind === 'full' ? k.fin : k.fin * st.phiTop;
        phi = -fin * (1 - Math.exp(-u * (st.kind === 'putt' ? 7 : 5.5))); c = -k.cock * 0.9 * sstep(0.3 * k.back, 0.85 * k.back, -phi);
        tw = -k.turn * phi; hipT = 0.45 * k.turn; shift = -k.shift; heel = k.heel * sstep(0.04, 0.4, u); lk = 1 - sstep(0.12, 0.6, u) * (st.kind === 'putt' ? 0.4 : 1);
      }
      st.phi = phi;
      tw = clamp(tw, -1.65, 1.75);
      PG.pel.set(k.px, k.py - 0.02 * heel, shift); PG.pyaw = 0.5 * tw + hipT; PG.bend = k.bend - 0.25 * heel; PG.twist = tw;
      PG.hyaw = -tw * 0.85 * lk + (1 - lk) * 0.25; PG.hpitch = 0.45 * lk - 0.15 * (1 - lk);
      // hands on the circle; the club continues it with the wrist hinge
      const a = phi + c;
      grip.copy(hub).addScaledVector(cu, k.rA * Math.cos(phi)).addScaledVector(cz, k.rA * Math.sin(phi));
      cd.copy(cu).multiplyScalar(Math.cos(a)).addScaledVector(cz, Math.sin(a));
      face.copy(cu).multiplyScalar(Math.sin(a)).addScaledVector(cz, -Math.cos(a));
      PG.hL.copy(grip); PG.hR.copy(grip).addScaledVector(cd, 0.1);
      PG.apole.set(-0.4, -1, 0);
      PG.fL.set(0.02, 0.085, -k.w); PG.fR.set(0.0 - 0.05 * heel, 0.085 + 0.12 * heel, k.w - 0.1 * heel); PG.fpL = 0; PG.fpR = -0.8 * heel; PG.fyL = 0.35; PG.fyR = -0.12 + 0.9 * heel;
      PG.kpole.set(1, 0.15, -0.6 * heel);
    }
    function solve(Pp) {
      // pelvis, chest, head
      const pel = bn('pelvis'); pel.position.copy(Pp.pel); _qa.setFromAxisAngle(AY, Pp.pyaw); _qb.setFromAxisAngle(AZ, -Pp.bend * 0.3); pel.quaternion.multiplyQuaternions(_qa, _qb); pel.scale.set(1, 1, 1);
      base.copy(Pp.pel); base.y += 0.1;
      const ch = bn('chest'); ch.position.copy(base); _qa.setFromAxisAngle(AZ, -Pp.bend); _qb.setFromAxisAngle(AY, Pp.twist); Qc.multiplyQuaternions(_qa, _qb); ch.quaternion.copy(Qc); ch.scale.set(1, 1, 1);
      const hd = bn('head'); hd.position.set(0, 0.52, 0).applyQuaternion(Qc).add(base); _qa.setFromAxisAngle(AY, Pp.hyaw); hd.quaternion.multiplyQuaternions(Qc, _qa); _qa.setFromAxisAngle(AZ, -Pp.hpitch); hd.quaternion.multiply(_qa); hd.scale.set(1, 1, 1);
      // arms
      for (let i = 0; i < 2; i++) {
        S.set(0, 0.43, i ? SHW : -SHW).applyQuaternion(Qc).add(base);
        pole.copy(Pp.apole); pole.z += i ? 0.35 : -0.35; pole.applyQuaternion(_qa.setFromAxisAngle(AY, Pp.twist * 0.5));
        ik(S, i ? Pp.hR : Pp.hL, LEN.ua, LEN.fa, pole, M, W);
        seg(bones[i ? BN.uaR : BN.uaL], S, M); seg(bones[i ? BN.faR : BN.faL], M, W);
        E.subVectors(W, M).normalize(); if (golfing) E.lerp(cd, 0.7).normalize(); hp.copy(W).add(E);
        seg(bones[i ? BN.hR : BN.hL], W, hp);
        if (!i) grip.copy(W);
      }
      // legs
      for (let i = 0; i < 2; i++) {
        hp.set(0, -0.06, i ? HIPW : -HIPW).applyAxisAngle(AY, Pp.pyaw).add(Pp.pel);
        ik(hp, i ? Pp.fR : Pp.fL, LEN.th, LEN.sh, Pp.kpole, M, W);
        seg(bones[i ? BN.thR : BN.thL], hp, M); seg(bones[i ? BN.shR : BN.shL], M, W);
        const ft = bones[i ? BN.ftR : BN.ftL]; ft.position.copy(W); _qa.setFromAxisAngle(AY, i ? Pp.fyR : Pp.fyL); _qb.setFromAxisAngle(AZ, i ? Pp.fpR : Pp.fpL); ft.quaternion.multiplyQuaternions(_qa, _qb); ft.scale.set(1, 1, 1);
      }
      // the club (in the lead hand, along cd) and its head; hidden while walking
      const cl = bn('club'), heads = [BN.hdW, BN.hdI, BN.hdP], hk = headKind(st.club);
      if (golfing) {
        _v.copy(grip).addScaledVector(cd, -0.02); cl.position.copy(_v); cl.quaternion.setFromUnitVectors(UP, cd); cl.scale.set(1, clubLen + 0.02, 1);
        _p.copy(cd).negate(); _d.crossVectors(_p, face); _mb.makeBasis(_d, _p, face);
        for (const h of heads) { const hb = bones[h]; if (h === hk) { hb.position.copy(_v).addScaledVector(cd, clubLen + 0.02); hb.quaternion.setFromRotationMatrix(_mb); hb.scale.set(1, 1, 1); } else { hb.position.copy(Pp.pel); hb.scale.set(1e-4, 1e-4, 1e-4); } }
      } else { cl.position.copy(Pp.pel); cl.scale.set(1e-4, 1e-4, 1e-4); for (const h of heads) { bones[h].position.copy(Pp.pel); bones[h].scale.set(1e-4, 1e-4, 1e-4); } }
      // the bag: on the back, or standing behind the golfer while it plays
      const bg = bn('bag');
      if (!golfer.bag) { bg.position.copy(Pp.pel); bg.scale.set(1e-4, 1e-4, 1e-4); return; }
      if (bagGround) { bg.position.set(-0.75, 0, 0.75); _qa.setFromAxisAngle(AZ, 0.28); _qb.setFromAxisAngle(AY, 0.6); bg.quaternion.multiplyQuaternions(_qb, _qa); }
      else { bg.position.set(-0.2, -0.12, 0.1).applyQuaternion(Qc).add(base); _qa.setFromAxisAngle(AX, 0.42); _qb.setFromAxisAngle(AZ, 0.1); _qa.premultiply(Qc); bg.quaternion.multiplyQuaternions(_qa, _qb); }
      bg.scale.set(1, 1, 1);
    }
    const golfer = {
      group, mesh, look, bag: true, get clubLen() { return clubLen; }, get swingAngle() { return st.phi; },
      update(dt, act) {
        dt = clamp(dt, 0, 0.1); st.t += dt; st.sp = act ? Math.max(0, act.speed || 0) : 0;
        const g = act && act.golf; st.s += ((g ? 1 : 0) - st.s) * Math.min(1, dt * (g ? 7 : 4)); if (st.s < 0.002) st.s = 0; if (st.s > 0.998) st.s = 1;
        if (st.s < 1) locomotion(dt);
        if (g) golfPose(dt, g);
        golfing = !!g && st.s > 0.35; bagGround = !!g && st.s > 0.5;
        if (st.s <= 0) solve(PW); else if (st.s >= 1) solve(PG); else { mixPose(P, PW, PG, st.s * st.s * (3 - 2 * st.s)); solve(P); }
      },
      setShadow(on) { mesh.castShadow = !!on; },
      dispose() { geo.dispose(); mat.dispose(); },
    };
    golfer.update(0, null);
    return golfer;
  }

  B.golfer = { make, stanceOffset, kindFor, downTime, CLUB_LEN, LOOKS, KIND };
})();
