/* Bloomfield Drift — career events around the real town (BD.events). Every event has a marker in the world (a coloured beam and
   ring), a dot on the minimap and on the map (T) and the career page, and pays through BD.career.reward.
   Types (TYPES): race     the preset races (game.js PRESETS), medals on average speed over the course's gate-to-gate length;
                  trial    time trials on real streets (Downtown Grid, East Spring Street, Furnace Road, Railroad Street,
                           North Washington Street), bronze / silver / gold times;
                  street   the RIVAL LADDER: five street races against named rivals (RIVALS: Cody Briggs, Dust Harker, Kayla Moore,
                           Ray Tolliver, Vance Kettering), each with a car and a way of driving (grip, pace, how close they run to
                           you), BD.ai agents on the race's gates; a rubber band of at most 4 % (at 120 m); each rung opens when the
                           one before it is won; the last is the Courthouse Crown, two night laps of downtown; pays by place;
                  delivery job boards at real businesses (Ruler Foods, Genevas Pizza, NAPA Auto Parts, the feed store, the hardware
                           store): drive the load to another real place against the clock; crashes damage the load and the pay;
                  taxi     taxi stands (courthouse square, Huck's, Dollar General): pick a fare up nearby and drive them to a real
                           place; calm fares tip for a smooth ride, fares in a hurry tip for time;
                  drift    challenges.js's eight drift zones (score tiers = its stars; the career pays each new star).
   Race, trial and street events run on game.js's race system (BD.game.startRace with a course object: gates, countdown, ghost,
   splits, finish screen); the events add the medal, the rivals and the payout. Business names appear only as plain text.
   Featured (e.featured): the Taco Bell Run (night) and the Courthouse Crown head the career page.
   Course starts that snap onto a cross street slide along the first leg (startAlong). Job pay grows 7 % a career level.
   Starting: park inside a marker (under 5 m/s) and press F, pad D-pad up, or click the card; the career page's Start goes there.
   HUD: the prompt card (bottom centre), the job box (top centre: where to, time left, damage or comfort), the race position under
   the race timer, a compass ring on the minimap (N E S W and a gold pointer to the current objective: a job's stop or a map target).
   Public: BD.events = { TYPES, list, byId, start(e, go), showOnMap(e), describe(e), drawMap(ctx, unit), job (live job or null),
     rivals, objective [x, y] | null, cancelJob() }. Events emitted on BD.game: 'jobStart' (e), 'jobDone' (e, pay), 'jobFail' (e, why).
   Free play (BD.game.playMode 'free'): none of it. No markers, prompts, map dots or starts; the minimap compass keeps N E S W.
   Listens: raceStart / raceFinish / raceQuit, crash, zone, busted (pursuit.js), frame. Draws 3 calls: event beams and rings
   (two InstancedMeshes) and the objective beam. No per-frame allocations. */
(function () {
  'use strict';
  const T = THREE, B = (window.BD = window.BD || {});
  const game = B.game; if (!game) return;
  const $ = (id) => document.getElementById(id), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), MPH = 2.23694;
  const TYPES = {
    race: { label: 'Race', color: '#f2c230', key: 'R' },
    trial: { label: 'Time trial', color: '#f6ead3', key: 'T' },
    street: { label: 'Street race', color: '#c8202b', key: 'S' },
    drift: { label: 'Drift zone', color: '#e58a1f', key: 'D' },
    delivery: { label: 'Delivery job', color: '#7fc48d', key: '$' },
    taxi: { label: 'Taxi stand', color: '#5fb3d9', key: 'X' },
  };
  // v: average speed (m/s) over the straight gate-to-gate length for bronze, silver, gold
  const DEF = [
    { id: 'p-square', type: 'race', lvl: 1, pay: 250, rep: 14, v: [8, 10, 12] },
    { id: 'p-town', type: 'race', lvl: 1, pay: 320, rep: 16, v: [12, 15, 17.5] },
    { id: 'p-main', type: 'race', lvl: 2, pay: 420, rep: 20, v: [20, 25, 29] },
    { id: 'p-cold', type: 'race', lvl: 3, pay: 480, rep: 22, v: [14, 17, 20] },
    { id: 'p-hwy', type: 'race', lvl: 4, pay: 600, rep: 26, v: [22, 27, 31] },
    { id: 'p-taco', type: 'race', lvl: 4, pay: 1800, rep: 70, v: [24, 28, 31], featured: 'Featured night event: from the Linton Taco Bell over the White River and home down US 231, after dark' },
    { id: 'tt-grid', type: 'trial', name: 'Downtown Grid', street: 'Franklin, Davis, Seminary and Main', lvl: 1, pay: 260, rep: 12, laps: 1, v: [11, 13.5, 16], pts: [[-51, 57], [-51, -143], [-51, -336], [-266, -335], [-248, -143], [-248, 58]] },
    { id: 'tt-spring', type: 'trial', name: 'East Spring Street', street: 'East Spring Street', lvl: 1, pay: 220, rep: 10, laps: 0, v: [16, 20, 24], pts: [[50, -44], [126, -44], [294, -48], [619, -226], [665, -259]] },
    { id: 'tt-north', type: 'trial', name: 'North Washington Street', street: 'North Washington Street', lvl: 2, pay: 300, rep: 14, laps: 0, v: [18, 22, 26], pts: [[51, 174], [56, 234], [65, 388], [70, 477], [73, 880]] },
    { id: 'tt-rail', type: 'trial', name: 'Railroad Street', street: 'Railroad Street', lvl: 3, pay: 340, rep: 16, laps: 0, v: [16, 20, 24], pts: [[-322, -844], [-414, -796], [-754, -612], [-1134, -384]] },
    { id: 'tt-furnace', type: 'trial', name: 'Furnace Road', street: 'Furnace Road', lvl: 4, pay: 420, rep: 20, laps: 0, v: [20, 25, 29], pts: [[331, -1147], [609, -1152], [906, -1291], [1176, -1247], [1578, -1115], [1785, -1280]] },      // gates on Furnace Road's own vertices
    // the rival ladder: each rung needs the one before it won; the boss of a rung is its first rival
    { id: 'sr-hollar', type: 'street', rung: 1, name: 'Sand Hollar Drag', street: 'Sand Hollar Road', lvl: 1, pay: [500, 250, 100], rep: [30, 14, 6], laps: 0, rivals: ['dust', 'cody'], pts: [[73, 880], [500, 873], [940, 866]] },
    { id: 'sr-lincoln', type: 'street', rung: 2, name: 'Lincoln Drive Run', street: 'Lincoln Drive', lvl: 2, pay: [700, 320, 120], rep: [38, 16, 6], laps: 0, rivals: ['kayla', 'cody'], pts: [[-515, 486], [-276, 941], [-274, 1231]] },
    { id: 'sr-seminary', type: 'street', rung: 3, name: 'Seminary Street Showdown', street: 'Seminary, South, Lewis and Main', lvl: 3, pay: [1000, 450, 180], rep: [48, 20, 8], laps: 2, rivals: ['ray', 'dust', 'kayla'], pts: [[-248, 58], [-248, -143], [-250, -242], [-404, -241], [-404, -43], [-403, 58]] },
    { id: 'sr-washington', type: 'street', rung: 4, name: 'Washington Street Sprint', street: 'South Washington Street', lvl: 4, pay: [1400, 600, 240], rep: [60, 26, 10], laps: 0, rivals: ['vance', 'ray', 'kayla'], pts: [[49, -243], [49, -425], [84, -610], [188, -834]] },
    { id: 'sr-final', type: 'street', rung: 5, name: 'The Courthouse Crown', street: 'Main, Washington, South and Seminary, at night', lvl: 5, pay: [3500, 1200, 450], rep: [130, 50, 20], laps: 2, night: true, rivals: ['vance', 'ray', 'kayla'], pts: [[50, 57], [49, -243], [-155, -242], [-250, -242], [-248, -143], [-248, 58]],
      featured: 'The ladder final: two night laps of downtown against Vance Kettering for the Courthouse Crown' },
    { id: 'dl-ruler', type: 'delivery', name: 'Ruler Foods groceries', at: 'Ruler Foods', lvl: 1, cargo: 'groceries', v: 11 },
    { id: 'dl-pizza', type: 'delivery', name: 'Genevas Pizza, hot', at: 'Genevas Pizza', lvl: 1, cargo: 'hot pizza', v: 13.5, hot: true },
    { id: 'dl-napa', type: 'delivery', name: 'NAPA Auto Parts run', at: 'NAPA Auto Parts', lvl: 2, cargo: 'auto parts', v: 12 },
    { id: 'dl-feed', type: 'delivery', name: 'Feed store eggs', at: 'Holtsclaw Standard feed store', lvl: 3, cargo: 'eggs', v: 11, fragile: true },
    { id: 'dl-hardware', type: 'delivery', name: 'Hardware store glass', at: 'Bloomfield Supply & Hardware', lvl: 3, cargo: 'window glass', v: 11, fragile: true },
    { id: 'tx-square', type: 'taxi', name: 'North Washington taxi stand', at: 'Northwest Bank', lvl: 1 },
    { id: 'tx-hucks', type: 'taxi', name: "Huck's taxi stand", at: "Huck's Food and Fuel", lvl: 2 },
    { id: 'tx-dg', type: 'taxi', name: 'Dollar General taxi stand', at: 'Dollar General', lvl: 3 },
  ];
  // street-race rivals (fictional): car, paint, how they drive (grip m/s2, top speed and power factors, how far ahead they look for you and
  // how far they swerve: a short look and a small swerve means they lean on you), and what they say
  const RIVALS = {
    cody: { name: 'Cody Briggs', car: 'dart', color: 0x3aa0c8, style: 'Clean but green', alat: 6.8, v: 0.86, acc: 0.95, look: 30, swerve: 2.6, hi: 'Cody Briggs: "First race? Me too, sort of."', lo: 'Cody Briggs: "Good race. I need a faster car."' },
    dust: { name: 'Dustin "Dust" Harker', car: 'ranger', color: 0x7a1f2b, style: 'Aggressive: leans on you and brakes late', alat: 7.3, v: 1.0, acc: 1.12, decel: 10.5, look: 8, swerve: 0.9, hi: 'Dust Harker: "Keep it off my bumper, city kid."', lo: 'Dust Harker: "Lucky. Real lucky."' },
    kayla: { name: 'Kayla Moore', car: 'miata', color: 0x2f6b3a, style: 'Corner specialist: carries speed through every bend', alat: 8.5, v: 0.93, acc: 1.0, look: 24, swerve: 2.2, hi: 'Kayla Moore: "See you at the first corner. Or not."', lo: 'Kayla Moore: "You brake later than you look like you would."' },
    ray: { name: 'Ray Tolliver', car: 'e300', color: 0x1f4fa8, style: 'Clean and fast: never touches you, never misses an apex', alat: 7.7, v: 1.03, acc: 1.02, look: 32, swerve: 2.8, hi: 'Ray Tolliver: "Clean race. Let\'s keep it that way."', lo: 'Ray Tolliver: "Well driven. Truly."' },
    vance: { name: 'Vance Kettering', car: 'mustang', color: 0x16181d, style: 'The boss: the fastest car on the square, and he knows it', alat: 8.1, v: 1.05, acc: 1.1, decel: 9.5, look: 16, swerve: 1.6, hi: 'Vance Kettering: "The Crown stays on my side of the square."', lo: 'Vance Kettering: "...Take the Crown. For now."' },
  };
  const ZONE_LVL = { sqw: 1, sqe: 1, semi: 1, hwy: 2, spring: 3, cold: 2, north: 2, david: 3 };

  const E = B.events = { debug: { rivalDone: () => rivalDone.slice() }, TYPES, RIVALS, list: [], byId: {}, start, locked, ladderNote, showOnMap, describe, drawMap, job: null, rivals: [], objective: null, cancelJob };
  const car = () => game.car, career = () => B.career, store = game.store;
  const lvl = () => (B.career ? B.career.level() : 99);
  const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
  const dist = (m) => (m * 3.281 < 1000 ? Math.round(m * 3.281 / 10) * 10 + ' ft' : (m / 1609.34).toFixed(1) + ' mi');
  let W = null, M = null, ready = false;

  // ------------------------------------------------------------------ DOM
  const add = (parent, tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent.appendChild(e); return e; };
  add(document.head, 'style').textContent = `
    #evPrompt{position:absolute;left:50%;bottom:0;transform:translateX(-50%);background:var(--panel);border:0;border-radius:5px;padding:7px 16px 8px;text-align:center;box-shadow:inset 0 0 0 1.5px var(--line);color:var(--cream);min-width:240px;max-width:100%}
    #evPrompt .k{font-size:14px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)} #evPrompt .k b{color:var(--c,var(--gold))}
    #evPrompt .n{font:24px/1.15 var(--display);color:var(--cream)} #evPrompt .g{font-weight:700;font-size:16px;color:var(--gold)} #evPrompt.lock .g{color:#f5a392}
    @media (max-width:1260px){body:not(.touch) #evPrompt{bottom:56px}} @media (max-width:920px){body:not(.touch) #evPrompt{bottom:158px}} @media (max-width:600px){#evPrompt{bottom:186px}}
    #evJob{background:var(--panel);border-radius:4px;padding:5px 14px 6px;text-align:center;box-shadow:inset 0 0 0 1.5px var(--line);white-space:nowrap;border-top:3px solid var(--c,var(--gold))}
    #evJob .k{font-size:14px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)} #evJob .k b{color:var(--cream)}
    #evJob .t{font:700 34px/1 var(--text);font-variant-numeric:tabular-nums} #evJob .t.low{color:#f5a392}
    #evJob .m{font-size:15px;letter-spacing:.06em;text-transform:uppercase;color:var(--dim);font-variant-numeric:tabular-nums} #evJob .m b{color:var(--gold)}
    #evPos .nb{font-size:14px;letter-spacing:.06em;color:var(--dim);margin-top:4px;text-align:center}
    #evPos{text-align:center;font:700 18px/1 var(--text);letter-spacing:.08em;text-transform:uppercase;text-shadow:0 1px 4px #000;color:var(--cream)} #evPos b{font:26px/1 var(--display);color:var(--gold)}
    #evCompass{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}`;
  const prompt = add($('stage2'), 'button'); prompt.id = 'evPrompt'; prompt.hidden = true;
  const pK = add(prompt, 'div', 'k'), pN = add(prompt, 'div', 'n'), pG = add(prompt, 'div', 'g');
  const cstack = $('cstack'), jobBox = document.createElement('div'); jobBox.id = 'evJob'; jobBox.hidden = true; $('race').after(jobBox);
  const jK = add(jobBox, 'div', 'k'), jT = add(jobBox, 'div', 't'), jM = add(jobBox, 'div', 'm');
  const posEl = document.createElement('div'); posEl.id = 'evPos'; posEl.hidden = true; jobBox.after(posEl);
  const comp = add($('mini'), 'canvas'); comp.id = 'evCompass'; comp.width = comp.height = 300; const cg = comp.getContext('2d');
  // pause menu: abandon a job
  const bAbandon = document.createElement('button'); bAbandon.className = 'btn'; bAbandon.textContent = 'Abandon job'; bAbandon.hidden = true; bAbandon.onclick = () => { cancelJob('Job abandoned'); game.closePanel(); };
  if ($('pauseExtra')) $('pauseExtra').append(bAbandon);
  if (cstack) void 0;

  // ------------------------------------------------------------------ build (first frame with a world)
  const beamGeo = new T.CylinderGeometry(0.9, 0.9, 46, 10, 1, true).translate(0, 23, 0), ringGeo = new T.TorusGeometry(7, 0.3, 6, 36).rotateX(Math.PI / 2).translate(0, 0.45, 0);
  let beams = null, rings = null, objBeam = null;
  const m4 = new T.Matrix4(), col = new T.Color();
  const placeByName = (n) => { const p = M.places.find((q) => q[2] === n); return p ? [p[0], p[1]] : null; };
  function snap(x, y, maxD) { const r = W.nearestRoad(x, -y, maxD || 150); return r ? [r.x, -r.z, r] : [x, y, null]; }
  function build() {
    W = game.world; M = window.BLOOMFIELD;
    for (const d of DEF) {
      const e = Object.assign({}, d);
      if (e.type === 'race') {
        const c = game.courses.find((q) => q.id === e.id); if (!c) continue;
        e.course = c; e.name = c.name; e.street = c.sub || streetOf(c.pts[0]); e.laps = c.laps;
      } else if (e.type === 'trial' || e.type === 'street') {
        e.course = { id: e.id, name: e.name, sub: TYPES[e.type].label, laps: e.laps, night: !!e.night, pts: e.pts.map((p) => { const s = snap(p[0], p[1]); return [s[0], s[1]]; }), career: true };
        startAlong(e.course.pts);
      } else {
        const p = placeByName(e.at); if (!p) continue; const s = snap(p[0], p[1], 120); e.x = s[0]; e.y = s[1]; e.place = p; e.street = s[2] && s[2].name ? s[2].name : 'Bloomfield';
      }
      if (e.course) { const p = e.course.pts; e.x = p[0][0]; e.y = p[0][1]; e.len = courseLen(e.course); if (e.v) e.times = e.v.map((v) => e.len / v); }
      e.startable = true; e.tiers = e.type !== 'delivery' && e.type !== 'taxi'; E.list.push(e); E.byId[e.id] = e;
    }
    const ch = B.challenges;
    if (ch) for (const z of ch.zones) {
      const e = { id: 'dz-' + z.id, type: 'drift', name: z.name, street: z.kind, lvl: ZONE_LVL[z.id] || 1, zone: z, x: z.X[z.n >> 1], y: -z.Z[z.n >> 1], startable: false, tiers: true };
      E.list.splice(E.list.findIndex((q) => q.type === 'delivery'), 0, e); E.byId[e.id] = e;
      const best = (store.get('ch.zones', {}) || {})[z.id] || 0, stars = best >= z.th[2] ? 3 : best >= z.th[1] ? 2 : best >= z.th[0] ? 1 : 0; if (B.career && stars) B.career.medal(e.id, stars);
    }
    // markers: one beam and one ring per event (instanced, coloured by type), the objective beam
    const n = E.list.length, bm = new T.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide, fog: false }), rm = new T.MeshBasicMaterial({ transparent: true, opacity: 0.75, fog: false });
    beams = new T.InstancedMesh(beamGeo, bm, n); rings = new T.InstancedMesh(ringGeo, rm, n); beams.frustumCulled = rings.frustumCulled = false;
    E.list.forEach((e, i) => { e.i = i; e.X = e.x; e.Z = -e.y; e.H = W.heightXZ(e.X, e.Z); col.set(TYPES[e.type].color).convertSRGBToLinear(); beams.setColorAt(i, col); rings.setColorAt(i, col); m4.makeScale(0, 0, 0); beams.setMatrixAt(i, m4); rings.setMatrixAt(i, m4); e.dot = { x: e.x, y: e.y, c: TYPES[e.type].color, r: 6 }; if (game.playMode !== 'free') game.markers.push(e.dot); });
    game.scene.add(beams, rings);
    objBeam = new T.Group();
    { const b = new T.Mesh(new T.CylinderGeometry(1.3, 1.3, 80, 12, 1, true).translate(0, 40, 0), new T.MeshBasicMaterial({ color: 0xf2c230, transparent: true, opacity: 0.45, depthWrite: false, side: T.DoubleSide, fog: false })); const r = new T.Mesh(new T.TorusGeometry(9, 0.4, 6, 40).rotateX(Math.PI / 2).translate(0, 0.5, 0), new T.MeshBasicMaterial({ color: 0xf2c230, transparent: true, opacity: 0.8, fog: false })); objBeam.add(b, r); }
    objBeam.visible = false; game.scene.add(objBeam);
    ready = true;
  }
  // a start at a junction can snap onto the cross street, and the car would then face across the first leg: slide the start along
  // the first leg, a few metres at a time, until the road under it points at gate 1
  function startAlong(P) {
    const p1 = P[1], ox = P[0][0], oy = P[0][1];
    for (let m = 0; m <= 60; m += 6) {
      const d = Math.hypot(p1[0] - ox, p1[1] - oy) || 1, x = ox + (p1[0] - ox) / d * m, y = oy + (p1[1] - oy) / d * m, r = W.nearestRoad(x, -y, 20); if (!r) continue;
      const ux = (p1[0] - r.x) / (Math.hypot(p1[0] - r.x, p1[1] + r.z) || 1), uy = (p1[1] + r.z) / (Math.hypot(p1[0] - r.x, p1[1] + r.z) || 1);
      if (Math.abs(r.tx * ux - r.tz * uy) > 0.85) { P[0] = [r.x, -r.z]; return; }
    }
  }
  function courseLen(c) { let d = 0; const p = c.pts; for (let i = 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (c.laps) d = (d + Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1])) * c.laps; return d; }
  function streetOf(p) { const r = W.nearestRoad(p[0], -p[1], 60); return r && r.name ? r.name : 'Bloomfield'; }

  function describe(e) {
    const st = B.career ? B.career.state : { medals: {} };
    if (e.type === 'race' || e.type === 'trial') { const best = (store.get('bests', {}) || {})[e.course.id]; return e.street + ' · ' + (e.len / 1609.34).toFixed(1) + ' mi' + (e.laps ? ' · ' + e.laps + (e.laps > 1 ? ' laps' : ' lap') : '') + ' · gold ' + fmt(e.times[2]) + (best ? ' · best ' + fmt(best) : '') + ' · up to $' + Math.round(e.pay * 1.75).toLocaleString(); }
    if (e.type === 'street') return 'Rung ' + e.rung + ' · vs ' + e.rivals.map((r) => RIVALS[r].name).join(', ') + ' · ' + (e.len / 1609.34).toFixed(1) + ' mi' + (e.laps ? ' · ' + e.laps + ' laps' : '') + ' · win $' + e.pay[0].toLocaleString() + (st.medals[e.id] === 3 ? ' · won' : '') + (ladderNote(e) ? ' · ' + ladderNote(e) : '');
    if (e.type === 'drift') { const z = e.zone, best = (store.get('ch.zones', {}) || {})[z.id] || 0; return e.street + ' · stars at ' + z.th.map((v) => v.toLocaleString()).join(' / ') + (best ? ' · best ' + Math.round(best).toLocaleString() : '') + ' · drive in through a gate'; }
    if (e.type === 'delivery') return 'From ' + e.at + ' on ' + e.street + ' · ' + e.cargo + (e.fragile ? ' (fragile: crashes cost double)' : e.hot ? ' (hot: a tight clock)' : '');
    return 'On ' + e.street + ' by ' + e.at + ' · fares across town, tips for a smooth or a quick ride';
  }

  // ------------------------------------------------------------------ objective (minimap rim dot, compass pointer, beam)
  const target = { x: 0, y: 0, c: '#c8202b', r: 10 }; let goal = null;
  function setObjective(x, y, beam) {
    E.objective = goal = x === null ? null : [x, y];
    const i = game.markers.indexOf(target); if (goal && i < 0) game.markers.push(target); else if (!goal && i >= 0) game.markers.splice(i, 1);
    if (objBeam) { objBeam.visible = !!(goal && beam); if (goal) objBeam.position.set(x, W.heightXZ(x, -y), -y); }
  }
  function showOnMap(e) {
    if (game.panel) game.closePanel(); if (game.mode === 'title') $('bDrive').click();
    if (E.job) { game.toast('Finish or abandon the job first'); return; }
    setObjective(e.x, e.y, false); mapTarget = e;
    const dx = e.x - car().x, dy = e.y - car().y, d = Math.hypot(dx, dy), dir = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'][Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) & 7];
    game.toast(e.name + ' · ' + dist(d) + ' ' + dir);
  }
  let mapTarget = null;

  // ------------------------------------------------------------------ starting events
  // ladder: a rung opens once the rung before it is won (medal 3)
  function ladderNote(e) { if (!e.rung || e.rung < 2) return ''; const prev = E.list.find((q) => q.rung === e.rung - 1), st = B.career ? B.career.state : null; return prev && st && st.medals[prev.id] !== 3 ? 'win ' + prev.name + ' first' : ''; }
  function locked(e) { return lvl() < (e.lvl || 1) ? 'Reach level ' + e.lvl : ladderNote(e) ? cap(ladderNote(e)) : ''; }
  function start(e, go) {
    if (!ready || game.playMode === 'free') return;
    const lk = locked(e); if (lk) { game.toast(lk + ' for ' + e.name); return; }
    if (game.race && game.race.state !== 'done') { game.toast('Quit the race first'); return; }
    if (B.golf && B.golf.inRound) { game.toast('Finish or end your golf round first'); return; }
    if (B.pursuit && B.pursuit.active) { game.toast('Lose the police first'); return; }
    if (E.job) cancelJob('Job abandoned');
    if (game.panel) game.closePanel();
    if (e.type === 'race' || e.type === 'trial' || e.type === 'street') { mapTarget = null; setObjective(null); game.startRace(e.course); return; }
    if (e.type === 'drift') { showOnMap(e); return; }
    if (game.mode === 'title') $('bDrive').click();
    if (go) { const r = W.nearestRoad(e.X, e.Z, 60); game.placeCar(e.x, e.y, r ? Math.atan2(-r.tz, r.tx) : 0); }
    startJob(e);
  }

  // ------------------------------------------------------------------ jobs: deliveries and taxi fares
  const PATH = { PX: new Float32Array(4096), PZ: new Float32Array(4096), n: 0 };
  function roadDist(x0, y0, x1, y1) { const L = B.ai && B.ai.ready ? B.ai.path(x0, -y0, x1, -y1, PATH) : 0; return L || Math.hypot(x1 - x0, y1 - y0) * 1.35; }
  function pickPlace(x, y, lo, hi, not) {
    const c = M.places.filter((p) => { const d = Math.hypot(p[0] - x, p[1] - y); return d > lo && d < hi && p[2] !== not && Math.abs(p[0]) < W.PLAY - 40 && Math.abs(p[1]) < W.PLAY - 40; });
    const p = c.length ? c[Math.random() * c.length | 0] : M.places[Math.random() * M.places.length | 0]; const s = snap(p[0], p[1], 120); return { x: s[0], y: s[1], name: p[2] };
  }
  const FARES = [['calm', 'A retired teacher'], ['calm', 'A family with a baby seat'], ['hurry', 'A nurse late for a shift'], ['calm', 'A pastor with a casserole'], ['hurry', 'A student late for class'], ['hurry', 'A farmer who left the stove on'], ['calm', 'A grandmother with groceries']];
  function startJob(e) {
    const j = { e, kind: e.type, phase: 'drop', hold: 0, dmg: 0, comfort: 100, t: 0, limit: 0, from: { x: e.x, y: e.y, name: e.at }, to: null, pay: 0, len: 0, mood: 'calm', who: '' };
    if (e.type === 'taxi') {
      const f = FARES[Math.random() * FARES.length | 0]; j.mood = f[0]; j.who = f[1];
      j.phase = 'pickup'; j.pick = pickPlace(e.x, e.y, 120, 650, e.at); j.to = pickPlace(j.pick.x, j.pick.y, 350, 1700, j.pick.name);
      const d0 = roadDist(e.x, e.y, j.pick.x, j.pick.y); j.len = roadDist(j.pick.x, j.pick.y, j.to.x, j.to.y);
      j.limit = j.t = d0 / 9 + 45; j.fare = Math.round((40 + j.len * 0.17) * payScale());
    } else {
      j.to = pickPlace(e.x, e.y, 350, 1800, e.at); j.len = roadDist(e.x, e.y, j.to.x, j.to.y);
      j.limit = j.t = j.len / e.v + (e.hot ? 12 : 25); j.fare = Math.round((60 + j.len * 0.2) * (e.fragile ? 1.35 : e.hot ? 1.2 : 1) * payScale());
    }
    E.job = j; mapTarget = null; const s = j.phase === 'pickup' ? j.pick : j.to; setObjective(s.x, s.y, true);
    jobBox.style.setProperty('--c', TYPES[e.type].color); jobBox.hidden = false; bAbandon.hidden = false;
    if (e.type === 'taxi') game.toast(j.who + ' is waiting at ' + j.pick.name); else game.toast(cap(e.cargo) + ' for ' + j.to.name + ': ' + dist(j.len));
    game.emit('jobStart', e); beep(784, 0.12); setTimeout(beep, 120, 1047, 0.2);
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const payScale = () => 1 + 0.07 * (Math.min(lvl(), 10) - 1);      // known drivers get the better-paid work: +7 % a level
  const beep = (f, l) => { if (B.audio) B.audio.beep(f, l, 0.22); };
  function cancelJob(why) {
    const j = E.job; if (!j) return; E.job = null; jobBox.hidden = true; bAbandon.hidden = true; setObjective(null);
    if (why) { if (B.career) B.career.toast(why, j.e.name, 'bad'); game.emit('jobFail', j.e, why); }
  }
  function jobFrame(dt) {
    const j = E.job, c = car(), s = j.phase === 'pickup' ? j.pick : j.to, d = Math.hypot(s.x - c.x, s.y - c.y);
    if (!(B.player && B.player.onFoot)) j.t -= dt;
    // ride quality: hard cornering, braking and airtime upset a calm fare
    if (j.kind === 'taxi' && j.phase === 'drop') { const g = Math.hypot(c.axf, c.ayf); if (g > 6.5) j.comfort -= (g - 6.5) * dt * 4; if (c.air) j.comfort -= dt * 20; if (c.speed > 31) j.comfort -= dt * 3; j.comfort = Math.max(0, j.comfort); }
    if (j.t <= 0) {
      if (j.kind === 'taxi' && j.phase === 'drop' && j.mood === 'calm') j.t = 0;      // calm fares wait; the tip shrinks instead
      else { cancelJob(j.kind === 'taxi' ? (j.phase === 'pickup' ? 'The fare took another ride' : 'The fare got out and walked') : 'Too late: ' + j.to.name + ' sent it back'); return; }
    }
    if (d < 13 && c.speed < 3) { j.hold += dt; if (j.hold > 0.7) arrive(j); } else j.hold = 0;
    if ((j.hudT = (j.hudT || 0) - dt) > 0) return; j.hudT = 0.1;      // the box text ten times a second
    const tl = j.t, low = tl < 15 && !(j.kind === 'taxi' && j.mood === 'calm' && j.phase === 'drop');
    setK(jK, TYPES[j.kind].label, j.phase === 'pickup' ? 'Pick up at ' + j.pick.name : 'To ' + j.to.name);
    setTxt(jT, j.kind === 'taxi' && j.mood === 'calm' && j.phase === 'drop' ? 'Comfort ' + Math.round(j.comfort) + '%' : fmt(Math.max(0, tl))); jT.classList.toggle('low', low);
    setTxt(jM, dist(d) + (j.kind === 'delivery' ? ' · load ' + Math.round(100 - j.dmg) + '%' : j.phase === 'drop' ? ' · ' + (j.mood === 'hurry' ? 'in a hurry' : 'comfort ' + Math.round(j.comfort) + '%') : ' · ' + j.who.toLowerCase()) + (d < 40 ? ' · stop here' : ''));
  }
  const cacheT = new Map(); function setTxt(el, v) { if (cacheT.get(el) !== v) { cacheT.set(el, v); el.textContent = v; } }
  function setK(el, a, b) { const v = a + '|' + b; if (cacheT.get(el) === v) return; cacheT.set(el, v); el.textContent = a + ' · '; add(el, 'b', '', b); }
  function arrive(j) {
    j.hold = 0;
    if (j.phase === 'pickup') { j.phase = 'drop'; j.t = j.limit = j.len / (j.mood === 'hurry' ? 13.5 : 10) + 25; j.comfort = 100; setObjective(j.to.x, j.to.y, true); game.toast(j.who + ' gets in: ' + j.to.name + ', please' + (j.mood === 'hurry' ? '. Step on it!' : '. Gently.')); beep(880, 0.15); return; }
    const C = B.career; let pay = j.fare, note;
    if (j.kind === 'delivery') { const bonus = Math.round(j.fare * 0.4 * clamp(j.t / j.limit, 0, 1)); pay = Math.round(j.fare * (1 - j.dmg / 100)) + bonus; note = j.e.cargo + ' to ' + j.to.name + ' · load ' + Math.round(100 - j.dmg) + '% · time bonus $' + bonus; }
    else { const tip = Math.round(j.fare * 0.6 * (j.mood === 'hurry' ? clamp(j.t / j.limit, 0, 1) : j.comfort / 100 * clamp(0.4 + j.t / j.limit, 0.4, 1))); pay = j.fare + tip; note = j.who + ' to ' + j.to.name + ' · tip $' + tip; }
    const rep = Math.round(8 + j.len / 160);
    E.job = null; jobBox.hidden = true; bAbandon.hidden = true; setObjective(null);
    if (C) { C.stat('jobs'); C.stat('events'); C.reward(pay, rep, (j.kind === 'taxi' ? 'Fare complete' : 'Delivered'), note); }
    game.emit('jobDone', j.e, pay); beep(988, 0.12); setTimeout(beep, 110, 1319, 0.25);
  }
  game.on('crash', (v) => {
    const j = E.job; if (!j || v < 3.5) return;
    if (j.kind === 'delivery') { j.dmg = Math.min(100, j.dmg + v * (j.e.fragile ? 5 : 2.5)); if (j.dmg >= 100) cancelJob('The ' + j.e.cargo + ' did not survive'); }
    else if (j.phase === 'drop') j.comfort = Math.max(0, j.comfort - v * 4);
  });
  game.on('busted', () => cancelJob('Busted: the job is off'));

  // ------------------------------------------------------------------ race-based events: medals, rivals, payouts
  let cur = null;
  const byCourse = (id) => E.list.find((e) => e.course && e.course.id === id) || null;
  game.on('raceStart', (course) => { cur = byCourse(course.id); if (cur && locked(cur)) cur = null; if (E.job) cancelJob('Job abandoned for a race'); hideRivals(); if (cur && cur.type === 'street') spawnRivals(cur); posEl.hidden = !(cur && cur.type === 'street'); setObjective(null); mapTarget = null; });
  game.on('raceQuit', () => { hideRivals(); posEl.hidden = true; cur = null; });
  game.on('raceFinish', (t) => {
    const e = cur; if (!e || !B.career) return; const C = B.career;
    C.stat('races');
    if (e.type === 'street') {
      const place = position(true), pay = e.pay[place - 1] || 0, rep = e.rep[place - 1] || 2, tier = Math.max(0, 4 - place); C.medal(e.id, tier);
      if (place === 1) C.stat('wins'); C.stat('events');
      const boss = RIVALS[e.rivals[0]], first = place === 1 && C.medal(e.id + '.won', 1);
      C.reward(pay, rep, place === 1 ? (e.rung === 5 ? 'The Courthouse Crown is yours' : 'You beat ' + boss.name) : ['', '', 'Second place', 'Third place'][place] || place + 'th place', e.name + ' · ' + fmt(t) + (place === 1 ? ' · ' + boss.lo : ''), place === 1 ? 'lvl' : '');
      if (first) { const nx = E.list.find((q) => q.rung === e.rung + 1); if (nx) setTimeout(() => B.career.toast('Rival ladder: next up', nx.name + ' vs ' + RIVALS[nx.rivals[0]].name + (lvl() < nx.lvl ? ' (level ' + nx.lvl + ')' : '')), 1500); }
      posEl.hidden = true; return;
    }
    const tier = t <= e.times[2] ? 3 : t <= e.times[1] ? 2 : t <= e.times[0] ? 1 : 0, gained = C.medal(e.id, tier);
    if (tier) C.stat('events');
    const names = ['No medal', 'Bronze', 'Silver', 'Gold'], next = tier < 3 ? ' · ' + names[tier + 1].toLowerCase() + ' ' + fmt(e.times[tier]) : '';
    C.reward(Math.round(e.pay * (0.25 + 0.5 * gained)), 3 + e.rep * gained, names[tier] + (gained ? ' · ' : ' · ') + e.name, fmt(t) + next);
  });

  // rivals: AI cars on the race's gates (BD.ai). The path starts 26 m behind the start line so they line up behind the player.
  const RPATH = { PX: new Float32Array(4096), PZ: new Float32Array(4096), n: 0 };
  let gateS = [], totalS = 0, startS = 0, rivalDone = [];
  function spawnRivals(e) {
    const ai = B.ai; if (!ai || !ai.ready) return;
    const c = e.course, p0 = c.pts[0], seq = c.laps ? c.pts.slice(1).concat([c.pts[0]]) : c.pts.slice(1), laps = c.laps || 1, psi = car().psi;
    const back = ai.roadAhead(p0[0], -p0[1], -Math.cos(psi), Math.sin(psi), 34), marks = []; RPATH.n = 0;      // the start's own road, behind the line
    let L = back ? ai.path(back[0], back[1], p0[0], -p0[1], RPATH, true) : 0;
    if (!L || L < 25) { RPATH.n = 0; L = ai.path(p0[0] - Math.cos(psi) * 34, -(p0[1] - Math.sin(psi) * 34), p0[0], -p0[1], RPATH, true); }      // straight back, if that is a road too
    if (!L || L < 25 || L > 70) { RPATH.PX[0] = p0[0]; RPATH.PZ[0] = -p0[1]; RPATH.n = 1; }
    marks.push(RPATH.n - 1);
    let px = p0[0], py = p0[1];
    for (let l = 0; l < laps; l++) for (const g of seq) { if (!ai.path(px, -py, g[0], -g[1], RPATH, true)) return; marks.push(RPATH.n - 1); px = g[0]; py = g[1]; }
    const last = RPATH.n - 1, hx = RPATH.PX[last] - RPATH.PX[Math.max(0, last - 4)], hz = RPATH.PZ[last] - RPATH.PZ[Math.max(0, last - 4)], a = ai.roadAhead(RPATH.PX[last], RPATH.PZ[last], hx, hz, 70) || ai.roadAhead(RPATH.PX[last], RPATH.PZ[last], hx, hz, 30);
    if (a) ai.path(RPATH.PX[last], RPATH.PZ[last], a[0], a[1], RPATH, true);      // run on past the line
    else { const l = Math.hypot(hx, hz) || 1; for (let q = 1; q <= 16 && RPATH.n < 4096; q++) { RPATH.PX[RPATH.n] = RPATH.PX[last] + hx / l * q * 2.5; RPATH.PZ[RPATH.n] = RPATH.PZ[last] + hz / l * q * 2.5; RPATH.n++; } }      // no road on: straight on 40 m
    const S = new Float32Array(RPATH.n); for (let i = 1; i < RPATH.n; i++) S[i] = S[i - 1] + Math.hypot(RPATH.PX[i] - RPATH.PX[i - 1], RPATH.PZ[i] - RPATH.PZ[i - 1]);
    startS = S[marks[0]]; gateS = marks.slice(1).map((i) => S[i]); totalS = gateS[gateS.length - 1];
    const skill = 0.86 + 0.03 * e.lvl, grid = startS > 25 ? [[-9, -1.3], [-16, 1.3], [-23, -1.3]] : [[1, -2.6], [1, 2.6], [11, 0]];      // a staggered file behind the player, or alongside at a road end
    e.rivals.forEach((rid, k) => {
      const R = RIVALS[rid], DP = window.DriftPhysics, spec = DP.makeCar(DP.CARS.find((q) => q.id === R.car) || DP.CARS[0], false).spec;      // derived sizes (a, b, ...) for the model
      const vtop = Math.min(44, 0.9 * (spec.vgov || 70)),      // street racers, not track cars: under 100 mph in town
      pwr = Math.max(...spec.tq.map((q) => q[1] * q[0] / 7127)) / spec.m;
      let a = E.rivals[k];
      if (!a || a.rid !== rid) { if (a) a.remove(); a = E.rivals[k] = ai.agent({ spec, color: R.color, vtop, alat: 8, accel: 4, decel: 8.5, lat: grid[k][1] }); a.rid = rid; }
      Object.assign(a, { vtop: vtop * skill * R.v, alat: Math.min(9.2, R.alat * skill),      // never past what a road tyre holds accel: clamp(pwr * 28, 3.2, 6) * skill * R.acc, decel: R.decel || 8.5, look: R.look, swerve: R.swerve,
        lat0: grid[k][1], lat: grid[k][1], latT: grid[k][1], k: 0, endV: 0, base: skill, name: R.name });
      a.PX.set(RPATH.PX.subarray(0, RPATH.n)); a.PZ.set(RPATH.PZ.subarray(0, RPATH.n)); a.n = RPATH.n; a.follow();
      a.s = startS + grid[k][0]; a.v = 0; a.show(true); a.step(1 / 60); rivalDone[k] = 0;
    });
    E.rivals.length = e.rivals.length;
    const boss = RIVALS[e.rivals[0]]; setTimeout(() => { if (game.race && game.race.course === c) game.toast(boss.hi); }, 400);
  }
  function hideRivals() { for (const a of E.rivals) a.remove(); rivalDone = []; }
  function playerLeft() {      // metres of course left for the player: the gates still to pass plus the straight run to the next one
    const r = game.race; if (!r) return 0; const i = Math.min(r.i, gateS.length - 1), p = r.seq[r.i % r.seq.length];
    return (totalS - gateS[i]) + Math.hypot(p[0] - car().x, p[1] - car().y);
  }
  function position(final) {
    const me = final ? 0 : playerLeft(); let ahead = 0;
    for (let k = 0; k < E.rivals.length; k++) { if (rivalDone[k] && (!final || rivalDone[k] < game.race.t + 1e-3)) ahead++; else if (!final && totalS - E.rivals[k].s < me) ahead++; }
    return ahead + 1;
  }
  function rivalsFrame(dt) {
    const r = game.race; if (!E.rivals.length || !r) return;
    const me = r.state === 'done' ? 0 : playerLeft();
    for (let k = 0; k < E.rivals.length; k++) {
      const a = E.rivals[k]; if (!a.on) continue;
      if (r.state === 'count') { a.k = 0; a.v = 0; }
      else { const lead = me - (totalS - a.s); a.k = a.s >= totalS - 3 ? 0.6 : clamp(1 - lead / 3000, 0.96, 1.04); }      // subtle rubber band: 4 % at 120 m
      a.step(dt);
      if (!rivalDone[k] && a.s >= totalS - 3 && r.state !== 'count') rivalDone[k] = r.t || 1e-3;
    }
    if (r.state !== 'done' && (posT -= dt) <= 0) {
      posT = 0.25; const p = position(false); let who = '', gap = 1e9;
      for (let k = 0; k < E.rivals.length; k++) { const d = (totalS - E.rivals[k].s) - me; if (Math.abs(d) < Math.abs(gap)) { gap = d; who = E.rivals[k].name.split(' ').pop().replace(/"/g, ''); } }
      setPos(p, E.rivals.length + 1, who ? who + (gap < 0 ? ' ahead ' : ' behind ') + Math.round(Math.abs(gap) * 3.281 / 10) * 10 + ' ft' : '');
    }
  }
  let posShown = '', posT = 0;
  function setPos(p, n, note) { const v = p + '/' + n + note; if (v === posShown) return; posShown = v; posEl.textContent = ''; posEl.append('Position '); add(posEl, 'b', '', String(p)); posEl.append(' / ' + n); if (note) add(posEl, 'div', 'nb', note); }

  // ------------------------------------------------------------------ the map (T) and the career page map
  function drawMap(g, u) {
    if (!ready || game.playMode === 'free') return; const k = W.mapScale;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 ' + 11 * u + 'px "Barlow Condensed", Arial';
    for (const e of E.list) {
      const x = (e.x + W.HALF) * k, y = (-e.y + W.HALF) * k, locked = !!E.locked(e);
      g.globalAlpha = locked ? 0.55 : 1; g.fillStyle = TYPES[e.type].color; g.strokeStyle = '#1b1a1c'; g.lineWidth = 2 * u;
      g.beginPath(); g.arc(x, y, 8 * u, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#1b1a1c'; g.fillText(TYPES[e.type].key, x, y + 0.5 * u);
    }
    g.globalAlpha = 1;
    if (goal) { const x = (goal[0] + W.HALF) * k, y = (-goal[1] + W.HALF) * k; g.strokeStyle = '#c8202b'; g.lineWidth = 3 * u; g.beginPath(); g.arc(x, y, 13 * u, 0, 7); g.stroke(); }
  }
  game.on('mapDraw', (g, u) => drawMap(g, u));
  game.on('playmode', (m) => { if (m === 'free') for (const e of E.list) { const i = game.markers.indexOf(e.dot); if (i >= 0) game.markers.splice(i, 1); } });      // the minimap dots (built on the title)

  // ------------------------------------------------------------------ compass on the minimap: N E S W and the objective pointer
  let compA = 99, compG = 99;
  function compass() {
    const c = car(), rot = c.psi - Math.PI / 2, gA = goal ? Math.atan2(goal[1] - c.y, goal[0] - c.x) : 99;
    if (Math.abs(rot - compA) < 0.004 && Math.abs(gA - compG) < 0.004) return; compA = rot; compG = gA;
    cg.clearRect(0, 0, 300, 300); cg.textAlign = 'center'; cg.textBaseline = 'middle'; cg.font = '700 26px "Barlow Condensed", Arial';
    const R = 150, rr = 130;
    for (let i = 0; i < 4; i++) {
      const th = i * Math.PI / 2, a = th - rot, x = R + Math.cos(a) * rr, y = R - Math.sin(a) * rr;
      cg.lineWidth = 5; cg.strokeStyle = 'rgba(27,26,28,.85)'; cg.fillStyle = i === 1 ? '#f2c230' : '#f6ead3'; const l = 'ENWS'[i]; cg.strokeText(l, x, y); cg.fillText(l, x, y);
    }
    if (goal) {
      const a = gA - rot, x = R + Math.cos(a) * 128, y = R - Math.sin(a) * 128;
      cg.save(); cg.translate(x, y); cg.rotate(-a + Math.PI / 2); cg.fillStyle = '#f2c230'; cg.strokeStyle = '#1b1a1c'; cg.lineWidth = 3;
      cg.beginPath(); cg.moveTo(0, -16); cg.lineTo(12, 10); cg.lineTo(0, 4); cg.lineTo(-12, 10); cg.closePath(); cg.fill(); cg.stroke(); cg.restore();
    }
  }

  // ------------------------------------------------------------------ per frame
  let markT = 0, near = null, nearShown = null;
  function markers() {      // beams and rings within 700 m; the beam of the event you are parked in goes faint
    const c = car(); let dirty = false;
    for (const e of E.list) {
      const d2 = (e.x - c.x) ** 2 + (e.y - c.y) ** 2, on = d2 < 490000 && !(game.race && game.race.state !== 'done') && !E.job, sc = on ? 1 : 0;
      if (e.sc !== sc) { e.sc = sc; m4.makeScale(sc, sc, sc).setPosition(e.X, e.H, e.Z); beams.setMatrixAt(e.i, m4); rings.setMatrixAt(e.i, m4); dirty = true; }
    }
    if (dirty) { beams.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = true; }
  }
  function promptFrame(driving) {
    const c = car(); near = null;
    if (driving && !E.job && !(B.pursuit && B.pursuit.active) && !(game.race && game.race.state !== 'done') && !(B.golf && B.golf.inRound) && !(B.player && B.player.onFoot) && c.speed < 5) {
      for (const e of E.list) { if (!e.startable) continue; const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < 11) { near = e; break; } }
    }
    if (near !== nearShown) {
      nearShown = near; prompt.hidden = !near;
      if (near) {
        const lk = locked(near); prompt.classList.toggle('lock', !!lk); prompt.style.setProperty('--c', TYPES[near.type].color);
        pK.textContent = ''; add(pK, 'b', '', TYPES[near.type].label); pK.append(' · ' + near.street); pN.textContent = near.name;
        pG.textContent = lk ? lk + ' to enter' : (game.isTouch ? 'Tap to start' : 'Press F to start') + (near.type === 'street' ? ' · vs ' + near.rivals.map((r) => RIVALS[r].name.split(' ').pop()).join(', ') : near.times ? ' · gold ' + fmt(near.times[2]) : '') + (near.featured ? ' · featured' : '');
      }
    }
  }
  prompt.onclick = () => { prompt.blur(); if (near) start(near, false); };
  addEventListener('keydown', (e) => { if (e.code !== 'KeyF' || e.repeat || (e.target && e.target.tagName === 'INPUT') || game.mode !== 'drive' || game.panel) return; if (near) start(near, false); });
  let padUp = false;
  game.on('frame', (dt, driving) => {
    if (!ready) { if (game.world && game.world.collide && game.courses && game.courses.length) build(); return; }
    if (game.mode !== 'drive') return;
    if (game.playMode === 'free') { compass(); return; }      // the beams and rings were built hidden and stay so
    if ((markT -= dt) <= 0) { markT = 0.5; markers(); }
    promptFrame(driving);
    const gp = driving && game.getGamepad ? game.getGamepad() : null, up = !!(gp && gp.mapping === 'standard' && gp.buttons[12] && gp.buttons[12].pressed);
    if (up && !padUp && near) start(near, false); padUp = up;
    if (E.job && driving) jobFrame(dt);
    if (E.rivals.length && game.race) rivalsFrame(driving ? dt : 0);
    if (goal) {
      const c = car(), dx = goal[0] - c.x, dy = goal[1] - c.y, d = Math.hypot(dx, dy), k = Math.min(1, 222 / d); target.x = c.x + dx * k; target.y = c.y + dy * k;
      if (mapTarget && d < 25) { setObjective(null); mapTarget = null; }
    }
    compass();
  });
})();
