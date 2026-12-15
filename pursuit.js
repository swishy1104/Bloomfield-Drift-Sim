/* Bloomfield Drift — police pursuits (BD.pursuit). Crown Victoria Police Interceptors (the garage's crownvic model through
   BD.buildCar, so its look follows cars.js) patrol the streets around the player and chase on BD.ai's road graph.
   - PATROLS: 1 (Low) / 2 (Medium, High) cruisers spawned 170-380 m away out of view, driving to random places in their lane at
     town speeds; despawned past 650 m. None during races, golf rounds (on the course), or with Options > Police off.
   - OFFENCES seen by a patrol within 90 m with a clear line of sight (no building on the line): speeding for 1.5 s (the posted limit by road
     class: 25 mph residential, 30 in town, 35 county, 55 highway, +15 mph tolerance), a crash, or ramming a police car (+1 heat).
   - HEAT 1-5: rises every 35 s x heat of chase and with each ram. Units: 1 / 2 / 3 / 3 / 4 (capped 2 / 3 / 4 by graphics level),
     faster and grippier with heat (28 -> 44 m/s, 7.4 -> 9 m/s2). Units drive the road graph to the player's last known position
     (re-planned every 0.9 s) and switch to direct pursuit inside 45 m with a clear view. Reinforcements arrive from out of view.
   - TACTICS with the player in sight inside 45 m: from heat 3 the second-nearest unit gets in front and brakes and the next two take
     the sides (box-in); from heat 4 the nearest lines up on a rear quarter, matches speed and turns in: a PIT (a yaw kick on the car,
     at most once every 9 s).
   - ROADBLOCKS from heat 3, every 28 s: two cruisers in a staggered chevron 170-230 m ahead on the player's likely route (along the
     road to the job or map objective when there is one, else along the road they are on), solid to the car. From heat 4 a SPIKE
     STRIP 45 m before it: each tyre that crosses it goes down over about 14 s through physics.js's puncture hook (car.flat[i]);
     every tyre is changed when the chase ends.
   - SEARCH: out of sight, the units drive to points inside a circle round the last sighting (70 m, growing 14 m a second to 280 m),
     drawn on the minimap in blue.
   - BUST SEQUENCE: the car is held, the camera circles it for 2.8 s under a BUSTED title, then the fine.
   - ESCAPE: no unit sees the player (160 m + 20 m per heat, building-free line) for 6 s + 2 s per heat: the police give up; the
     career pays $150 x heat and 8 x heat rep. BUSTED: under 2.5 m/s with a unit within 8 m for 3 s: a fine of ($150 x heat + $100 per
     ram) x (0.45 + 0.08 x career level, at most 1) (from the wallet, as much as there is), -5 x heat rep.
   - HUD: a heat panel under the race box (stars, what is happening, the escape or bust meter); units flash red and blue on the minimap;
     light bars flash (one additive Points draw for every unit); a synthesised siren (Web Audio: wail at range, yelp up close, panned to
     the nearest unit's side, scaled by the master volume) while a chase is on.
   Options: a Police On / Off row (bd.police). Public: BD.pursuit = { active, heat, state 'idle' | 'chase' | 'evade', units, patrols,
   blocks, searchR, start(heat, why), end(), setEnabled(bool), enabled, debug (counters; roadblock(), strip(X, Z, tx, tz) for tools) }. Emits on BD.game: 'pursuit' (heat, why), 'escaped' (heat),
   'busted' (fine). No per-frame allocations: fixed agent pools, scratch arrays, cached HUD text. */
(function () {
  'use strict';
  const T = THREE, B = (window.BD = window.BD || {});
  const game = B.game, P = window.DriftPhysics; if (!game || !P) return;
  const $ = (id) => document.getElementById(id), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), MPH = 2.23694, store = game.store;
  const UNITS = [0, 1, 2, 3, 3, 4], CAPU = [2, 3, 4];
  const pu = B.pursuit = { active: false, heat: 0, state: 'idle', units: [], patrols: [], blocks: [], enabled: store.get('police', true) !== false, start, end, setEnabled, debug: {} };
  let W = null, ai = null, spec = null, ready = false;
  const pool = [];      // every police agent ever made (reused)
  let speedT = 0, pitT = 0, chaseT = 0, evadeT = 0, bustT = 0, ramN = 0, ramT = -9, blockT = 0, seenT = 0, lastX = 0, lastZ = 0, scanT = 0, spawnT = 0, patrolT = 0, endT = 0, why = '';

  // ------------------------------------------------------------------ DOM: heat panel, Options row
  const add = (parent, tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent.appendChild(e); return e; };
  add(document.head, 'style').textContent = `
    #puHud{background:var(--panel);border-radius:4px;padding:5px 14px 7px;text-align:center;box-shadow:inset 0 0 0 1.5px var(--line);white-space:nowrap;min-width:220px;border-top:3px solid var(--apple)}
    #puHud.blue{border-top-color:#3a6fd8}
    #puHud .k{font-size:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)} #puHud .k b{color:var(--cream)}
    #puHud .s{font:26px/1.05 var(--display);letter-spacing:.08em;color:rgba(246,234,211,.22)} #puHud .s b{color:var(--apple);font-weight:400}
    #puHud .m{font-weight:700;font-size:16px;letter-spacing:.04em}
    #puBar{height:6px;border-radius:2px;background:rgba(246,234,211,.16);overflow:hidden;margin-top:4px} #puBar i{display:block;height:100%;width:0;background:#acd3a6;transform-origin:left}
    #puBar.bust i{background:var(--apple)}`;
  const box = document.createElement('div'); box.id = 'puHud'; box.hidden = true; $('race').after(box);
  const bK = add(box, 'div', 'k'), bS = add(box, 'div', 's'), bM = add(box, 'div', 'm'), bar = add(box, 'div'), barI = add(bar, 'i'); bar.id = 'puBar';
  bK.append('Police · '); const bKb = add(bK, 'b', '', 'pursuit');
  { // Options: Police On / Off, after Traffic
    const tr = $('segTraffic'), row = document.createElement('div'); row.className = 'opt';
    add(row, 'label', '', 'Police'); const sg = add(row, 'div', 'seg'); sg.id = 'segPolice'; sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', 'Police');
    for (const [v, t] of [['1', 'On'], ['0', 'Off']]) { const b = add(sg, 'button', '', t); b.dataset.v = v; b.onclick = () => setEnabled(v === '1'); }
    if (tr && tr.parentElement) tr.parentElement.after(row); else if ($('pOptions')) $('pOptions').append(row);
    syncSeg();
  }
  function syncSeg() { const sg = $('segPolice'); if (sg) for (const b of sg.children) { const on = b.dataset.v === (pu.enabled ? '1' : '0'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
  function setEnabled(on) { pu.enabled = !!on; store.set('police', pu.enabled); syncSeg(); if (!pu.enabled) { end(true); for (const a of pu.patrols.slice()) release(a); } }

  // ------------------------------------------------------------------ agents
  function getAgent() {
    for (const a of pool) if (!a.on && !a.busy) { a.busy = true; return a; }
    if (pool.length >= 9) return null;
    const a = ai.agent({ spec, vtop: 15, alat: 3.5, accel: 2.5, decel: 7, lat: 1.8, onHit }); a.busy = true; a.role = ''; pool.push(a); return a;
  }
  function release(a) { a.remove(); a.busy = false; a.role = ''; for (const l of [pu.units, pu.patrols, pu.blocks]) { const i = l.indexOf(a); if (i >= 0) l.splice(i, 1); } dotOff(a); }
  function onHit(a, dv) {
    if (game.time - ramT < 3) return; ramT = game.time;
    if (pu.active) { ramN++; if (pu.heat < 5 && ramN % 2 === 0) heatUp('Ramming a police car'); }
    else if (a.role === 'patrol' && pu.enabled && allowed()) start(1, 'Hitting a police car', a);
  }
  // camera view test (as traffic.js): no spawning where the player can see
  let camX = 0, camZ = 0, cfx = 1, cfz = 0, cosV = 0.5;
  const seen = (x, z) => { const dx = x - camX, dz = z - camZ, d = Math.hypot(dx, dz); return d < 260 && (d < 12 || dx * cfx + dz * cfz > cosV * d); };
  function spawnPoint(lo, hi) {     // a road sample lo..hi m from the player, out of view
    const c = game.car;
    for (let t = 0; t < 14; t++) {
      const an = Math.random() * 6.283, r = lo + Math.random() * (hi - lo), X = c.x + Math.cos(an) * r, Z = -c.y - Math.sin(an) * r;
      if (Math.abs(X) > W.PLAY - 60 || Math.abs(Z) > W.PLAY - 60) continue;
      const q = ai.locate(X, Z, 60); if (!q) continue; const o = ai.net.R[q.ri]; if (o.cls === 'service') continue;
      const x = o.X[q.k], z = o.Z[q.k]; if (seen(x, z)) continue;
      const k2 = Math.min(o.n - 1, q.k + 1), k1 = Math.max(0, q.k - 1); SP[0] = x; SP[1] = z; SP[2] = o.X[k2] - o.X[k1]; SP[3] = o.Z[k2] - o.Z[k1]; return SP;
    }
    return null;
  }
  const SP = [0, 0, 0, 0];
  function spawnUnit(role) {
    const p = spawnPoint(role === 'patrol' ? 170 : 150, role === 'patrol' ? 380 : 300); if (!p) return null;
    const a = getAgent(); if (!a) return null;
    a.role = role; a.avoidPlayer = role === 'patrol'; a.laneAuto = role === 'patrol'; a.place(p[0], p[1], p[2], p[3]); a.show(true); a.repath = 0; a.sees = false; a.lat0 = a.lat = a.latT = 0;
    if (role === 'patrol') { tuneAgent(a, 13, 3.2, 2.2); pu.patrols.push(a); wander(a); }
    else { tuneAgent(a, chaseV(), chaseG(), 5.5); pu.units.push(a); }
    return a;
  }
  function tuneAgent(a, v, g, acc) { a.vtop = v; a.alat = g; a.accel = acc; a.decel = 8.5; a.k = 1; a.endV = a.role === 'patrol' ? 0 : 6; }
  const chaseV = () => 26 + pu.heat * 3.6, chaseG = () => 7.2 + pu.heat * 0.36;
  function wander(a) {
    const c = game.car; for (let t = 0; t < 6; t++) { const an = Math.random() * 6.283, r = 250 + Math.random() * 350, X = clamp(c.x + Math.cos(an) * r, -W.PLAY + 80, W.PLAY - 80), Z = clamp(-c.y - Math.sin(an) * r, -W.PLAY + 80, W.PLAY - 80); if (a.setPath(X, Z)) return true; }
    return false;
  }

  // ------------------------------------------------------------------ line of sight: the straight line clear of buildings
  function los(ax, az, bx, bz, range) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz); if (d > range) return false; const n = Math.ceil(d / 5);
    for (let i = 1; i < n; i++) if (W.inBuilding(ax + dx * i / n, az + dz * i / n)) return false;
    return true;
  }
  const playerXZ = [0, 0];
  function pxz() { const fo = B.player && B.player.onFoot && B.player.pos; if (fo) { playerXZ[0] = fo[0]; playerXZ[1] = -fo[1]; } else { playerXZ[0] = game.car.x; playerXZ[1] = -game.car.y; } return playerXZ; }
  function limitHere() {     // posted limit (m/s) on the road under the car
    const c = game.car, r = W.nearestRoad(c.x, -c.y, 20); if (!r || r.d > r.hw + 4) return 25 / MPH;
    const town = Math.hypot(c.x, c.y) < 900;
    return (r.cls === 'residential' || r.cls === 'service' || r.cls === 'unknown' ? 25 : r.cls === 'primary' || r.cls === 'secondary' ? (town ? 30 : 55) : town ? 30 : 35) / MPH;
  }
  // a golf round only keeps the police away on the course itself: a range bucket or a round left by driving off stays on (golf.js R.on)
  const allowed = () => game.mode === 'drive' && !(game.race && game.race.state !== 'done') && !(B.golf && B.golf.inRound && (!(B.golfWorld && B.golfWorld.ready) || (pxz(), B.golfWorld.inCourse(playerXZ[0], -playerXZ[1]))));

  // ------------------------------------------------------------------ pursuit state
  function start(heat, reason, spotter) {
    if (pu.active || !pu.enabled || !ai || !ai.ready) return;
    pu.active = true; pu.state = 'chase'; pu.heat = heat || 1; pu.t = 0; spawnT = 0; why = reason || 'Wanted'; chaseT = evadeT = bustT = 0; ramN = 0; blockT = 12; seenT = 0;
    const p = pxz(); lastX = p[0]; lastZ = p[1];
    if (spotter) { const i = pu.patrols.indexOf(spotter); if (i >= 0) pu.patrols.splice(i, 1); spotter.role = 'unit'; spotter.avoidPlayer = false; spotter.laneAuto = false; tuneAgent(spotter, chaseV(), chaseG(), 5.5); spotter.lat0 = spotter.lat = spotter.latT = 0; pu.units.push(spotter); }
    for (const a of pu.patrols.slice()) { a.role = 'unit'; a.avoidPlayer = false; a.laneAuto = false; tuneAgent(a, chaseV(), chaseG(), 5.5); a.lat0 = a.lat = a.latT = 0; pu.units.push(a); } pu.patrols.length = 0;
    box.hidden = false; game.toast(reason + '! Police pursuit'); game.emit('pursuit', pu.heat, reason);
    if (B.audio) { B.audio.beep(880, 0.1, 0.25); setTimeout(() => B.audio.beep(660, 0.2, 0.25), 120); }
  }
  function heatUp(reason) { if (pu.heat >= 5) return; pu.heat++; chaseT = 0; for (const a of pu.units) tuneAgent(a, chaseV(), chaseG(), 5.5); game.toast('Heat ' + pu.heat + (reason ? ': ' + reason.toLowerCase() : '')); }
  function end(silent) {
    if (bustAnim) { bustAnim = null; bustEl.hidden = true; } if (game.cam === bustCam) game.cam = null;      // a chase ended mid-bust (Options, a race, the map)
    if (!pu.active && !pu.units.length && !pu.blocks.length) return;
    pu.active = false; pu.state = 'idle'; pu.heat = 0; box.hidden = true; endT = 0; searchOff(); stripsOff();
    if (game.car.flat && game.car.flat.some((f) => f > 0)) { game.car.flat = null; flatT.fill(0); game.toast('Tyres changed: you are back on four good ones'); }
    for (const a of pu.blocks.slice()) release(a);
    for (const a of pu.units.slice()) { a.role = 'leaving'; a.avoidPlayer = true; a.laneAuto = true; a.leaveT = 0; tuneAgent(a, 13, 3.2, 2.2); wander(a); }
    if (silent) for (const a of pu.units.slice()) release(a);
  }
  function escaped() {
    const h = pu.heat; end(false); game.emit('escaped', h);
    if (B.career) { B.career.stat('escapes'); B.career.reward(150 * h, 8 * h, 'Escaped the police', 'Heat ' + h + ' · ' + why); } else game.toast('You lost them');
  }
  // the bust: the car is held, the camera circles it with the units' lights going, BUSTED on screen; then the fine
  let bustAnim = null; const bustCam = [0, 0, 0, 0, 0, 0, 50];
  const bustEl = document.createElement('div'); bustEl.id = 'puBust'; bustEl.hidden = true; bustEl.textContent = 'Busted';
  { const st = $('stage2'); if (st) st.append(bustEl); }
  add(document.head, 'style').textContent = '#puBust{position:absolute;top:34%;left:50%;transform:translate(-50%,-50%);font:clamp(64px,12vw,130px)/1 var(--display);color:var(--cream);text-shadow:0 6px 0 var(--apple),0 10px 30px rgba(0,0,0,.6);letter-spacing:.02em;animation:puIn .35s ease-out;pointer-events:none}@keyframes puIn{from{transform:translate(-50%,-50%) scale(1.8);opacity:0}}@media (prefers-reduced-motion:reduce){#puBust{animation:none}}';
  function bustStart() {
    const c = game.car; pu.state = 'busted'; bustAnim = { t: 0, a: -c.psi + 2.4, cam: !game.cam }; bustEl.hidden = false;
    for (const a of pu.units) { a.hold(); } if (B.audio) { B.audio.beep(330, 0.3, 0.3); setTimeout(() => B.audio.beep(247, 0.5, 0.3), 250); }
  }
  function bustFrame(dt) {
    const c = game.car, b = bustAnim; b.t += dt; c.vx = c.vy = c.r = 0; for (let i = 0; i < 4; i++) c.w[i] = 0;
    for (const a of pu.units) a.step(dt);
    if (b.cam) { const an = b.a + b.t * 0.45, X = c.x, Z = -c.y, Y = c.h; bustCam[0] = X + Math.cos(an) * 8.5; bustCam[1] = Y + 2.8; bustCam[2] = Z + Math.sin(an) * 8.5; bustCam[3] = X; bustCam[4] = Y + 0.8; bustCam[5] = Z; game.cam = bustCam; }
    if (b.t >= 2.8) { if (game.cam === bustCam) game.cam = null; bustEl.hidden = true; bustAnim = null; busted(); }
  }
  function busted() {
    const lv = B.career ? B.career.level() : 5, h = pu.heat, fine = Math.round((150 * h + 100 * ramN) * Math.min(1, 0.45 + 0.08 * lv) / 10) * 10; end(false);      // a new driver gets a smaller ticket
    let paid = fine; if (B.career) { B.career.stat('busts'); paid = -B.career.reward(-fine, -5 * h, 'Busted', 'Fine for ' + why.toLowerCase() + (ramN ? ' and ' + ramN + ' ram' + (ramN > 1 ? 's' : '') : '') + ' · heat ' + h); }
    else if (B.wallet) B.wallet.pay(Math.min(fine, B.wallet.cash));
    game.emit('busted', paid);
  }

  // ------------------------------------------------------------------ roadblocks
  // where the player is likely to be in `d` metres: along the road to the job's or map's objective when there is one (they are
  // driving there), else along the road they are on in the direction they are going. Fills RA = [X, Z, tx, tz]
  const RP = { PX: new Float32Array(4096), PZ: new Float32Array(4096), PW: new Float32Array(4096), n: 0 }, RA = [0, 0, 0, 0];
  function routeAhead(d) {
    const c = game.car, v = Math.hypot(c.vx, c.vy); if (v < 6) return null;
    const ob = B.events && B.events.objective;
    if (ob && ai.path(c.x, -c.y, ob[0], -ob[1], RP)) {
      let s = 0; for (let i = 1; i < RP.n; i++) { s += Math.hypot(RP.PX[i] - RP.PX[i - 1], RP.PZ[i] - RP.PZ[i - 1]); if (s >= d) { const j = Math.min(RP.n - 1, i + 2), k = Math.max(0, i - 2), l = Math.hypot(RP.PX[j] - RP.PX[k], RP.PZ[j] - RP.PZ[k]) || 1;
        if ((RP.PX[j] - RP.PX[k]) * c.vx - (RP.PZ[j] - RP.PZ[k]) * c.vy < 0) break;      // the route turns back on itself: not where they are heading now
        RA[0] = RP.PX[i]; RA[1] = RP.PZ[i]; RA[2] = (RP.PX[j] - RP.PX[k]) / l; RA[3] = (RP.PZ[j] - RP.PZ[k]) / l; return RA; } }
    }
    const a = ai.roadAhead(c.x, -c.y, c.vx / v, -c.vy / v, d); if (!a) return null; RA[0] = a[0]; RA[1] = a[1]; RA[2] = a[2]; RA[3] = a[3]; return RA;
  }
  function roadblock() {
    const d = 170 + Math.random() * 60, a = routeAhead(d); if (!a) return;
    const X = a[0], Z = a[1], tx = a[2], tz = a[3], nx = -tz, nz = tx, r = W.nearestRoad(X, Z, 20), hw = r ? r.hw : 3.5;
    if (seen(X, Z) && Math.hypot(X - camX, Z - camZ) < 140) return;
    if (pu.heat >= 4) strip(X - tx * 45, Z - tz * 45, tx, tz, hw);      // spikes 45 m before the block
    for (const s of [-1, 1]) {
      const u = getAgent(); if (!u) return; u.role = 'block';
      // a staggered chevron: each car about 2.4 m either side of the centre, 1.6 m apart along the road, nosed in at 55 degrees
      const off = s * Math.max(2.3, hw * 0.62), ang = s * 0.95, hx = tx * Math.cos(ang) - tz * Math.sin(ang), hz = tx * Math.sin(ang) + tz * Math.cos(ang);
      u.place(X + nx * off + tx * s * 1.6, Z + nz * off + tz * s * 1.6, hx, hz); u.show(true); u.blockX = X; u.blockZ = Z; u.blockT = 0; pu.blocks.push(u);
    }
    game.toast(pu.heat >= 4 ? 'Roadblock and spike strip ahead' : 'Roadblock ahead');
  }

  // ------------------------------------------------------------------ spike strips (heat 4-5): a slow puncture on each tyre that crosses one,
  // through physics.js's puncture hook (car.flat[i] 0 .. 1: less grip, more drag); every tyre is changed when the chase ends
  const strips = [], flatT = new Float32Array(4); let stripTex = null;
  function strip(X, Z, tx, tz, hw) {
    let o = strips.find((q) => !q.on);
    if (!o) {
      if (strips.length >= 2) return;
      if (!stripTex) stripTex = (B.util && B.util.canvasTex) ? B.util.canvasTex(64, 16, (g) => { g.fillStyle = '#2a2a2c'; g.fillRect(0, 0, 64, 16); g.fillStyle = '#c9c9c4'; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(i * 8, 14); g.lineTo(i * 8 + 4, 2); g.lineTo(i * 8 + 8, 14); g.fill(); } g.fillStyle = '#f2c230'; g.fillRect(0, 0, 64, 2); g.fillRect(0, 14, 64, 2); }, true) : null;
      const m = new T.Mesh(new T.BoxGeometry(0.42, 0.06, 1), new T.MeshLambertMaterial({ color: stripTex ? 0xffffff : 0x3a3a3c, map: stripTex }));
      if (stripTex) { stripTex.wrapS = T.RepeatWrapping; }
      m.receiveShadow = true; game.scene.add(m); o = { m, on: false }; strips.push(o);
    }
    const r = W.nearestRoad(X, Z, 20); if (r) { X = r.x; Z = r.z; hw = r.hw; }
    o.on = true; o.x = X; o.z = Z; o.tx = tx; o.tz = tz; o.half = hw + 0.3; o.t = 0;
    o.m.scale.set(1, 1, o.half * 2); o.m.position.set(X, W.heightXZ(X, Z) + 0.04, Z); o.m.rotation.set(0, Math.atan2(-tz, tx), 0); o.m.visible = true;
    if (stripTex) { o.m.material.map.repeat.set(1, 1); }
  }
  function stripsOff() { for (const o of strips) { o.on = false; o.m.visible = false; } }
  function stripFrame(dt) {
    const c = game.car, s = c.spec, cs = Math.cos(c.psi), sn = Math.sin(c.psi);
    for (const o of strips) {
      if (!o.on) continue; o.t += dt; if (o.t > 70 || Math.hypot(o.x - c.x, o.z + c.y) > 400) { o.on = false; o.m.visible = false; continue; }
      if (Math.abs(o.x - c.x) > 12 || Math.abs(o.z + c.y) > 12) continue;
      for (let i = 0; i < 4; i++) {
        const lx = i < 2 ? s.a : -s.b, ly = (i % 2 ? -1 : 1) * s.track / 2, X = c.x + lx * cs - ly * sn, Z = -(c.y + lx * sn + ly * cs);
        const dx = X - o.x, dz = Z - o.z, along = dx * o.tx + dz * o.tz, across = -dx * o.tz + dz * o.tx;
        if (Math.abs(along) < 0.45 && Math.abs(across) < o.half && !flatT[i]) { flatT[i] = 1; if (!c.flat) c.flat = [0, 0, 0, 0]; game.toast('Spike strip! Your tyres are going down'); if (B.audio) B.audio.beep(196, 0.25, 0.3); }
      }
    }
    if (c.flat) { for (let i = 0; i < 4; i++) if (flatT[i]) c.flat[i] = Math.min(0.85, c.flat[i] + dt / 16); }      // a slow puncture: about 14 s to near flat
    else if (flatT[0] + flatT[1] + flatT[2] + flatT[3]) flatT.fill(0);      // a new car (garage, cart): new tyres
  }

  // ------------------------------------------------------------------ the search: a circle on the minimap round the last sighting
  const searchDot = { x: 0, y: 0, c: 'rgba(58,111,216,0.2)', r: 40 };
  function searchOn(X, Z, R) { searchDot.x = X; searchDot.y = -Z; searchDot.r = R * 0.625; if (!game.markers.includes(searchDot)) game.markers.unshift(searchDot); }      // 0.625 minimap px per metre; first, so it draws under the dots
  function searchOff() { const i = game.markers.indexOf(searchDot); if (i >= 0) game.markers.splice(i, 1); }

  // ------------------------------------------------------------------ minimap dots and light bars
  function dotOn(a) { if (!a.dot) a.dot = { x: 0, y: 0, c: '#c8202b', r: 7 }; if (!game.markers.includes(a.dot)) game.markers.push(a.dot); }
  function dotOff(a) { if (a.dot) { const i = game.markers.indexOf(a.dot); if (i >= 0) game.markers.splice(i, 1); } }
  const NL = 18; let lights = null, lPos = null, lCol = null;
  function buildLights() {
    lPos = new Float32Array(NL * 3).fill(-9999); lCol = new Float32Array(NL * 3);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(lPos, 3)); g.setAttribute('color', new T.BufferAttribute(lCol, 3));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexColors: true, uniforms: { uH: { value: 720 } },
      vertexShader: 'varying vec3 vC; uniform float uH; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(2.2 * uH * projectionMatrix[1][1] * 0.5 / max(-mv.z, 0.5), 5.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), g = max(0.0, 1.0 - r); float core = smoothstep(0.35, 0.0, r); gl_FragColor = vec4(vC * (g * g * 0.9 + core * 1.4), g); }' });
    lights = new T.Points(g, m); lights.frustumCulled = false; lights.renderOrder = 6; game.scene.add(lights);
  }
  function drawLights(time) {
    let n = 0; const ph = time * 3.2, flash = ph % 1;
    for (let l = 0; l < 2; l++) for (const a of l ? pu.blocks : pu.units) {
      if (!a.on || a.role === 'leaving' || n >= NL - 1) continue;
      const bx = a.barX, by = a.barY, rx = -a.hz, rz = a.hx;
      for (let s = 0; s < 2; s++) {
        const lz = s ? 0.33 : -0.33, i = n * 3, on = (s ? flash >= 0.5 : flash < 0.5) && (flash % 0.25) < 0.16;
        lPos[i] = a.x + a.hx * bx + rx * lz; lPos[i + 1] = a.h + by; lPos[i + 2] = a.z + a.hz * bx + rz * lz;
        const k = on ? 1 : 0.06; if (s) { lCol[i] = 0.15 * k; lCol[i + 1] = 0.35 * k; lCol[i + 2] = 1.6 * k; } else { lCol[i] = 1.25 * k; lCol[i + 1] = 0.015 * k; lCol[i + 2] = 0.04 * k; }
        n++;
      }
      if (a.dot) { a.dot.x = a.x; a.dot.y = -a.z; a.dot.c = flash < 0.5 ? '#c8202b' : '#3a6fd8'; }
    }
    for (let i = n; i < NL; i++) lPos[i * 3 + 1] = -9999;
    lights.geometry.attributes.position.needsUpdate = lights.geometry.attributes.color.needsUpdate = true;
    lights.material.uniforms.uH.value = game.renderer.domElement.height;
  }

  // the light bar: the model's own red and blue bar meshes (materials '<prefix>.barR' / '.barB', as car_crownvic.js names them), else
  // its highest vertices (the bar sits on the roof), measured once per model in the car's own frame
  const V3 = new T.Vector3(), M4 = new T.Matrix4(), BB = new T.Box3();
  function barOf(a) {
    const g = a.view.group, p0 = g.position.clone(), r0 = g.rotation.clone(); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
    BB.makeEmpty(); g.traverse((o) => { if (o.isMesh && o.material && /\.bar[RB]$/.test(o.material.name)) BB.expandByObject(o); });
    if (!BB.isEmpty()) { a.barX = (BB.min.x + BB.max.x) / 2; a.barY = BB.max.y + 0.04; }
    else {
      let top = -1, sx = 0, n = 0;
      for (let pass = 0; pass < 2; pass++) g.traverse((o) => {
        const at = o.isMesh && o.geometry.attributes.position; if (!at) return; M4.copy(o.matrixWorld);
        for (let i = 0; i < at.count; i++) { V3.fromBufferAttribute(at, i).applyMatrix4(M4); if (!pass) top = Math.max(top, V3.y); else if (V3.y > top - 0.06 && Math.abs(V3.z) < 0.7) { sx += V3.x; n++; } }
      });
      a.barX = n ? sx / n : 0; a.barY = top > 0 ? top + 0.04 : (a.spec.H || 1.48) + 0.1;
    }
    g.position.copy(p0); g.rotation.copy(r0); g.updateMatrixWorld(true);
  }

  // ------------------------------------------------------------------ siren (Web Audio, made once on the first chase)
  let sir = null, sirPh = 0;
  function siren() {
    const ac = B.audio && B.audio.context; if (!ac) return null; if (sir && sir.ac === ac) return sir;
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), mix = ac.createGain(), sh = ac.createWaveShaper(), lp = ac.createBiquadFilter(), hp = ac.createBiquadFilter(), g = ac.createGain(), pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    o1.type = 'square'; o2.type = 'sawtooth'; o2.detune.value = 9; mix.gain.value = 0.5;
    const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; cv[i] = Math.tanh(2.2 * x); } sh.curve = cv;
    lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.8; hp.type = 'highpass'; hp.frequency.value = 380; g.gain.value = 0;
    o1.connect(mix); o2.connect(mix); mix.connect(sh); sh.connect(lp); lp.connect(hp); hp.connect(g); if (pan) { g.connect(pan); pan.connect(ac.destination); } else g.connect(ac.destination);
    o1.start(); o2.start();
    sir = { ac, o1, o2, g, pan, on: false }; return sir;
  }
  function sirenFrame(dt, near, pan, active) {
    const s = sir || (active ? siren() : null); if (!s) return;
    const t = s.ac.currentTime, vol = B.audio.getVolume ? B.audio.getVolume().master : 0.8;
    const yelp = near < 45; sirPh = (sirPh + dt / (yelp ? 0.34 : 3.8)) % 1;
    const tri = sirPh < 0.5 ? sirPh * 2 : 2 - sirPh * 2, f = yelp ? 700 + 780 * tri : 640 + 820 * (0.5 - 0.5 * Math.cos(Math.PI * tri));
    s.o1.frequency.setTargetAtTime(f, t, 0.012); s.o2.frequency.setTargetAtTime(f * 1.003, t, 0.012);
    const level = active && game.settings.sound ? vol * 0.16 / (1 + near / 55) : 0; s.g.gain.setTargetAtTime(level, t, 0.08); pu.debug.siren = level;
    if (s.pan) s.pan.pan.setTargetAtTime(pan, t, 0.1);
  }

  // ------------------------------------------------------------------ per frame
  const cache = {};
  const setT = (el, k, v) => { if (cache[k] !== v) { cache[k] = v; el.textContent = v; } };
  function hudFrame() {
    if (cache.heat !== pu.heat) { cache.heat = pu.heat; bS.textContent = ''; add(bS, 'b', '', '★'.repeat(pu.heat)); bS.append('★'.repeat(5 - pu.heat)); }
    const busting = bustT > 0.05, need = 6 + 2 * pu.heat;
    setT(bKb, 'k', pu.state === 'evade' ? 'searching' : pu.state === 'busted' ? 'stop' : 'pursuit');
    setT(bM, 'm', pu.state === 'busted' ? 'Busted' : busting ? 'Pulling you over…' : pu.state === 'evade' ? 'Out of sight: they are searching the blue circle' : 'Break their line of sight');
    bar.classList.toggle('bust', busting); box.classList.toggle('blue', game.time % 0.6 < 0.3);
    const f = busting ? bustT / 3 : evadeT / need; barI.style.transform = 'scaleX(' + clamp(f, 0, 1).toFixed(3) + ')'; barI.style.width = '100%';
  }
  function chaseFrame(dt) {
    const p = pxz(), X = p[0], Z = p[1], c = game.car, range = 160 + 20 * pu.heat;
    let anySee = false, near = 1e9, nearA = null;
    for (const a of pu.units) {
      const d = Math.hypot(a.x - X, a.z - Z); if (d < near) { near = d; nearA = a; }
      if ((a.losT = (a.losT || 0) - dt) <= 0) { a.losT = 0.25; a.sees = los(a.x, a.z, X, Z, range); }
      if (a.sees) anySee = true;
    }
    for (const a of pu.blocks) { const d = Math.hypot(a.x - X, a.z - Z); if (d < near) { near = d; nearA = a; } }
    if (anySee) { lastX = X; lastZ = Z; seenT = 0; evadeT = Math.max(0, evadeT - dt * 3); pu.state = 'chase'; searchOff(); }
    else if (pu.t > 5) { seenT += dt; evadeT += dt; pu.state = 'evade'; pu.searchR = Math.min(280, 70 + seenT * 14); searchOn(lastX, lastZ, pu.searchR); if (evadeT >= 6 + 2 * pu.heat) { escaped(); return near; } }
    chaseT += dt; pu.t += dt; if (chaseT > 35 * pu.heat) heatUp('Still running');
    // bust: slow (or on foot) with a unit next to you
    const slow = (B.player && B.player.onFoot) || c.speed < 2.5;
    if (slow && near < 8) { bustT += dt; if (bustT >= 3) { bustStart(); return near; } } else bustT = Math.max(0, bustT - dt * 0.7);
    // drive the units
    const vx = c.vx, vz = -c.vy, sp = c.speed, hx = sp > 3 ? vx / sp : Math.cos(c.psi), hz = sp > 3 ? vz / sp : -Math.sin(c.psi), rx = -hz, rz = hx;
    for (const a of pu.units) a.dP = Math.hypot(a.x - X, a.z - Z);
    for (let i = pu.units.length - 1; i >= 0; i--) {
      const a = pu.units[i], d = a.dP; let rank = 0; for (const b of pu.units) if (b !== a && b.dP < d) rank++;
      if (a.sees && d < 45) {
        a.repath = 0; let tx = X + vx * 0.45, tz = Z + vz * 0.45, vT = Math.max(0, sp + clamp((d - 6) * 0.8, -sp, 12)); a.tactic = 'chase';
        if (pu.heat >= 4 && rank === 0 && sp > 8 && d < 25) {      // PIT: line up on a rear quarter, match speed, turn in
          const side = (a.x - X) * rx + (a.z - Z) * rz > 0 ? 1 : -1, cx = X - hx * 2.4 + rx * side * 1.9, cz = Z - hz * 2.4 + rz * side * 1.9, dc = Math.hypot(a.x - cx, a.z - cz);
          tx = cx + hx * 4; tz = cz + hz * 4; vT = sp + clamp(dc * 1.2, -4, 8); a.tactic = 'pit';
          if (dc < 1.6 && game.time > pitT && Math.abs(a.v - sp) < 5) { pitT = game.time + 9; c.r += -side * clamp(10 / Math.max(sp, 8), 0.5, 1.2); game.toast('PIT manoeuvre!'); }
        } else if (pu.heat >= 3 && sp > 6 && rank >= 1 && rank <= 3) {      // box in: one gets in front and brakes, the others take the sides
          if (rank === 1) { tx = X + hx * 16; tz = Z + hz * 16; vT = (a.x - X) * hx + (a.z - Z) * hz > 8 ? sp - 3 : sp + 10; a.tactic = 'front'; }
          else { const side = rank === 2 ? 1 : -1; tx = X + hx * 3 + rx * side * 3.3; tz = Z + hz * 3 + rz * side * 3.3; vT = sp + clamp(Math.hypot(a.x - tx, a.z - tz) * 0.9 - 2, -5, 10); a.tactic = side > 0 ? 'right' : 'left'; }
        }
        a.direct(tx, tz, vT);
      }
      else if ((a.repath -= dt) <= 0) {
        a.repath = 0.9 + Math.random() * 0.3; a.tactic = anySee ? 'route' : 'search';
        let tx = lastX, tz = lastZ; if (!anySee && seenT > 2) { const R = pu.searchR || 80, an = a.x * 0.13 + i * 2.1 + seenT * 0.4; tx += Math.sin(an) * R * 0.7; tz += Math.cos(an) * R * 0.7; }     // searching inside the circle round the last sighting
        if (!a.setPath(tx, tz)) a.direct(tx, tz, 12);
      }
      a.step(dt);
      if (d > 700 && !a.sees) { release(a); }
    }
    for (let i = pu.blocks.length - 1; i >= 0; i--) { const a = pu.blocks[i]; a.step(dt); if ((a.blockT += dt) > 70 || Math.hypot(a.blockX - X, a.blockZ - Z) > 320) release(a); }
    // reinforcements and roadblocks
    const want = Math.min(UNITS[pu.heat], CAPU[game.settings.quality] || 3);
    if (pu.units.length < want && (anySee || pu.t < 5) && (spawnT -= dt) <= 0) spawnT = spawnUnit('unit') ? 3 : 0.7;      // reinforcements only while you are in sight
    if (pu.heat >= 3 && anySee && (blockT -= dt) <= 0) { blockT = 28; roadblock(); }
    return near;
  }
  function patrolFrame(dt) {
    const p = pxz(), X = p[0], Z = p[1], c = game.car;
    const want = pu.enabled && allowed() && !pu.active ? (game.settings.quality ? 2 : 1) : 0;
    if (pu.patrols.length < want && (patrolT -= dt) <= 0) patrolT = spawnUnit('patrol') ? 4 : 1;
    for (let i = pu.patrols.length - 1; i >= 0; i--) {
      const a = pu.patrols[i]; a.step(dt);
      if (a.mode !== 'path' || a.s >= a.PS[a.n - 1] - 1) wander(a);
      const d = Math.hypot(a.x - X, a.z - Z);
      if (d > 650 || pu.patrols.length > want) { if (!seen(a.x, a.z) || d > 650) release(a); continue; }
    }
    // leaving units drive off and vanish once out of view
    for (let i = pu.units.length - 1; i >= 0; i--) { const a = pu.units[i]; if (a.role !== 'leaving') continue; a.step(dt); a.leaveT += dt; const d = Math.hypot(a.x - X, a.z - Z); if ((!seen(a.x, a.z) && d > 60) || d > 500 || a.leaveT > 40) release(a); }
    // offences, checked five times a second
    if (!pu.enabled || !allowed() || (scanT -= dt) > 0) return; scanT = 0.2;
    if (B.player && B.player.onFoot) return;
    const lim = limitHere(), over = c.speed - lim; if (over <= 15 / MPH) speedT = Math.max(0, speedT - 0.2);
    for (const a of pu.patrols) {
      const d = Math.hypot(a.x - X, a.z - Z); if (d > 70 || !los(a.x, a.z, X, Z, 70)) continue;
      if (over > 15 / MPH) { if ((speedT += 0.2) >= 1.5) { speedT = 0; start(1, 'Speeding: ' + Math.round(c.speed * MPH) + ' in a ' + Math.round(lim * MPH), a); } else if (speedT <= 0.2) game.toast('Police ahead: slow down'); return; }      // seen speeding for 1.5 s
    }
  }
  game.on('crash', (v) => {
    if (!pu.enabled || pu.active || v < 7 || !allowed()) return; const p = pxz();
    for (const a of pu.patrols) if (Math.hypot(a.x - p[0], a.z - p[1]) < 50 && los(a.x, a.z, p[0], p[1], 50)) { start(1, 'Reckless driving', a); return; }
  });
  game.on('raceStart', () => { end(true); for (const a of pu.patrols.slice()) release(a); });

  pu.debug.roadblock = () => roadblock(); pu.debug.strip = (X, Z, tx, tz) => strip(X, Z, tx, tz, 3.5);      // for tools
  let spec0 = null, jumpX = 0, jumpY = 0;
  game.on('frame', (dt, driving, time) => {
    if (!ready) {
      ai = B.ai; if (!ai || !ai.ready || !game.scene) return; W = game.world;
      spec0 = P.CARS.find((c) => c.id === 'crownvic'); if (!spec0) return; spec = P.makeCar(spec0, false).spec; ready = true; buildLights(); return;
    }
    if (game.mode !== 'drive') return;
    const cam = game.camera, e = cam.matrixWorld.elements, fl = Math.hypot(e[8], e[10]) || 1;
    camX = e[12]; camZ = e[14]; cfx = -e[8] / fl; cfz = -e[10] / fl; cosV = Math.cos(Math.min(3, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + 0.35));
    const step = driving ? Math.min(dt, 0.1) : 0, c = game.car;
    if (pu.active && Math.hypot(c.x - jumpX, c.y - jumpY) > 120) { end(true); game.toast('The police lost track of you'); }      // the map or a reset moved the car
    jumpX = c.x; jumpY = c.y;
    let near = 1e9;
    if (pu.active) {
      if (!allowed()) end(true);
      else if (bustAnim) { if (step) bustFrame(step); }
      else if (step) { near = chaseFrame(step); }
      if (pu.active) hudFrame();
    }
    if (step) { patrolFrame(step); stripFrame(step); }
    for (const a of pool) if (a.on) {
      if (a.barX === undefined && a.view) barOf(a);
      if ((a.role === 'unit' || a.role === 'block') && pu.active) dotOn(a); else dotOff(a);
    }
    drawLights(time);
    let pan = 0; if (pu.active) { const c = game.car; let best = 1e9; for (const a of pu.units) { const dx = a.x - c.x, dy = -a.z - c.y, d = Math.hypot(dx, dy); if (d < best) { best = d; pan = clamp(-Math.sin(Math.atan2(dy, dx) - c.psi) * 0.8, -0.8, 0.8); } } near = Math.min(near, best); }
    sirenFrame(dt, near, pan, pu.active && driving);
    pu.debug.units = pu.units.length; pu.debug.patrols = pu.patrols.length; pu.debug.blocks = pu.blocks.length; pu.debug.evade = evadeT; pu.debug.bust = bustT; pu.debug.near = near;
  });
})();
