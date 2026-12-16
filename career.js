/* Bloomfield Drift — career (BD.career): a reason to keep driving. Money, reputation and levels earned all over Greene County,
   cars bought in the garage, paint and four kinds of upgrade parts, and a career page with everything you have done.
   - MONEY is BD.wallet (player.js: bd.cash), so golf, the pro shop, drifts and races already pay into the same purse. The career adds
     payouts on top through reward(cash, rep, title, note): career events (events.js), escaping the police (pursuit.js), golf rounds,
     drift-zone and speed-trap stars (challenges.js events 'zone' / 'trap', paid once per new star), golden apples, preset races.
   - REPUTATION -> 10 LEVELS (REP_LEVELS). Levels unlock cars, the better parts and the bigger events.
   - GARAGE: the Mazda3 and the Dart are yours from the start (and whatever car you were driving before the career existed); the
     rest are bought (CARS: price and level). A locked car in the garage list shows its price; a click arms it and a second click
     buys it. A repaint costs PAINT_COST (the factory colour is free). Free garage (career page) unlocks every car for free roam.
   - UPGRADES (per car, three stages each): clearly named hooks that change the physics a small, realistic amount and are applied to the
     car's spec on every 'car' event (game.js setCar), never to physics.js:
       tyres -> spec.mu (grip)            stage 1 +2.5 %, 2 +5 %, 3 +8 %   (summer, extreme summer, R-compound)
       brakes -> spec.brakeT, spec.hbT    +6 / +12 / +18 % torque          (pads, slotted discs, big-brake kit: more bite and less fade;
                                                                             the stop is still tyre-limited, as on a real car)
       power -> spec.pwr, spec.hp         +4 / +9 / +15 %                  (intake and exhaust, ECU tune, turbo or supercharger work)
       suspension -> spec.kF/kR (springs), arbF/arbR (bars), cbF/cbR (dampers), hcg (lowered)
                                          springs +15 / +30 / +45 %, bars +10 / +20 / +30 %, dampers +10 / +20 / +32 %, 12 / 22 / 32 mm lower
     The Drift build already runs coilovers, an angle kit and extra power: tyres and suspension give it half the gain, so it keeps its feel.
   - GOLF: a finished round (BD.golf.inRound true -> false, newest entry of the golf.rounds store) pays by net score against par.
   - TOASTS: reward cards top right (title, + cash, + rep, a note), level-up cards; the HUD tracker under the cash shows the level.
   - ONBOARDING: four short cards on the first drive (career, event markers, a first goal with Show me, the police and their
     Options switch), once (bd.career.onboard, set when the first card shows); Enter next, Escape skip, each moves on after 12 s. A new player starts with $500.
   - CAREER PAGE (main-menu Career, the HUD Career button, K): Next up (the first open event with no medal), Featured, level and rep bar, cash, stats, every career event by type with its
     medal / stars / best and Start or Show on map, the town map with the event markers, Free garage, and Reset career (two clicks).
   Store (bd.career): { v, rep, owned[], ups { car: { tyres, brakes, power, suspension } }, stats, paid { key: stars }, medals { event: 1..3 },
     golfSeen, free }. Reset clears it and sets the cash back to $500 (golf scores, best times and challenge progress stay).
   Public: BD.career = { state, reward(cash, rep, title, note), level(), levelOf(rep), title(), owns(id), carInfo(id), UPGRADES, ups(id),
     applyUpgrades(spec), medal(eventId, tier), stat(key, n), open(), close(), reset(), toast(title, lines, kind) }.
   FREE PLAY (BD.game.playMode 'free'): every car is owned, paint is free, upgrades are free to fit or take off (kept in memory only,
     the car runs stock at the start), reward() pays nothing and shows only its title as a plain toast, the career page, its K key and
     the onboarding cards are off (index.html hides the Career buttons and the level readout).
   Events emitted on BD.game: 'career' (state) after any change. Needs game.js's 'garage' event (emitted at the end of renderGarage).
   No per-frame allocations: the frame hook only watches the golf round and the toast timers. */
(function () {
  'use strict';
  const B = (window.BD = window.BD || {});
  const game = B.game, P = window.DriftPhysics; if (!game || !P) return;
  const $ = (id) => document.getElementById(id), store = game.store;
  const REP_LEVELS = [0, 60, 150, 300, 500, 800, 1200, 1700, 2400, 3300];
  const TITLES = ['New in town', 'Regular at the Dairy Queen', 'Square cruiser', 'Back-road runner', 'Main Street name', 'Seminary Street legend', 'Greene County name', 'White River royalty', 'Courthouse legend', 'The King of Bloomfield'];
  // garage: price ($) and the level that unlocks each car. 0 / 1 = yours from the start.
  // tuned on the playthrough: the second car after about 20-30 minutes of jobs and events, the last one in a few hours
  const CARS = { mazda3: [0, 1], dart: [0, 1], passat: [3500, 2], ranger: [4500, 2], miata: [6000, 3], crownvic: [7500, 4], e300: [10000, 5], mustang: [14000, 6] };
  const PAINT_COST = 150;
  const UPGRADES = {
    tyres: { name: 'Tyres', stages: ['Stock', 'Summer performance', 'Extreme summer', 'R-compound'], cost: [700, 1600, 2900], lvl: [1, 3, 5], what: ['grip', [2.5, 5, 8], '%'] },
    brakes: { name: 'Brakes', stages: ['Stock', 'Performance pads', 'Slotted discs and fluid', 'Big-brake kit'], cost: [500, 1200, 2400], lvl: [1, 2, 4], what: ['brake torque', [6, 12, 18], '%'] },
    power: { name: 'Engine', stages: ['Stock', 'Intake and exhaust', 'ECU tune', 'Forced-induction kit'], cost: [900, 2300, 4800], lvl: [1, 3, 6], what: ['power', [4, 9, 15], '%'] },
    suspension: { name: 'Suspension', stages: ['Stock', 'Lowering springs', 'Coilovers', 'Track coilovers and bars'], cost: [800, 1800, 3300], lvl: [2, 3, 5], what: ['stiffer, lower by', [12, 22, 32], ' mm'] },
  };
  const UP_KEYS = Object.keys(UPGRADES);

  // ------------------------------------------------------------------ state
  const fresh = () => ({ v: 1, rep: 0, owned: ['mazda3', 'dart'], ups: {}, stats: { earned: 0, races: 0, wins: 0, jobs: 0, escapes: 0, busts: 0, fines: 0, golf: 0, events: 0 }, paid: {}, medals: {}, golfSeen: 0, free: false });
  let st = store.get('career', null);
  if (store.get('cash', null) === null) store.set('cash', 500);      // a new player's starting purse (player.js reads it after this file)
  if (!st || st.v !== 1) {
    st = fresh();
    const cur = store.get('car', 'mazda3'); if (CARS[cur] && !st.owned.includes(cur)) st.owned.push(cur);     // keep the car you were driving
    const rounds = store.get('golf.rounds', []); st.golfSeen = rounds.length ? rounds[rounds.length - 1].d : 0;  // old rounds do not pay again
    store.set('career', st);
  }
  for (const k in fresh().stats) if (st.stats[k] === undefined) st.stats[k] = 0;
  const save = () => { store.set('career', st); game.emit('career', st); };
  const isFree = () => game.playMode === 'free', freeUps = {};      // free play: its own upgrades, never saved
  const levelOf = (rep) => { let l = 1; for (let i = 0; i < REP_LEVELS.length; i++) if (rep >= REP_LEVELS[i]) l = i + 1; return l; };
  const level = () => levelOf(st.rep);
  const wallet = () => B.wallet || fallbackWallet;
  const fallbackWallet = { cash: Math.max(0, +store.get('cash', 100) || 0), earn(n) { this.cash += n; store.set('cash', this.cash); }, pay(n) { if (n > this.cash) return false; this.cash -= n; store.set('cash', this.cash); return true; } };
  const money = (n) => '$' + Math.round(n).toLocaleString();

  // ------------------------------------------------------------------ toasts (top right, under the menu)
  const add = (parent, tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent.appendChild(e); return e; };
  add(document.head, 'style').textContent = `
    #crToasts{position:absolute;right:0;top:100px;display:flex;flex-direction:column;gap:8px;align-items:flex-end;pointer-events:none;width:min(320px,70%)}
    .crToast{background:var(--panel);border-radius:5px;padding:8px 12px 9px;box-shadow:inset 0 0 0 1.5px var(--line),0 6px 18px rgba(0,0,0,.4);border-left:4px solid var(--gold);width:100%;animation:crIn .3s ease-out;transition:opacity .4s,transform .4s}
    .crToast.out{opacity:0;transform:translateX(30px)}
    .crToast.bad{border-left-color:var(--apple)} .crToast.lvl{border-left-color:var(--leaf)}
    .crToast b{display:block;font:20px/1.15 var(--display);color:var(--cream);letter-spacing:.01em}
    .crToast .m{display:flex;gap:12px;font-weight:700;font-size:18px;font-variant-numeric:tabular-nums}
    .crToast .m .c{color:var(--gold)} .crToast .m .r{color:#acd3a6} .crToast .m .n{color:#f5a392}
    .crToast .t{font-size:15px;color:var(--dim)}
    @keyframes crIn{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}
    #crLevel{position:absolute;left:166px;bottom:54px;margin:0;padding:0;border:0;background:none;min-height:0;color:var(--cream);font:15px var(--text);letter-spacing:.08em;text-transform:uppercase;text-shadow:0 1px 4px #000;white-space:nowrap;pointer-events:auto;cursor:pointer}
    #crLevel b{font-size:20px;color:var(--gold);font-variant-numeric:tabular-nums}
    #crLevel i{display:inline-block;vertical-align:middle;width:60px;height:5px;border-radius:2px;background:rgba(246,234,211,.2);margin-left:6px;overflow:hidden}
    #crLevel i s{display:block;height:100%;background:var(--gold);text-decoration:none}
    .touch #crLevel{left:0;bottom:auto;top:222px}
    #hud.racing #crLevel,#hud.golf #crLevel{display:none}
    @media (max-width:520px){#crLevel{left:124px}.touch #crLevel{left:0}}
    #pCareer{width:min(720px,100%)}
    #crHead{display:grid;grid-template-columns:1fr auto;gap:4px 14px;align-items:end}
    #crHead .lv{font:44px/1 var(--display);color:var(--gold)} #crHead .tt{font-weight:700;font-size:20px;letter-spacing:.04em}
    #crHead .cash{font:700 30px/1 var(--text);color:var(--cream);text-align:right;font-variant-numeric:tabular-nums}
    #crRep{grid-column:1/-1;height:8px;border-radius:2px;background:rgba(246,234,211,.16);overflow:hidden} #crRep i{display:block;height:100%;background:var(--gold)}
    #crStats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
    #crStats div{background:rgba(246,234,211,.07);border-radius:5px;padding:6px 8px;text-align:center} #crStats b{display:block;font:700 24px/1.1 var(--text);font-variant-numeric:tabular-nums} #crStats span{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
    @media (max-width:560px){#crStats{grid-template-columns:repeat(2,1fr)}}
    #crMapWrap{position:relative;width:100%;aspect-ratio:1;max-height:46vh;border-radius:5px;overflow:hidden;box-shadow:inset 0 0 0 1.5px var(--line);background:#a39a6a}
    #crMap{width:100%;height:100%;display:block}
    #crKey{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:14px;color:var(--dim)} #crKey span::before{content:"";display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:5px;vertical-align:-1px;background:var(--c);box-shadow:0 0 0 1.5px #1b1a1c}
    .crH{font-size:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);margin-top:6px}
    #crList .item{flex-wrap:wrap;gap:6px 12px} #crList .tag{font-weight:700;color:var(--gold)} #crList .lock{color:#f5a392}
    .crMedal{font:22px/1 var(--display);letter-spacing:.04em;white-space:nowrap} .crMedal.m3{color:var(--gold)} .crMedal.m2{color:#d8d8d2} .crMedal.m1{color:#c98a4e} .crMedal.m0{color:rgba(246,234,211,.28)}
    #crUps{display:flex;flex-direction:column;gap:6px}
    #crUps .item{padding:6px 10px} #crUps .pips{display:inline-flex;gap:3px;margin-left:6px;vertical-align:middle} #crUps .pips i{width:14px;height:6px;border-radius:2px;background:rgba(246,234,211,.2)} #crUps .pips i.on{background:var(--gold)}
    #crList .crFeat{box-shadow:inset 3px 0 0 var(--gold);background:rgba(242,194,48,.1)}
    #carList .crPrice{color:var(--gold);font-weight:700} #carList .crLocked{color:#f5a392;font-weight:700}`;
  const HUD = $('stage2'), toasts = add(HUD, 'div'); toasts.id = 'crToasts';
  const live = [];
  /** A reward card: title, then money / rep line and a note. kind: '' | 'bad' | 'lvl'. */
  function toast(title, cash, rep, note, kind) {
    const el = add(toasts, 'div', 'crToast' + (kind ? ' ' + kind : '')); add(el, 'b', '', title);
    if (cash || rep) { const m = add(el, 'div', 'm'); if (cash) add(m, 'span', cash > 0 ? 'c' : 'n', (cash > 0 ? '+' : '−') + money(Math.abs(cash))); if (rep) add(m, 'span', rep > 0 ? 'r' : 'n', (rep > 0 ? '+' : '−') + Math.abs(rep) + ' rep'); }
    if (note) add(el, 'div', 't', note);
    live.push({ el, t: 4.5 }); while (live.length > 3) { const o = live.shift(); o.el.remove(); }
  }
  // level readout above the challenge tracker (click: the career page)
  const lvEl = add(HUD, 'button'); lvEl.id = 'crLevel'; lvEl.title = 'Career'; lvEl.append('Level '); const lvB = add(lvEl, 'b', '', '1'); const lvBar = add(add(lvEl, 'i'), 's');
  lvEl.onclick = () => { lvEl.blur(); open(); };
  function hud() {
    const l = level(), lo = REP_LEVELS[l - 1], hi = REP_LEVELS[l] || lo; lvB.textContent = l;
    lvBar.style.width = (hi > lo ? Math.min(100, (st.rep - lo) / (hi - lo) * 100) : 100).toFixed(0) + '%';
  }

  /** Pays cash (through the wallet) and reputation, shows a card. Negative cash is a fine (takes what there is); negative rep is a loss. */
  function reward(cash, rep, title, note, kind) {
    if (isFree()) { if (title) game.toast(title); return 0; }      // free play: no cash, rep or reward cards
    cash = Math.round(cash || 0); rep = Math.round(rep || 0); const was = level();
    if (cash > 0) { wallet().earn(cash); st.stats.earned += cash; }
    else if (cash < 0) { const w = wallet(), n = Math.min(-cash, w.cash); if (n > 0) w.pay(n); st.stats.fines += n; cash = -n; }
    st.rep = Math.max(0, st.rep + rep); save(); hud();
    if (title) toast(title, cash, rep, note, kind || (cash < 0 || rep < 0 ? 'bad' : ''));
    const now = level();
    if (now > was) {
      const unl = []; for (const id in CARS) if (CARS[id][1] > was && CARS[id][1] <= now && !st.owned.includes(id)) unl.push(carName(id));
      for (const k of UP_KEYS) UPGRADES[k].lvl.forEach((l, i) => { if (l > was && l <= now) unl.push(UPGRADES[k].stages[i + 1]); });
      toast('Level ' + now + ': ' + TITLES[now - 1], 0, 0, unl.length ? 'Now for sale: ' + unl.join(', ') : 'More events open up around town', 'lvl');
      if (B.audio) { B.audio.beep(659, 0.12, 0.25); setTimeout(() => B.audio.beep(988, 0.3, 0.25), 120); }
    }
    return cash;
  }
  const stat = (k, n) => { st.stats[k] = (st.stats[k] || 0) + (n === undefined ? 1 : n); save(); };
  /** Best medal / tier for an event (1 bronze .. 3 gold). Returns the number of new tiers (each pays once). */
  function medal(id, tier) { const old = st.medals[id] || 0; if (tier > old) { st.medals[id] = tier; save(); return tier - old; } return 0; }

  // ------------------------------------------------------------------ cars and upgrades
  const carName = (id) => { const c = P.CARS.find((q) => q.id === id); return c ? c.name : id; };
  const owns = (id) => st.free || isFree() || !CARS[id] || st.owned.includes(id);
  const carInfo = (id) => ({ price: CARS[id] ? CARS[id][0] : 0, level: CARS[id] ? CARS[id][1] : 1, owned: owns(id) });
  const upsOf = () => (isFree() ? freeUps : st.ups), ups = (id) => upsOf()[id] || (upsOf()[id] = { tyres: 0, brakes: 0, power: 0, suspension: 0 });
  /** The upgrade hooks: tune a fresh car spec (from DriftPhysics.makeCar) in place for its owner's parts. */
  function applyUpgrades(s) {
    const u = upsOf()[s.id]; if (!u || s.id === 'cart') return s;
    const half = s.drift ? 0.5 : 1;
    if (u.tyres) s.mu *= 1 + [0.025, 0.05, 0.08][u.tyres - 1] * half;
    if (u.brakes) { const k = 1 + [0.06, 0.12, 0.18][u.brakes - 1]; s.brakeT *= k; s.hbT *= 1 + (k - 1) / 2; }
    if (u.power) { const k = 1 + [0.04, 0.09, 0.15][u.power - 1]; s.pwr *= k; s.hp = Math.round(s.hp * k); }
    if (u.suspension) {
      const i = u.suspension - 1, ks = 1 + [0.15, 0.3, 0.45][i] * half, kb = 1 + [0.1, 0.2, 0.3][i] * half, kd = 1 + [0.1, 0.2, 0.32][i] * half;
      s.kF *= ks; s.kR *= ks; s.arbF *= kb; s.arbR *= kb; s.cbF *= kd * Math.sqrt(ks); s.cbR *= kd * Math.sqrt(ks); s.hcg -= [0.012, 0.022, 0.032][i];
    }
    s.upgraded = u.tyres + u.brakes + u.power + u.suspension;
    return s;
  }
  let lastOwned = game.settings.car;
  game.on('car', (spec) => {
    if (spec.id === 'cart') return;
    applyUpgrades(spec);
    if (!owns(spec.id) && owns(lastOwned) && lastOwned !== spec.id) { const back = lastOwned; setTimeout(() => { if (game.car.spec.id === spec.id) game.setCar(back, game.settings.drift); }, 0); return; }     // safety net: the garage never lets this happen
    lastOwned = spec.id;
  });
  game.on('playmode', (m) => { if (m === 'free' && game.car.spec.id !== 'cart') game.setCar(game.car.spec.id, game.settings.drift); });      // drop the story's upgrades (the 'car' hook now reads free play's parts)
  // the garage list (game.js renderGarage, then 'garage'): prices on locked cars, two-click buy; paid repaints; the upgrade shop
  let armed = null, armT = 0;
  game.on('garage', () => {
    const items = $('carList').children, cars = P.CARS.filter((c) => !c.hidden), lv = level();
    for (let i = 0; i < items.length && i < cars.length; i++) {
      const c = cars[i], it = items[i], span = it.querySelector('span'); if (owns(c.id) || !span) continue;
      const [price, need] = CARS[c.id];
      const lock = document.createElement('span'); lock.style.display = 'block';
      if (lv < need) { lock.className = 'crLocked'; lock.textContent = 'Locked · reach level ' + need + ' · ' + money(price); }
      else { lock.className = 'crPrice'; lock.textContent = armed === c.id ? 'Click again to buy for ' + money(price) + ' (you have ' + money(wallet().cash) + ')' : 'For sale · ' + money(price); }
      span.after(lock); it.style.opacity = lv < need ? 0.6 : 0.85;
      it.onclick = () => {
        if (lv < need) { game.toast('Reach level ' + need + ' to buy the ' + c.name); return; }
        if (armed !== c.id) { armed = c.id; clearTimeout(armT); armT = setTimeout(() => { armed = null; if (game.panel === 'pGarage') rerender(); }, 3000); rerender(); return; }
        armed = null; if (wallet().cash < price) { toast('Not enough cash', 0, 0, 'The ' + c.name + ' is ' + money(price) + '. You have ' + money(wallet().cash) + '.', 'bad'); rerender(); return; }
        wallet().pay(price); st.owned.push(c.id); save(); toast('Bought: ' + c.name, -price, 0, 'It is in your garage.', 'lvl');
        game.setCar(c.id, game.settings.drift); rerender();
      };
    }
    // paint: the factory colour is free, any other is a respray
    for (const chip of $('paintRow').children) {
      const orig = chip.onclick; if (!orig || chip.classList.contains('on') || st.free || isFree()) continue;
      const factory = chip.getAttribute('aria-label') === 'Factory colour';
      if (!factory) chip.title = 'Respray · ' + money(PAINT_COST);
      chip.onclick = (e) => { if (!factory) { if (wallet().cash < PAINT_COST) { toast('Not enough cash', 0, 0, 'A respray is ' + money(PAINT_COST) + '.', 'bad'); return; } wallet().pay(PAINT_COST); } orig.call(chip, e); };
    }
    renderUps();
  });
  const rerender = () => { if (game.panel === 'pGarage') game.openPanel('pGarage'); };      // openPanel re-runs renderGarage (and 'garage')
  let upBox = null;
  function renderUps() {
    if (!upBox) { const p = $('pGarage'); upBox = document.createElement('div'); upBox.id = 'crUps'; p.insertBefore(upBox, $('carList')); }
    upBox.textContent = '';
    const id = game.car.spec.id; if (id === 'cart') return;
    const u = ups(id), lv = level();
    add(upBox, 'div', 'crH', 'Upgrades · ' + carName(id).replace(/^\d{4} /, ''));
    const dmg = B.damage; if (dmg && dmg.total() > 0) {      // damage.js: a paid repair (body, glass, alignment, tyres)
      const cost = st.free || isFree() ? 0 : dmg.cost(), row = add(upBox, 'div', 'item'), g = add(row, 'div', 'grow'); add(g, 'b', '', 'Body shop'); add(g, 'span', '', 'Damage ' + Math.round(dmg.total() * 100) + '% · dents, paint, lamps, glass, alignment, tyres');
      add(row, 'button', 'btn small primary', 'Repair' + (cost ? ' · ' + money(cost) : '')).onclick = () => {
        if (wallet().cash < cost) { toast('Not enough cash', 0, 0, 'The repair is ' + money(cost) + '. You have ' + money(wallet().cash) + '.', 'bad'); return; }
        if (cost) wallet().pay(cost); dmg.repair(); toast('Repaired', -cost, 0, carName(id), 'lvl'); rerender();
      };
    }
    for (const k of UP_KEYS) {
      const d = UPGRADES[k], s = u[k], row = add(upBox, 'div', 'item'), g = add(row, 'div', 'grow'), nm = add(g, 'b', '', d.name);
      const pips = add(nm, 'span', 'pips'); for (let i = 1; i <= 3; i++) add(pips, 'i', i <= s ? 'on' : '');
      const w = d.what, eff = s ? (k === 'suspension' ? w[0] + ' ' + w[1][s - 1] + w[2] : '+' + w[1][s - 1] + w[2] + ' ' + w[0]) : 'factory';
      add(g, 'span', '', d.stages[s] + ' · ' + eff + (game.settings.drift && (k === 'tyres' || k === 'suspension') && s ? ' (half on the Drift build)' : ''));
      if (isFree()) add(row, 'button', 'btn small ghost', s < 3 ? d.stages[s + 1] : 'Back to stock').onclick = () => { u[k] = (s + 1) % 4; game.setCar(id, game.settings.drift); rerender(); };      // free play: try any part
      else if (s < 3) {
        const need = d.lvl[s], cost = d.cost[s], b = add(row, 'button', 'btn small ' + (lv >= need ? 'primary' : 'ghost'), lv >= need ? d.stages[s + 1] + ' · ' + money(cost) : 'Level ' + need);
        b.onclick = () => {
          if (lv < need) { game.toast('Reach level ' + need + ' for ' + d.stages[s + 1]); return; }
          if (wallet().cash < cost) { toast('Not enough cash', 0, 0, d.stages[s + 1] + ' is ' + money(cost) + '. You have ' + money(wallet().cash) + '.', 'bad'); return; }
          wallet().pay(cost); u[k] = s + 1; save(); toast('Fitted: ' + d.stages[s + 1], -cost, 0, carName(id), 'lvl');
          game.setCar(id, game.settings.drift); rerender();
        };
      }
    }
    if (isFree()) add(upBox, 'p', 'fine', 'Free play: every car is yours, paint and parts are free, and none of it touches your story garage.');
    else if (!st.free) add(upBox, 'p', 'fine', 'Locked cars show their price: click once to see it, again to buy. A respray is ' + money(PAINT_COST) + '; the factory colour is free.');
  }

  // ------------------------------------------------------------------ rewards from the rest of the game
  game.on('zone', (name, pts, stars) => {      // drift zones: each new star pays once
    const z = B.challenges && B.challenges.zones.find((q) => q.name === name), key = 'z.' + (z ? z.id : name), old = st.paid[key] || 0;
    if (stars > old) { st.paid[key] = stars; const n = stars - old; reward(150 * n, 12 * n, 'Drift zone · ' + '★'.repeat(stars) + '☆'.repeat(3 - stars), name + ' · ' + Math.round(pts).toLocaleString() + ' pts'); }
    else if (stars > 0) reward(0, 2);
  });
  game.on('trap', (name, mph, stars) => {
    const key = 't.' + name, old = st.paid[key] || 0;
    if (stars > old) { st.paid[key] = stars; const n = stars - old; reward(80 * n, 6 * n, 'Speed trap · ' + mph + ' mph', name + ' · ' + '★'.repeat(stars) + '☆'.repeat(3 - stars)); }
  });
  game.on('apple', (n, total) => reward(25, 3, n >= total ? 'The whole orchard' : null));
  game.on('bank', (pts) => { const r = Math.min(10, Math.floor(pts / 1500)); if (r > 0) reward(0, r); });
  // golf: a finished round pays by net score against par (the golf.rounds store is golf.js's history, newest last)
  let inRound = false;
  function golfCheck() {
    const g = B.golf; if (!g) return; const now = !!g.inRound;
    if (inRound && !now) {
      const rs = store.get('golf.rounds', []), r = rs[rs.length - 1];
      if (r && r.d > st.golfSeen) {
        st.golfSeen = r.d; st.stats.golf++; const to = r.net - r.par, full = (r.holes || 9) >= 18 ? 2 : 1;
        const cash = (to <= -2 ? 400 : to <= 0 ? 220 : to <= 5 ? 110 : 40) * full, rep = (to <= 0 ? 20 : to <= 5 ? 12 : 6) * full;
        reward(cash, rep, 'Golf · ' + (r.holes || 9) + ' holes', 'Gross ' + r.gross + ', net ' + r.net + ' (' + (to > 0 ? '+' + to : to === 0 ? 'E' : to) + ') at ' + (r.course || 'Phil Harris'));
      }
    }
    inRound = now;
  }

  // ------------------------------------------------------------------ career page
  const panel = add($('stage'), 'div', 'panel'); panel.id = 'pCareer'; panel.hidden = true;
  { const h = add(panel, 'div', 'head'); add(h, 'h2', '', 'Career'); const c = add(h, 'button', 'btn small', 'Close'); c.dataset.close = ''; c.onclick = () => game.closePanel(); }
  const head = add(panel, 'div'); head.id = 'crHead';
  const hLv = add(head, 'div'), hCash = add(head, 'div', 'cash'), repBar = add(add(head, 'div'), 'i'); repBar.parentNode.id = 'crRep';
  const repNote = add(panel, 'p', 'fine'), stats = add(panel, 'div'); stats.id = 'crStats';
  const mapWrap = add(panel, 'div'); mapWrap.id = 'crMapWrap'; const mapC = add(mapWrap, 'canvas'); mapC.id = 'crMap';
  const keyRow = add(panel, 'div'); keyRow.id = 'crKey';
  const list = add(panel, 'div', 'list'); list.id = 'crList';
  const foot = add(panel, 'div', 'row');
  const bFree = add(foot, 'button', 'btn ghost small'), bReset = add(foot, 'button', 'btn ghost small', 'Reset career');
  add(panel, 'p', 'fine', 'Money is the same purse as the pro shop. Reset clears levels, reputation, cars, parts and medals and sets the cash to $500; golf scores, best times and goals stay.');
  bFree.onclick = () => { st.free = !st.free; save(); render(); toast(st.free ? 'Free garage on' : 'Free garage off', 0, 0, st.free ? 'Every car is unlocked in the garage.' : 'Back to the cars you own.'); };
  let resetArm = 0;
  bReset.onclick = () => {
    if (!resetArm) { bReset.textContent = 'Click again to reset'; resetArm = setTimeout(() => { resetArm = 0; bReset.textContent = 'Reset career'; }, 3000); return; }
    clearTimeout(resetArm); resetArm = 0; bReset.textContent = 'Reset career'; reset();
  };
  function reset() {
    const keep = st.golfSeen; st = fresh(); st.golfSeen = keep; career.state = st;
    const w = wallet(); if (w.cash > 500) w.pay(w.cash - 500); else if (w.cash < 500) w.earn(500 - w.cash);
    save(); hud(); if (!owns(game.car.spec.id)) game.setCar('mazda3', game.settings.drift); render(); toast('Career reset', 0, 0, 'Level 1 with $500 and the keys to a Mazda3 and a Dart.');
  }
  const medalText = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(n);
  function render() {
    const l = level(), lo = REP_LEVELS[l - 1], hi = REP_LEVELS[l];
    hLv.textContent = ''; add(hLv, 'div', 'lv', 'Level ' + l); add(hLv, 'div', 'tt', TITLES[l - 1]);
    hCash.textContent = money(wallet().cash); repBar.style.width = (hi ? (st.rep - lo) / (hi - lo) * 100 : 100).toFixed(0) + '%';
    repNote.textContent = st.rep.toLocaleString() + ' reputation' + (hi ? ' · ' + (hi - st.rep).toLocaleString() + ' to level ' + (l + 1) : ' · top of the county');
    stats.textContent = '';
    for (const [k, label] of [['wins', 'Race wins'], ['events', 'Events done'], ['jobs', 'Jobs done'], ['escapes', 'Escapes'], ['busts', 'Busted'], ['golf', 'Golf rounds'], ['owned', 'Cars owned'], ['earned', 'Earned']]) {
      const d = add(stats, 'div'); add(d, 'b', '', k === 'owned' ? String(st.owned.length) : k === 'earned' ? money(st.stats.earned) : String(st.stats[k] || 0)); add(d, 'span', '', label);
    }
    bFree.textContent = st.free ? 'Free garage: on' : 'Free garage: off';
    list.textContent = ''; keyRow.textContent = '';
    const ev = B.events, types = ev ? ev.TYPES : {};
    for (const t in types) { const s = add(keyRow, 'span', '', types[t].label); s.style.setProperty('--c', types[t].color); }
    if (!ev) { add(list, 'p', '', 'Events are not installed.'); return; }
    const row = (e, note) => {
      const it = add(list, 'div', 'item' + (e.featured ? ' crFeat' : '')), g = add(it, 'div', 'grow'); add(g, 'b', '', e.name);
      const lk = ev.locked ? ev.locked(e) : (l < (e.lvl || 1) ? 'Level ' + e.lvl : ''), sp = add(g, 'span', '', ''); if (lk && l < (e.lvl || 1)) add(sp, 'span', 'lock', 'Level ' + e.lvl + ' · '); sp.append(note || ev.describe(e));
      if (e.tiers) add(it, 'i', 'crMedal m' + (st.medals[e.id] || 0), medalText(st.medals[e.id] || 0));
      if (!lk && e.startable) add(it, 'button', 'btn small primary', 'Start').onclick = () => ev.start(e, true);
      add(it, 'button', 'btn small ghost', 'Show on map').onclick = () => ev.showOnMap(e);
    };
    const nx = nextUp(); if (nx) { add(list, 'div', 'crH', 'Next up'); row(nx); }
    const feat = ev.list.filter((e) => e.featured);
    if (feat.length) { add(list, 'div', 'crH', 'Featured'); for (const e of feat) row(e, e.featured + ' · ' + ev.describe(e)); }
    for (const t in types) {
      const evs = ev.list.filter((e) => e.type === t); if (!evs.length) continue;
      add(list, 'div', 'crH', t === 'street' ? 'Rival ladder' : types[t].label + 's');
      if (t === 'street' && ev.RIVALS) { const p = add(list, 'p', 'fine'); p.textContent = Object.values(ev.RIVALS).map((r) => r.name + ': ' + r.style.toLowerCase()).join(' · '); }
      for (const e of evs) row(e);
    }
    requestAnimationFrame(drawMap);
  }
  function drawMap() {
    const W = game.world; if (!W || panel.hidden) return;
    const w = mapC.clientWidth, h = mapC.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!w) return;
    if (mapC.width !== Math.round(w * dpr)) { mapC.width = Math.round(w * dpr); mapC.height = Math.round(h * dpr); }
    const g = mapC.getContext('2d'), zoom = 1.6, s = mapC.width / 2048 * zoom, car = game.car, k = W.mapScale;
    const cx = Math.min(2048 - 1024 / zoom, Math.max(1024 / zoom, 1024)), cy = cx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#a39a6a'; g.fillRect(0, 0, mapC.width, mapC.height);
    g.setTransform(s, 0, 0, s, mapC.width / 2 - cx * s, mapC.height / 2 - cy * s); g.drawImage(W.mapCanvas, 0, 0);
    if (B.events) B.events.drawMap(g, dpr / s);
    const c = [(car.x + W.HALF) * k, (-car.y + W.HALF) * k], u = dpr / s; g.fillStyle = '#fff'; g.strokeStyle = '#1b1a1c'; g.lineWidth = 2 * u; g.beginPath(); g.arc(c[0], c[1], 6 * u, 0, 7); g.fill(); g.stroke();
  }
  function open() { if (!game.world || isFree()) return; render(); game.openPanel('pCareer'); requestAnimationFrame(drawMap); }
  const close = () => game.closePanel();

  // entry points: the main menu (title), the HUD menu and pause menu, and K
  const tb = document.createElement('button'); tb.className = 'btn ghost'; tb.id = 'bTitleCareer'; tb.textContent = 'Career'; tb.disabled = true;
  const mm = $('mainMenu'); if (mm) { const after = $('bTitleRace'); if (after) after.before(tb); else mm.append(tb); }
  tb.onclick = open;
  game.addMenuButton('Career', open);
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyK' || e.repeat || (e.target && e.target.tagName === 'INPUT') || game.mode !== 'drive') return;
    if (game.panel === 'pCareer') close(); else if (!game.panel) open();
  });
  { const keys = document.querySelector('#pHelp .kb'); if (keys) { const k = add(keys, 'div', 'story'); add(k, 'kbd', '', 'K'); k.append(' '); add(k, 'kbd', '', 'F'); add(keys, 'span', 'story', 'Career page; start the event you are parked at'); } }

  // ------------------------------------------------------------------ first run: four short cards, shown once (bd.career.onboard)
  add(document.head, 'style').textContent = `
    #crOnb{position:absolute;left:50%;top:104px;transform:translateX(-50%);width:min(440px,92%);background:var(--panel);border-radius:6px;padding:12px 16px 12px;box-shadow:inset 0 0 0 1.5px var(--line),0 12px 30px rgba(0,0,0,.45);border-top:4px solid var(--gold);pointer-events:auto;animation:crIn .3s ease-out}
    #crOnb .s{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:var(--gold)} #crOnb b{display:block;font:24px/1.15 var(--display);margin:2px 0 4px}
    #crOnb p{margin:0 0 10px;color:var(--cream);line-height:1.35;font-size:17px} #crOnb .row{justify-content:flex-end}
    .touch #crOnb{top:120px} @media (max-height:520px){#crOnb{top:56px}}`;
  const onb = add(HUD, 'div'); onb.id = 'crOnb'; onb.hidden = true;
  const oS = add(onb, 'div', 's'), oT = add(onb, 'b'), oP = add(onb, 'p'), oR = add(onb, 'div', 'row'), oSkip = add(oR, 'button', 'btn small ghost', 'Skip'), oGo = add(oR, 'button', 'btn small ghost', 'Show me'), oNext = add(oR, 'button', 'btn small primary', 'Next');
  const key = (k, t) => (game.isTouch ? t : k);
  const STEPS = [
    ['Your career', 'Races, jobs, drifts, speed traps and golf rounds all pay cash and reputation. Reputation levels unlock cars, parts and bigger events. ' + key('Press K', 'Tap Career') + ' for your career page.'],
    ['Events around town', 'Coloured beams are events: gold races, red street races against named rivals, green deliveries, blue taxi fares. Stop inside a ring and ' + key('press F', 'tap the card') + '. They are on the minimap, the map and the career page too.'],
    ['A first goal', 'Try a fare from the North Washington taxi stand, or beat Dust Harker in the Sand Hollar Drag. A second car starts at $3,500. The compass on the minimap points to your goal.'],
    ['The police', 'Speed past a patrol car or crash near one and they give chase. Break their line of sight to escape; get pulled over and you pay a fine. Switch them off in Options, Police.'],
  ];
  let oi = -1, onbT = 0;
  function onbShow(i) {
    oi = i; onbT = 12; if (i >= STEPS.length) { onb.hidden = true; store.set('career.onboard', 1); return; }
    if (!i) store.set('career.onboard', 1);      // shown once, even if it is never clicked through
    oS.textContent = 'Getting started · ' + (i + 1) + ' of ' + STEPS.length; oT.textContent = STEPS[i][0]; oP.textContent = STEPS[i][1];
    oGo.hidden = i !== 2; oNext.textContent = i === STEPS.length - 1 ? 'Got it' : 'Next'; onb.hidden = false;
  }
  oNext.onclick = () => { oNext.blur(); onbShow(oi + 1); };
  oSkip.onclick = () => { oSkip.blur(); onbShow(STEPS.length); };
  oGo.onclick = () => { oGo.blur(); const e = B.events && (B.events.byId['tx-square'] || B.events.byId['sr-hollar']); if (e) B.events.showOnMap(e); onbShow(oi + 1); };
  // keys and pads: Enter next, Escape skip; each card also moves on by itself after 12 s of driving (a wheel or pad has no mouse)
  addEventListener('keydown', (e) => {
    if (onb.hidden || game.panel || game.mode !== 'drive' || (e.code !== 'Enter' && e.code !== 'Escape')) return;
    e.preventDefault(); e.stopImmediatePropagation(); (e.code === 'Enter' ? oNext : oSkip).click();
  }, true);
  game.on('drive', () => { if (!isFree() && !store.get('career.onboard', 0) && oi < 0) setTimeout(() => { if (game.mode === 'drive' && !store.get('career.onboard', 0) && oi < 0) onbShow(0); }, 1200); });
  /** The career's suggestion: the first open event (ladder order, then by level) with no medal yet. */
  function nextUp() {
    const ev = B.events; if (!ev) return null; const l = level();
    const open = ev.list.filter((e) => e.startable && e.tiers && !(ev.locked && ev.locked(e)) && !(st.medals[e.id] >= 1));
    open.sort((a, b) => (a.rung || 9) - (b.rung || 9) || (a.lvl || 1) - (b.lvl || 1)); return open[0] || ev.list.find((e) => e.type === 'delivery' && l >= (e.lvl || 1)) || null;
  }

  let ready = false;
  game.on('frame', (dt, driving) => {
    if (!ready && game.world) { ready = true; tb.disabled = false; hud(); }
    golfCheck();
    if (!onb.hidden && driving && (onbT -= dt) <= 0) onbShow(oi + 1);
    for (let i = live.length - 1; i >= 0; i--) { const o = live[i]; o.t -= dt; if (o.t < 0.4 && !o.el.classList.contains('out')) o.el.classList.add('out'); if (o.t <= 0) { o.el.remove(); live.splice(i, 1); } }
  });

  const career = B.career = {
    get state() { return st; }, set state(v) { st = v; },
    reward, level, levelOf, title: () => TITLES[level() - 1], owns, carInfo, UPGRADES, ups, applyUpgrades, medal, stat, open, close, reset, render,
    toast: (title, note, kind) => toast(title, 0, 0, note, kind), REP_LEVELS, CARS, money,
  };
})();
