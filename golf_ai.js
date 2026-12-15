/* Bloomfield Drift — the AI golfers at Phil Harris (BD.golfAI): one to three playing partners or opponents who walk the course and
   play every shot visibly, on the same ball physics as the player (golf.js exports it as BD.golf.phys: the launch from the lie,
   slope, club and meter error, the flight with spin, drag and wind, the bounce and the roll on each surface, the cup).
   - THE GOLFERS: golf_golfer.js models (Dale, Marcy, Gene), each with its own ball. They wait by the tee until the player has
     teed off, then tee off in turn; after that they play ready golf: whoever is at the ball and away (farthest from the pin)
     plays when nobody else is swinging or has a ball in the air and the player is not addressing. An AI never hits while the
     player stands in its line of fire (it waits up to 8 s, then calls "Fore!"). They walk to their balls (a run or a ride, unseen,
     when far from the camera), address (think, waggle), swing with the meter's rhythm (backswing to the planned power, a pause,
     the downswing; the ball leaves at impact), hold the finish, pick up at the max-strokes limit and wait beside the green when
     done. Rules as the player's: water = +1 and a drop near the crossing, OOB = stroke and distance.
   - THE PLANNER (once per shot, at address, ~10-40 ms): putts are read by simulating the roll on the real green (aim and speed
     iterated so the ball dies 35 cm past the cup); full shots try the clubs that fit, solve the power by bisection on the
     simulated rest point (real terrain, the round's wind), score each candidate by its distance to the target plus penalties for
     water, OOB, bunkers and rough, and correct the aim for the wind's push. Par 4 and 5 tee shots aim at the hole's dogleg point.
   - SKILL ('easy' ~ an 18 handicap, 'club' ~ 10, 'pro' ~ scratch; measured over 9 simulated rounds each: 86, 78 and 69 on the par 68): the execution noise (power, the meter's accuracy error that
     becomes sidespin, aim, putt speed and line) and the odd mishit; the club set (rental, standard, tour) adds its own noise.
   Public: BD.golfAI = { start({ n: 1-3, skill }), end(), startHole(i), update(dt, camPos), busy() (an AI swing or ball in the air),
     holeDone(), fastFinish() (plays out the hole instantly), watching() (the agent whose shot the camera should show, or null),
     skipWatch(), list (agents: { name, card[], stroke, pen, skins, state, ball, ... }), save(), load(o), SKILL }.
   golf.js drives it (update from its frame, the turn rules, the camera, scoring, the card); it touches no DOM. ponytail: AIs walk
   straight lines (through trees and over ponds); a path along the hole's centre line and around water is the upgrade. */
(function () {
  'use strict';
  const T = window.THREE, B = (window.BD = window.BD || {});
  if (!T) return;
  const hyp = Math.hypot, PI = Math.PI, DEG = PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SKILL = {
    easy: { pw: 0.08, acc: 0.14, aim: 2.8, pv: 0.14, pa: 2.2, rd: 0.45, mis: 0.07, set: 'rental', name: 'Weekend' },
    club: { pw: 0.072, acc: 0.13, aim: 2.5, pv: 0.115, pa: 1.75, rd: 0.4, mis: 0.05, set: 'standard', name: 'Club' },
    pro: { pw: 0.052, acc: 0.092, aim: 1.7, pv: 0.085, pa: 1.25, rd: 0.24, mis: 0.015, set: 'tour', name: 'Pro' },
  };
  const WALK = 2.5, JOG = 4.6, RIDE = 9, NEAR_CAM = 75;
  let P = null, built = false, scene = null, skill = SKILL.club, skillId = 'club', watchAg = null, watchHold = 0, foreT = 0;
  const list = [], pool = [];
  let waitMsg = '', quiet = false;
  function say(a, m) { if (quiet) return; const pl = B.player, near = watchAg === a || !pl || !pl.pos || hyp(pl.pos[0] - a.b.x, pl.pos[1] - a.b.y) < 140; if (near && B.game) B.game.toast(m); }
  const pb = { x: 0 };      // the planner's scratch ball (made from P.mkBall at build)
  const R = () => B.golf.state, GW = () => P.GW, C = () => P.C;
  const groundH = (x, y) => (B.game.world ? B.game.world.heightXZ(x, -y) : 0);

  function agent(i) {
    if (pool[i]) return pool[i];
    const look = B.golfer.LOOKS[1 + i], gf = B.golfer.make(look); gf.group.visible = false; scene.add(gf.group);
    const ball = new T.Mesh(new T.SphereGeometry(0.0215 * 2.2, 12, 8), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })); ball.castShadow = true; ball.visible = false; scene.add(ball);
    const a = { i, name: look.name, look, golfer: gf, act: { speed: 0, golf: null }, sw: { kind: 'full', club: '7i', back: 0, t: -1, down: 0.26, x: 0, y: 0, aim: 0 },
      b: P.mkBall(), ballMesh: ball, card: [], stroke: 0, pen: 0, skins: 0, won: 0, state: 'idle', x: 0, y: 0, psi: 0, v: 0, tx: 0, ty: 0, timer: 0, wait: 0, plan: { ci: 0, power: 1, err: 0, aim: 0, putt: false, v: 0 },
      teed: false, done: false, prev: [0, 0], last: { carry: 0, total: 0 }, shotDir: 0, msg: '' };
    pool[i] = a; return a;
  }
  function start(o) {
    o = o || {}; end(); const n = clamp(o.n | 0, 0, 3); skillId = SKILL[o.skill] ? o.skill : 'club'; skill = SKILL[skillId];
    for (let i = 0; i < n; i++) { const a = agent(i); a.x = a.y = 0; a.card.length = 0; a.stroke = 0; a.pen = 0; a.skins = 0; a.won = 0; a.done = false; a.state = 'idle'; a.golfer.group.visible = true; list.push(a); }
    return list.length;
  }
  function end() { for (const a of list) { a.golfer.group.visible = false; a.ballMesh.visible = false; a.state = 'idle'; } list.length = 0; watchAg = null; }
  const tee = () => R().hole.tee, pin = () => R().hole.pin;
  function startHole(i) {
    const h = C().holes[i], d = h.path.length > 1 ? h.path[1] : h.pin, ang = Math.atan2(d[1] - h.tee[1], d[0] - h.tee[0]), lx = -Math.sin(ang), ly = Math.cos(ang);
    for (const a of list) {
      a.stroke = 0; a.pen = 0; a.done = false; a.teed = false; a.state = 'totee'; a.ballMesh.visible = false; a.sw.t = -1; a.wait = 0;
      a.b.x = h.tee[0]; a.b.y = h.tee[1]; a.b.h = groundH(a.b.x, a.b.y) + P.PHYS.R; a.b.mode = 2; a.b.surf = 'tee';
      a.tx = h.tee[0] - Math.cos(ang) * 5 + lx * (3 + a.i * 1.6); a.ty = h.tee[1] - Math.sin(ang) * 5 + ly * (3 + a.i * 1.6);
      if (!a.x && !a.y) { a.x = a.tx; a.y = a.ty; }
    }
  }
  const holeDone = () => list.every((a) => a.done);
  const busy = () => list.some((a) => a.state === 'swing' || a.state === 'flight');

  // ------------------------------------------------------------------ the planner (deterministic simulations on the real course)
  function simFull(a, ci, power, aim, out) {
    const o = pb; o.x = a.b.x; o.y = a.b.y; o.h = a.b.h; o.cup = false;
    P.strokeLaunch(o, P.CLUBS[ci], power, 0, aim, 0, P.SETS[skill.set], false);
    const w = P.windMean(); let n = 0; while (o.mode < 2 && n++ < 2400) P.step(o, 1 / 60, false, w.x, w.y);
    out.x = o.x; out.y = o.y; out.mode = o.mode; out.carry = o.carry; out.surf = o.mode === 3 ? 'water' : GW().surfaceAt(o.x, o.y); return out;
  }
  function simPutt(a, aim, v, p, out) {
    const o = pb, s = GW().surfaceAt(a.b.x, a.b.y); o.x = a.b.x; o.y = a.b.y; o.h = a.b.h; o.surf = s; o.cup = false; P.roll(o, aim, v * (s === 'green' ? 1 : 0.8));
    let n = 0, best = 1e9, side = 0; const cx = Math.cos(aim), cy = Math.sin(aim);
    while (o.mode < 2 && n++ < 900) { P.step(o, 1 / 60, false, 0, 0); const d = hyp(o.x - p[0], o.y - p[1]); if (d < best) { best = d; side = (o.x - p[0]) * -cy + (o.y - p[1]) * cx; } }
    out.x = o.x; out.y = o.y; out.mode = o.mode; out.miss = best; out.side = side; out.along = (o.x - a.b.x) * cx + (o.y - a.b.y) * cy; return out;
  }
  // the hole's centre line (tee, corners, green): arc length at a point's projection, the point at an arc length, distance off it
  const TG = [0, 0];
  function arcAt(P0, x, y) { let bs = 0, bd = 1e18, acc = 0; for (let k = 0; k + 1 < P0.length; k++) { const ax = P0[k][0], ay = P0[k][1], ex = P0[k + 1][0] - ax, ey = P0[k + 1][1] - ay, L = hyp(ex, ey) || 1e-9, t = clamp(((x - ax) * ex + (y - ay) * ey) / (L * L), 0, 1), d = hyp(ax + ex * t - x, ay + ey * t - y); if (d < bd) { bd = d; bs = acc + t * L; } acc += L; } return bs; }
  function pointAt(P0, s, out) { let acc = 0; for (let k = 0; k + 1 < P0.length; k++) { const ax = P0[k][0], ay = P0[k][1], ex = P0[k + 1][0] - ax, ey = P0[k + 1][1] - ay, L = hyp(ex, ey); if (acc + L >= s) { const t = (s - acc) / (L || 1); out[0] = ax + ex * t; out[1] = ay + ey * t; return out; } acc += L; } const q = P0[P0.length - 1]; out[0] = q[0]; out[1] = q[1]; return out; }
  function offLine(P0, x, y) { let bd = 1e18; for (let k = 0; k + 1 < P0.length; k++) { const ax = P0[k][0], ay = P0[k][1], ex = P0[k + 1][0] - ax, ey = P0[k + 1][1] - ay, L2 = ex * ex + ey * ey || 1e-9, t = clamp(((x - ax) * ex + (y - ay) * ey) / L2, 0, 1); bd = Math.min(bd, hyp(ax + ex * t - x, ay + ey * t - y)); } return bd; }
  const r1 = { x: 0, y: 0, mode: 0, carry: 0, surf: '', miss: 0, side: 0, along: 0 };
  const PEN = { water: 45, oob: 55, bunker: 9, rough: 4, path: 1, tee: 0, fairway: 0, green: 0 };
  // ponytail: the whole plan runs in one frame (measured 5-20 ms; up to ~40 ms for a long breaking putt), once per AI shot at address; spread the candidate sims over frames if it shows as a hitch
  function plan(a) {
    const p = pin(), g = GW(), d = hyp(p[0] - a.b.x, p[1] - a.b.y), surf = g.surfaceAt(a.b.x, a.b.y), pl = a.plan, aim0 = Math.atan2(p[1] - a.b.y, p[0] - a.b.x);
    if (surf === 'green' || (d < 11 && (surf === 'fairway' || surf === 'tee'))) {      // putt: read speed and line
      pl.putt = true; pl.ci = P.CLUBS.length - 1; let aim = aim0, v = Math.sqrt(2 * P.SURF.green.roll * (d + 0.35));
      for (let it = 0; it < 6; it++) {
        let lo = 0.1, hi = 14; for (let k = 0; k < 11; k++) { v = (lo + hi) / 2; simPutt(a, aim, v, p, r1); if (r1.along < d + 0.35) lo = v; else hi = v; }
        simPutt(a, aim, v, p, r1); if (Math.abs(r1.side) < 0.02) break; aim -= Math.atan2(r1.side, Math.max(d, 0.5)) * 0.9;
      }
      pl.aim = aim; pl.v = v; pl.power = clamp(v / 5.5, 0.12, 1.1); return pl;
    }
    pl.putt = false;
    // the target: the pin when a club reaches it, else the point of the hole's centre line one long shot further on
    const h = R().hole, onTee = surf === 'tee', reach = P.CLUBS[onTee ? 0 : 1].carry * P.lieFactor(surf, P.CLUBS[onTee ? 0 : 1]) * 1.06; let tg = p;
    if (d > reach && h.path && h.path.length > 1) { const s0 = arcAt(h.path, a.b.x, a.b.y); tg = pointAt(h.path, s0 + reach * 0.97, TG); }
    const td = hyp(tg[0] - a.b.x, tg[1] - a.b.y), aimT = Math.atan2(tg[1] - a.b.y, tg[0] - a.b.x), toPin = tg === p;
    let best = 1e18, bc = P.CLUBS.length - 2, bp = clamp(td / Math.max(20, P.CLUBS[P.CLUBS.length - 2].carry), 0.15, 1), ba = aimT;
    for (let ci = 0; ci < P.CLUBS.length - 1; ci++) {
      const c = P.CLUBS[ci]; if (c.id === 'Dr' && !onTee) continue;
      const car = c.carry * P.lieFactor(surf, c); if (car < td * (toPin ? 0.55 : 0.6) - 8 || (toPin && car > td * 1.6 + 25 && !c.wedge)) continue;
      let power = 1;
      if (toPin) { let lo = 0.15, hi = 1.0; simFull(a, ci, 1, aimT, r1); if (hyp(r1.x - a.b.x, r1.y - a.b.y) > td) { for (let k = 0; k < 8; k++) { power = (lo + hi) / 2; simFull(a, ci, power, aimT, r1); if (hyp(r1.x - a.b.x, r1.y - a.b.y) < td) lo = power; else hi = power; } power = (lo + hi) / 2; } }
      simFull(a, ci, power, aimT, r1);
      const off = h.path && !toPin ? Math.max(0, offLine(h.path, r1.x, r1.y) - 12) : 0;
      let sc = hyp(r1.x - tg[0], r1.y - tg[1]) + (PEN[r1.surf] || 0) + (r1.mode === 3 ? 45 : 0) + off * 0.8 + (power < 0.55 && !c.wedge && c.id !== 'PW' && c.id !== '9i' ? 8 : 0);
      if (sc < best) { best = sc; bc = ci; bp = power; }
    }
    // aim: one correction for the wind's push and the slope (the miss across the line, at the target's distance)
    simFull(a, bc, bp, aimT, r1); const cx = Math.cos(aimT), cy = Math.sin(aimT), side = (r1.x - a.b.x) * -cy + (r1.y - a.b.y) * cx, along = Math.max(5, (r1.x - a.b.x) * cx + (r1.y - a.b.y) * cy);
    ba = aimT - Math.atan2(side, along);
    pl.ci = bc; pl.power = bp; pl.aim = ba; pl.v = 0; return pl;
  }

  // ------------------------------------------------------------------ playing a shot
  function stance(a) { const f = a.sw.aim - PI / 2, off = B.golfer.stanceOffset(a.sw.club, a.sw.kind, a.look.h); a.tx = a.b.x - Math.cos(f) * off; a.ty = a.b.y - Math.sin(f) * off; }
  function aimAtPin(a) { const p = pin(); a.sw.aim = Math.atan2(p[1] - a.b.y, p[0] - a.b.x); const d = hyp(p[0] - a.b.x, p[1] - a.b.y), s = GW().surfaceAt(a.b.x, a.b.y); a.sw.club = s === 'green' ? 'Pt' : d > 200 ? 'Dr' : '7i'; a.sw.kind = B.golfer.kindFor(a.sw.club, d, s === 'green'); a.sw.x = a.b.x; a.sw.y = a.b.y; }
  function address(a) {
    const pl = plan(a), c = P.CLUBS[pl.ci], d = hyp(pin()[0] - a.b.x, pin()[1] - a.b.y);
    a.sw.club = c.id; a.sw.kind = B.golfer.kindFor(c.id, d, pl.putt); a.sw.down = B.golfer.downTime(a.sw.kind); a.sw.aim = pl.aim; a.sw.x = a.b.x; a.sw.y = a.b.y; a.sw.back = 0; a.sw.t = -1;
    // execution: the skill's errors
    const g = P.gauss, sk = skill; let power = pl.power, err = clamp(g() * sk.acc, -0.25, 0.25), aim = pl.aim + g() * sk.aim * DEG;
    // putts: speed, the read of the break, the stroke's line; part swings are harder to judge than full ones
    if (pl.putt) { const direct = Math.atan2(pin()[1] - a.b.y, pin()[0] - a.b.x); let brk = pl.aim - direct; brk = Math.atan2(Math.sin(brk), Math.cos(brk)); pl.v *= 1 + g() * sk.pv; aim = direct + brk * (1 + g() * sk.rd) + g() * sk.pa * DEG; err = 0; }
    else { power = clamp(power * (1 + g() * sk.pw * (1 + 1.2 * (1 - Math.min(1, power)))), 0.05, 1.1); if (Math.random() < sk.mis) { power *= 0.55; err += (Math.random() < 0.5 ? -1 : 1) * 0.12; } }
    pl.power = power; pl.err = err; pl.aim = aim;
    stance(a); a.state = hyp(a.tx - a.x, a.ty - a.y) > 0.4 ? 'go' : 'address'; a.timer = 1.1 + Math.random() * 0.7; a.wait = 0;
    if (!watchAg && P.wantWatch(a)) { watchAg = a; watchHold = 1.4; }
  }
  function launch(a) {
    const pl = a.plan, o = a.b, p = pin(); a.prev[0] = o.x; a.prev[1] = o.y; a.stroke++; a.shotDir = pl.aim;
    o.cup = true; o.cupX = p[0]; o.cupY = p[1];
    const s = GW().surfaceAt(o.x, o.y); o.surf = s;
    if (pl.putt) P.roll(o, pl.aim, pl.v * (s === 'green' ? 1 : 0.8));
    else P.strokeLaunch(o, P.CLUBS[pl.ci], pl.power, pl.err, pl.aim, 0, P.SETS[skill.set], true);
    a.state = 'flight'; a.teed = true; a.ballMesh.visible = true; a.acc = 0; if (watchAg === a) P.trail(o, true);
    const cam = B.game.camera, dc = cam ? hyp(cam.position.x - o.x, cam.position.z + o.y) : 0;
    if (dc < 60) { const v = (1 - dc / 60) * 0.4; if (pl.putt) P.snd(1400, 0.015, v * 0.6); else { P.snd(P.CLUBS[pl.ci].wood ? 180 : 240, 0.03, v); P.snd(2200, 0.01, v * 0.3); } }
    if (B.game) B.game.emit('golfAiShot', a.name, P.CLUBS[pl.ci].id);
  }
  function settle(a) {
    const o = a.b, m = o.mode, mx = P.maxStrokes();
    if (m !== 4) { a.last.carry = o.carry; a.last.total = hyp(o.x - o.x0, o.y - o.y0); }
    if (o.carry > 1 && Number.isFinite(o.landX) && !quiet) P.landMark(o.landX, o.landY, a.look.shirt);
    if (m === 4) { holeOut(a, a.stroke, false); return; }
    if (m === 3) { a.stroke++; a.pen++; say(a, a.name + ': water, +1'); const p = pin(), d = hyp(p[0] - o.dryX, p[1] - o.dryY) || 1; let x = o.dryX + (o.dryX - p[0]) / d * 2, y = o.dryY + (o.dryY - p[1]) / d * 2; if (!Number.isFinite(x) || GW().surfaceAt(x, y) === 'water') { x = a.prev[0]; y = a.prev[1]; } put(a, x, y); }
    else if (GW().surfaceAt(o.x, o.y) === 'oob') { a.stroke++; a.pen++; put(a, a.prev[0], a.prev[1]); say(a, a.name + ': out of bounds'); }
    if (mx && a.stroke >= mx) { holeOut(a, mx, true); return; }
    a.state = 'walk'; aimAtPin(a); stance(a);
  }
  function put(a, x, y) { const o = a.b; o.x = x; o.y = y; o.h = groundH(x, y) + P.PHYS.R; o.vx = o.vy = o.vh = 0; o.mode = 2; o.surf = GW().surfaceAt(x, y); }
  function holeOut(a, n, pick) {
    const R0 = R(); a.card[R0.holeIdx] = n; a.done = true; a.state = 'done'; a.ballMesh.visible = false; const d0 = n - R0.hole.par; say(a, a.name + (pick ? ': picked up' : n === 1 ? ': hole in one!' : ': ' + (d0 <= -2 ? 'eagle' : d0 === -1 ? 'birdie' : d0 === 0 ? 'par' : d0 === 1 ? 'bogey' : '+' + d0) + ' (' + n + ')'));
    // a waiting spot beside the green, off the line of play
    const p = pin(), h = R0.hole, q = h.path.length > 1 ? h.path[h.path.length - 2] : h.tee, ang = Math.atan2(p[1] - q[1], p[0] - q[0]), sd = a.i % 2 ? 1 : -1;
    for (const k of [1, -1]) { const x = p[0] - Math.sin(ang) * sd * k * (11 + a.i * 1.4) + Math.cos(ang) * 4, y = p[1] + Math.cos(ang) * sd * k * (11 + a.i * 1.4) + Math.sin(ang) * 4; const s = GW().surfaceAt(x, y); a.tx = x; a.ty = y; if (s !== 'water' && s !== 'bunker' && s !== 'oob') break; }
    if (B.game) B.game.emit('golfAiHoled', a.name, n);
  }

  // ------------------------------------------------------------------ turn rules
  function playerBusy() { const ph = R().phase; return ph === 'address' || ph === 'power' || ph === 'acc' || ph === 'strike' || ph === 'flight'; }
  function inLine(a) {            // the player stands in front of this AI's shot
    const pl = B.player; if (!pl || !pl.pos) return false; const dx = pl.pos[0] - a.b.x, dy = pl.pos[1] - a.b.y, d = hyp(dx, dy); if (d < 3 || d > (a.plan.putt ? 8 : 230)) return false;
    let da = Math.atan2(dy, dx) - a.plan.aim; da = Math.atan2(Math.sin(da), Math.cos(da)); return Math.abs(da) < (a.plan.putt ? 0.12 : 0.3);
  }
  function nextUp() {             // the agent that may play now, or null
    if (busy() || playerBusy()) return null; const R0 = R(), p = pin(); let best = null, bd = -1;
    if (list.some((a) => a.state === 'address' || a.state === 'go')) return null;
    for (const a of list) {
      if (a.state !== 'ready' && a.state !== 'tee') continue;
      if (!a.teed) { if (R0.stroke < 1 && !(R0.card[R0.holeIdx] >= 0)) continue; if (list.some((o) => o.i < a.i && !o.teed && !o.done)) continue; return a; }
      const d = hyp(p[0] - a.b.x, p[1] - a.b.y); if (d > bd) { bd = d; best = a; }
    }
    return best;
  }

  // ------------------------------------------------------------------ per frame
  function update(dt, cam) {
    waitMsg = '';
    if (!list.length) return;
    const up = nextUp(); if (up) address(up);
    const cx = cam ? cam.x : 0, cz = cam ? cam.z : 0, q = B.game.settings ? B.game.settings.quality : 2;
    for (const a of list) {
      const dc = hyp(cx - a.x, cz + a.y); let speed = 0;
      switch (a.state) {
        case 'totee': case 'walk': case 'go': case 'done': {
          const dx = a.tx - a.x, dy = a.ty - a.y, d = hyp(dx, dy);
          if (d < 0.08) { if (a.state === 'walk') a.state = 'ready'; else if (a.state === 'totee') a.state = 'tee'; else if (a.state === 'go') a.state = 'address'; }
          else { const v = dc > NEAR_CAM ? RIDE : d > 45 ? JOG : WALK, st = Math.min(d, v * dt); speed = d > 0.3 ? v : 1; a.x += dx / d * st; a.y += dy / d * st; if (d > 0.6) { let da = Math.atan2(dy, dx) - a.psi; da = Math.atan2(Math.sin(da), Math.cos(da)); a.psi += da * Math.min(1, dt * 8); } }
          if (d < 0.6 && (a.state === 'walk' || a.state === 'go')) { let da = a.sw.aim - PI / 2 - a.psi; da = Math.atan2(Math.sin(da), Math.cos(da)); a.psi += da * Math.min(1, dt * 6); }
          break;
        }
        case 'tee': { const p = pin(); let da = Math.atan2(p[1] - a.y, p[0] - a.x) - a.psi; da = Math.atan2(Math.sin(da), Math.cos(da)); a.psi += da * Math.min(1, dt * 3); break; }
        case 'ready': { let da = a.sw.aim - PI / 2 - a.psi; da = Math.atan2(Math.sin(da), Math.cos(da)); a.psi += da * Math.min(1, dt * 6); break; }
        case 'address': {
          a.x += (a.tx - a.x) * Math.min(1, dt * 6); a.y += (a.ty - a.y) * Math.min(1, dt * 6); a.psi = a.sw.aim - PI / 2;
          if (playerBusy()) { a.state = a.teed ? 'ready' : 'tee'; break; }
          if (inLine(a)) { a.wait += dt; if (a.wait > 8 && foreT <= 0) { foreT = 6; if (B.game) B.game.toast(a.name + ': "Fore!"'); } else if (a.wait <= 8) { waitMsg = a.name + ' is waiting for you to clear the line'; break; } }
          if ((a.timer -= dt) <= 0) { a.state = 'swing'; a.sw.back = 0; a.timer = 0; a.wait = 0; }
          break;
        }
        case 'swing': {
          const sw = a.sw;
          if (sw.t < 0) { const top = a.plan.power; if (sw.back < top) sw.back = Math.min(top, sw.back + dt * 1.35); else if ((a.timer += dt) > 0.12) { sw.t = 0; } }
          else { sw.t += dt; if (sw.t >= sw.down) launch(a); }
          break;
        }
        case 'flight': {
          const o = a.b, w = P.windNow(); a.acc = Math.min((a.acc || 0) + dt, 0.25);
          while (a.acc >= P.PHYS.dt && o.mode < 2) { P.step(o, P.PHYS.dt, false, w.x, w.y); a.acc -= P.PHYS.dt; }
          if (watchAg === a) P.trail(o, false);
          if (o.mode >= 2) { settle(a); if (watchAg === a) watchHold = 1.4; }
          break;
        }
      }
      if (a.sw.t >= 0 && a.state !== 'swing') { a.sw.t += dt; if (a.sw.t > 2.6) a.sw.t = -1; }
      a.v = speed;
      // the model: stance while addressing, swinging and holding the finish
      const st = a.state === 'address' || a.state === 'swing' || (a.sw.t >= 0 && a.sw.t < 2.4);
      if (!st && (a.state === 'ready')) speed = 0;
      a.act.speed = st ? 0 : speed; a.act.golf = st ? a.sw : null;
      const far = dc > (q >= 2 ? 300 : q >= 1 ? 200 : 140);
      a.golfer.group.visible = !far;
      if (!far) { a.golfer.update(dt, a.act); a.golfer.group.position.set(a.x, groundH(a.x, a.y), -a.y); a.golfer.group.rotation.y = a.psi; a.golfer.setShadow(dc < (q >= 2 ? 60 : 30)); }
      const showBall = !a.done && (a.teed || a.state === 'address' || a.state === 'swing' || a.state === 'go'); a.ballMesh.visible = showBall;
      if (showBall) { const o = a.b; a.ballMesh.position.set(o.x, o.h, -o.y); const s = Math.max(1, hyp(cx - o.x, cz + o.y) / 30); a.ballMesh.scale.set(s, s, s); }
    }
    if (foreT > 0) foreT -= dt;
    // the camera follows an AI's shot (golf.js decides whether to use it)
    if (watchAg) { const s = watchAg.state; if (s === 'flight' || s === 'swing' || s === 'address' || s === 'go') watchHold = 1.4; else if ((watchHold -= dt) <= 0) watchAg = null; }
  }
  function fastFinish() {          // play out every unfinished AI's hole now, without animation
    quiet = true; watchAg = null;
    for (const a of list) {
      let guard = 0;
      while (!a.done && guard++ < 40) {
        if (a.state === 'flight') { const o = a.b, w = P.windMean(); let n = 0; while (o.mode < 2 && n++ < 60 * 120) P.step(o, P.PHYS.dt, false, w.x, w.y); settle(a); continue; }
        address(a); a.sw.t = -1; launch(a);
      }
      a.sw.t = -1; a.x = a.tx; a.y = a.ty;
    }
    watchAg = null; quiet = false;
  }
  function save() { return list.map((a) => ({ i: a.i, card: a.card.slice(), stroke: a.stroke, pen: a.pen, skins: a.skins, won: a.won, done: a.done, teed: a.teed, ball: [a.b.x, a.b.y], pos: [a.x, a.y] })); }
  function load(arr, sk) {
    if (!Array.isArray(arr) || !arr.length) return; start({ n: arr.length, skill: sk });
    arr.forEach((o, k) => { const a = list[k]; if (!a) return; a.card.length = 0; a.card.push(...(o.card || [])); a.skins = o.skins || 0; a.won = o.won || 0; a.x = o.pos ? o.pos[0] : 0; a.y = o.pos ? o.pos[1] : 0; a._restore = o; });
  }
  function restoreHole() {         // after load + startHole: put each agent's ball back where it lay
    for (const a of list) { const o = a._restore; if (!o) continue; a._restore = null; a.stroke = o.stroke || 0; a.pen = o.pen || 0;
      if (o.done) { a.done = true; a.state = 'done'; a.tx = a.x; a.ty = a.y; } else if (o.teed) { a.teed = true; put(a, o.ball[0], o.ball[1]); a.state = 'walk'; aimAtPin(a); stance(a); a.ballMesh.visible = true; } }
  }

  function build() {
    P = B.golf.phys; scene = B.game.scene; const t = P.mkBall(); for (const k in t) pb[k] = t[k];
    built = true;
  }
  B.golfAI = {
    start, end, startHole, update, busy, holeDone, fastFinish, save, load, restoreHole, SKILL, list,
    watching: () => watchAg, get waitMsg() { return waitMsg; }, skipWatch() { watchAg = null; watchHold = 0; }, get skill() { return skillId; }, get ready() { return built; },
    debug: { plan, simFull, simPutt,
      trial(x, y, sk, n) {        // n shots from (x, y) at a skill, headless: [{ x, y, mode, stroke }] (calibration)
        const a = agent(0), was = skill, wasId = skillId, res = []; skill = SKILL[sk] || skill; quiet = true;
        for (let k = 0; k < (n || 1); k++) { put(a, x, y); a.stroke = 0; a.teed = true; address(a); launch(a); const o = a.b, w = P.windMean(); let m = 0; while (o.mode < 2 && m++ < 60 * 120) P.step(o, P.PHYS.dt, false, w.x, w.y); res.push({ x: o.x, y: o.y, mode: o.mode, surf: GW().surfaceAt(o.x, o.y), club: P.CLUBS[a.plan.ci].id }); }
        a.state = 'idle'; a.ballMesh.visible = false; skill = was; skillId = wasId; quiet = false; watchAg = null; return res;
      } },
  };
  let tries = 0;
  (function wait() { if (B.golf && B.golf.ready && B.golf.phys && B.golfer && B.game && B.game.scene) { try { build(); } catch (e) { console.error('golf AI failed to build', e); } } else if (tries++ < 600) setTimeout(wait, 200); })();
})();
