# Career, events and police pursuits (branch `improve/career`)

Free roam now has a reason to keep playing. You earn money and reputation all over town. Reputation levels unlock cars,
parts and bigger events. Events sit on real streets: races, time trials, a ladder of street races against named rivals,
delivery and taxi jobs, and drift zones. Police patrol the streets and chase you when you speed or crash near them, with
box-ins, PIT attempts, roadblocks and spike strips at higher heat.

This report covers two passes. The second pass (below, **Second pass**) played a new career through, fixed what got in the way,
tuned the economy, made pursuits deeper, gave the street racers names and personalities, and added a first-run onboarding.

![Career page](shots/improve-career/career-page.jpg)

## What changed and why

### New files

| File | What it does |
| --- | --- |
| `ai.js` | Road graph built from `W.roads` (359 junctions and road ends in town, built in about 50 ms on load). A* paths between any two points (about 2 ms for 1.4 km). **Kinematic AI drivers** that follow a path in a lane with grip, braking and acceleration limits. They slow for or swerve round the player, each other and `traffic.js` cars. They can also drive straight at a moving target (police closing in) and are pushed out of walls by `W.collide`. Each one puts two circles in `W.dynamic`, so the player's car bumps them through game.js's existing collision. Shared by the police and the street racers. |
| `career.js` | Reputation and **10 levels**, car purchases, paint costs, **four upgrade parts** with three stages each, golf and challenge payouts, reward toasts, the level readout in the HUD, and the **Career page** (main menu, HUD menu, pause menu, key K). |
| `events.js` | **31 events** around town with world beams, minimap dots and markers on the Map (T) and the Career page. Also the start prompt, the job box, the race-position line, the street-race rivals and the **compass ring** on the minimap. |
| `pursuit.js` | Police patrols, offences, **heat 1-5**, reinforcements, **roadblocks**, line-of-sight escape, busts and fines, flashing light bars, the **synthesised siren**, and **Options > Police On/Off**. |

### Small edits to shared files

- `game.js` (3 lines):
  - emits `garage` at the end of `renderGarage`, so career.js can add prices, locks and the upgrade shop;
  - emits `mapDraw` while the Map is drawn, so events.js can draw its markers;
  - one comment line documents the two events.
- `index.html`: the four script tags, added right before `player.js`.
- `physics.js` (second pass, 4 lines): the **puncture hook**. An optional `car.flat[4]` (0 inflated .. 1 flat) multiplies that
  tyre's grip by `1 - 0.45 flat` and adds `0.07 flat` g of rolling drag. Without it nothing changes, and the physics checks pass.
- Nothing else is touched: no car models, golf internals, buildings or `routes.js`.

### Money and reputation

- **Money** goes through the existing wallet, `BD.wallet` in player.js, so the pro shop, drifts and races share one purse.
- **Reputation** decides your level (60, 150, 300 … 3,300 rep).

| Source | Pay |
| --- | --- |
| Preset races and time trials | Medals for bronze, silver and gold average speed; each new medal tier pays once, and every finish pays a little |
| Street races | Paid by finishing place |
| Delivery and taxi jobs | Fare plus a time bonus or tip, minus load damage |
| Drift zones (challenges.js stars) | $150 and 12 rep per new star |
| Speed traps | $80 and 6 rep per new star |
| Golden apples | $25 and 3 rep each |
| Banked drifts | 1 rep per 1,500 points |
| Golf rounds | Paid by net score against par; read from golf.js's saved round history when `BD.golf.inRound` ends |
| Escaping the police | $150 × heat and 8 rep × heat |
| Getting busted | A fine of ($150 × heat + $100 per ram) × (0.45 + 0.08 × level, at most 1), and −5 rep × heat |

### Garage

- You start with the **Mazda3 and the Dart**, plus whatever car you were driving before the career existed.
- The other cars cost money and need a level:

| Car | Price | Level |
| --- | --- | --- |
| Passat | $3,500 | 2 |
| Ranger | $4,500 | 2 |
| Miata | $6,000 | 3 |
| Crown Victoria | $7,500 | 4 |
| E300 | $10,000 | 5 |
| Mustang | $14,000 | 6 |

- Buying a car takes two clicks: the first shows the price, the second buys it.
- A respray costs $150. The factory colour is free.
- **Free garage** (Career page) unlocks every car for people who only want to free roam.

### Upgrade hooks

The upgrades are applied to the car's spec on every `car` event. They do not touch `physics.js`.

| Hook | Physics field | Stage 1 / 2 / 3 |
| --- | --- | --- |
| Tyres | `mu` (grip) | +2.5 / +5 / +8 % |
| Brakes | `brakeT`, `hbT` | +6 / +12 / +18 % torque. Stops are still tyre-limited, as on a real car. |
| Engine | `pwr`, `hp` | +4 / +9 / +15 % |
| Suspension | springs `kF/kR`, bars `arbF/arbR`, dampers `cbF/cbR`, `hcg` | Springs +15 / +30 / +45 %, bars +10 / +20 / +30 %, dampers +10 / +20 / +32 %, 12 / 22 / 32 mm lower |

- The **Drift build** gets half the tyre and suspension gain. It already has coilovers and drift rubber, so this keeps its feel.
- The Race setup keeps its realism: these are the gains real bolt-on parts give.

### Events (real streets; business names only as plain text)

| Type | Events | How they run |
| --- | --- | --- |
| Race | The 6 presets (Courthouse Square … Taco Bell Run) | game.js's race system. Medals on average speed. |
| Time trial | Downtown Grid (Franklin, Davis, Seminary, Main); East Spring Street; North Washington Street; Railroad Street; Furnace Road | Same race system with new courses: gates, ghost, splits and the finish screen all work. |
| Street race (rival ladder) | Sand Hollar Drag; Lincoln Drive Run; Seminary Street Showdown (2 laps); Washington Street Sprint; **The Courthouse Crown** (final, 2 night laps of downtown) | 2-3 named rivals line up behind you and drive the race's own gates on the road graph. Each rung opens when the one before is won. Rubber band of at most 4 %. The position line under the timer names the nearest rival and the gap. |
| Delivery | Ruler Foods, Genevas Pizza (hot: a tight clock), NAPA Auto Parts, the feed store (eggs: fragile), the hardware store (glass: fragile) | Drive the load to another real place in town before the clock runs out. Crashes damage the load and cut the pay. |
| Taxi | North Washington Street (by the bank), Huck's, Dollar General | Pick up a fare nearby and take them to a real place. Calm fares tip for a smooth ride (hard g, air and crashes cost comfort). Fares in a hurry tip for time. |
| Drift zone | challenges.js's 8 zones | Score tiers are its stars. The Career page shows them and the career pays each new star. |

**Starting an event:**

- Park inside a marker (under 5 m/s) and press **F**, press the pad's **D-pad up**, or tap the card.
- Or press **Start** on the Career page, which takes you there.
- Locked events show the level they need. **Show on map** sets a target held on the minimap rim and on the compass.

### Police

- **Patrols:** Crown Victoria Police Interceptors (the garage model through `BD.buildCar`, so the upgraded look from the other branch will just appear). One patrols at Low graphics and two at Medium and High. They spawn out of view and cruise in their lane.
- **Offences**, seen within 70 m with a building-free line of sight:
  - speeding 15 mph over the posted limit (25 residential, 30 in town, 35 county, 55 highway) for 1.5 s; the first sighting
    warns "Police ahead: slow down";
  - a hard crash (over 7 m/s) within 50 m;
  - ramming a police car.
- **Heat** rises with chase time and with rams. Units grow from 1 to 4 (capped at 2 / 3 / 4 by graphics level) and get faster and grippier.
- **Tactics**, with you in sight inside 45 m:
  - from heat 3, **box-in**: the second-nearest unit gets in front and brakes, the next two take your sides;
  - from heat 4, **PIT**: the nearest lines up on a rear quarter, matches your speed and turns in (a yaw kick, at most once every 9 s).
- **Roadblocks** from heat 3: two cruisers in a staggered chevron 170-230 m ahead **on your likely route**: along the road to your
  job or map objective when there is one, else along the road you are on.
- **Spike strips** from heat 4, 45 m before a roadblock: each tyre that crosses one deflates over about 14 s (the puncture hook).
  Every tyre is changed when the chase ends.
- **Search:** once you are out of sight, the units search a circle round your last sighting (70 m, growing to 280 m), drawn on the
  minimap in blue.
- **Escape:** stay out of every unit's sight (no building-free line within 160 m + 20 m per heat) for 6 s + 2 s per heat.
- **Busted:** under 2.5 m/s with a unit within 8 m for 3 s. The car is held and the camera circles it under a big BUSTED title for 2.8 s, then the fine. A teleport (Map, or a far reset) ends the chase with no reward.
- **Light bars** flash as one additive draw call. The bar position is measured from the model's geometry, so a new model still lines up.
- **Siren:** synthesised with Web Audio. It wails at range and yelps inside 45 m, pans to the nearest unit and scales with master volume and the Sound setting.
- **Options > Police** turns it all off. The setting is saved as `bd.police`.

### UI (index.html's variables and fonts throughout)

- Reward and level-up cards at the top right.
- Level and rep bar above the Stars/Apples line.
- Event prompt card at the bottom centre.
- Job box and police heat panel at the top centre, in the race box style.
- Race position under the timer.
- Compass ring on the minimap: N E S W, and a gold pointer to the current objective.
- Career page: level, rep bar, cash, stats, the event map with a colour key, every event with medal or stars plus Start and Show on map, Free garage, and **Reset career** (two clicks).
- Main-menu **Career** button.
- First-run **onboarding**: four short cards (career, event markers, a first goal with **Show me**, the police and their switch), shown once.

## How to use it

| Action | How |
| --- | --- |
| Career page | Main menu, the Career button in the HUD or pause menu, or **K** |
| Start an event | Drive to a coloured beam, stop inside its ring, press **F** (pad: D-pad up; touch: tap the card) |
| Abandon a job | Pause menu, then **Abandon job** |
| Buy cars and parts | **Garage**: locked cars show their price; the **Upgrades** list is under the paint chips |
| Police off | **Options > Police: Off** |
| Reset | Career page, **Reset career**, then click again to confirm. Cash goes back to $500; golf scores, best times and Goals progress stay. |

## Tests and results

- **Syntax** (`new Function`) passes for all four new files and game.js.
- **Required checks** all pass: `physics_check` OK, `offroad_check` OK, `tyre_check` all ok, `sim_controls_check` passed, `force_feedback_check` passed.
- **Random stress test** (`monkey_page.js`, Low): 700 steps, 0 errors, on the first pass and again on the final code.
- **Browser runs with `BD.game.advance`** (Chromium/SwiftShader, Medium and High, plus a Low run):

| What | Result |
| --- | --- |
| Street race (Sand Hollar) | Autopilot driver won: $500 + 30 rep, gold medal recorded |
| AI rivals on every street race | All finish: Seminary (2 laps of right-angle corners) in about 94 s, Washington, Lincoln and Hollar in 25-35 s. They stop on a run-off past the line. |
| Time trial (East Spring Street) | Finished, "No medal" card with the time to beat |
| Delivery | Paid fare and time bonus minus damage after a simulated 6 m/s crash |
| Taxi | Pickup, drop-off and tip worked |
| Prompt and **F** | Started the Downtown Grid trial |
| Garage | Two-click purchase of the Passat; tyres and engine stage 1 changed `mu`, `pwr` and `hp` as listed |
| Level-up card | Listed the new unlocks |
| Career reset | Back to level 1, $500, Mazda3 and Dart |
| Golf payout | A simulated round (gross 41, net 37) paid $110 + 12 rep |
| Pursuit | Speeding past a patrol started a chase; stopping got a bust and a fine; heat 3 spawned a two-car roadblock ahead; hiding long enough paid the escape reward; Options > Police Off stopped patrols and saved |
| Siren | The audio graph ran (level 0.03 at 163 m) |
| Second pass: ladder | Winning rung 1 opened rung 2 ("Win Sand Hollar Drag first" before); the final ran at night with Vance Kettering, Ray Tolliver and Kayla Moore and the gap line ("Tolliver ahead 10 ft") |
| Second pass: rival pace vs the road-following bot | Hollar: tie (24 s); Lincoln: bot 43 s, rivals 33 / 41 s; Washington: bot 27 s, rivals 23-24 s; final: rivals about 112 s. The bot is cautious, so a decent player should be close and a good one should win |
| Second pass: pursuit | Box-in and PIT roles assigned, a PIT kick fired at heat 4, a route roadblock and spike strip punctured all four tyres (changed at the end of the chase), the search circle showed on the minimap, the bust sequence held the car for 2.8 s and then fined |
| Second pass: onboarding | Shown once on the first drive, Show me set the compass target, not shown again |
| Second pass: checks | All five checks pass; stress test 700 steps, 0 errors |

- **Cost:** a heat-3 chase with 3 units adds about 0.05 ms of CPU per frame. The AI models are the same as the player's car models, so they are pooled (9 police, 3 rivals at most) and scaled with the graphics level.

## Second pass

![First-run onboarding](shots/improve-career/onboarding.jpg)

### Playthrough: friction found and fixed

I played a fresh career with a scripted driver (it follows the road network to the nearest worthwhile event, races with a
road-following bot, takes jobs, buys the second car when it can), with the police on, for 30-38 in-game minutes, twice.

| Friction | Fix |
| --- | --- |
| A new player speeding through town (the bot cruised at 45 mph on 25-30 mph streets) was chased four times in 38 minutes and busted for $600, wiping out the purse | Speeding must be seen for 1.5 s (first sighting warns "Police ahead: slow down"); tolerance 15 mph; sighting range 70 m; only hard crashes nearby count; fines scale with level (a level-1 driver pays about half) |
| East Spring Street and Sand Hollar start on a junction: the start snapped onto the cross street and the car faced the wrong way (25 s lost turning round) | Course starts slide along the first leg until the road under them points at gate 1 |
| Furnace Road's middle gate snapped onto a side street, sending the course on a detour | Gates on Furnace Road's own vertices, and the trial now runs on into the long sweeper further east |
| Overlapping markers: the square taxi stand sat 2 m from a drift-zone gate; the final and Seminary shared a start line | Taxi stand moved to North Washington Street (by the bank); final starts at Washington and Main; drift-zone markers sit mid-zone |
| The taxi pickup clock (distance / 11 m/s + 30 s) was gone before a newcomer found the fare | Distance / 9 m/s + 45 s |
| Rivals were superhuman in corners (up to 10.4 m/s², 51 mph average round the downtown final) | Corner grip 6.8-8.5 m/s² by personality, at most 9.2; town top speed 44 m/s; skill 0.89 at rung 1 to 1.01 at the final |
| No clear first goal | Onboarding cards with a **Show me** button, and **Next up** at the top of the career page |
| A new player had $100 | New players start with $500 (the same as a career reset) |
| At job pay rates the last cars took most of a day | Car prices lowered (table above); job pay grows 7 % a level |

### Economy (level 1, 40 sampled jobs per board, real road distances, 13 m/s average, 50 s between jobs)

| Board | Pay per job | $ per minute | Rep per minute |
| --- | --- | --- | --- |
| North Washington taxi stand | $303 | $92 | 4.4 |
| Ruler Foods groceries | $293 | $113 | 5.6 |
| Genevas Pizza, hot | $361 | $128 | 5.5 |

- **Second car:** the Passat ($3,500, level 2 = 60 rep) comes after about 20-27 minutes of jobs. A few first-time race payouts
  ($165-$500 each at level 1) make it sooner.
- **Every car:** $45,500 in all. Mid-game jobs pay about $140 a minute (+7 % a level) and the one-time event prizes add about
  $15,000 (the rival ladder alone pays $7,100 for wins), so the whole garage takes roughly 3.5-4 hours. Level 6 for the Mustang
  (800 rep) takes about 70-90 minutes. Upgrades are the long-term spend after that.

### Rival ladder

| Rival | Car | Personality |
| --- | --- | --- |
| Cody Briggs | Dart | Clean but green: slow, gives you room |
| Dustin "Dust" Harker | Ranger | Aggressive: looks only 8 m ahead for you and hardly swerves, so he leans on you; brakes late |
| Kayla Moore | Miata | Corner specialist: the most grip, a lower top speed |
| Ray Tolliver | E300 | Clean and fast: gives you room, never misses an apex |
| Vance Kettering | Mustang | The boss: fast everywhere |

- Each rival taunts you at the start (toast) and has a line when you beat them.
- Winning a rung shows "Rival ladder: next up".
- **Featured** on the career page: the **Taco Bell Run** (now level 4, $1,800 / 70 rep for gold, at night) and **The Courthouse Crown**.

![Heat-4 roadblock on the player's route](shots/improve-career/police-roadblock.jpg)

![The bust sequence](shots/improve-career/police-bust.jpg)

### Police driving

- **Patrols:** over 60 s two patrols scraped no walls and stayed in their lane 97 % of the time. Lanes now follow each road's
  width and stay 1.1 m inside the kerb.
- **Chasing units:** no wall push-out over a 60 s chase.
- **Exercised in the browser:** box-in and PIT roles, a PIT kick, a route roadblock with a spike strip (all four tyres went down,
  then were changed when the chase ended), the blue search circle and the bust sequence.

## Known limits

- AI cars are kinematic (path followers with grip and braking limits), not full tyre-model physics: they cannot spin or be PIT-manoeuvred themselves. A ram shoves them and slows them down. The police PIT on the player is a yaw kick on the player's real physics car, not a contact simulation.
  `// ponytail:` the upgrade path is `DriftPhysics.step` per agent with a steering controller, at a reduced step rate.
- AI cars do not follow traffic.js's junction rules (stop signs). Traffic cars yield to the player but not to police or rivals; the AI slows for and steers round traffic cars instead.
- Medal targets come from average speed over the straight gate-to-gate length. The road-following test bot (a cautious driver) gets silver on Downtown Grid and bronze on East Spring and Railroad Street, which looks right, but they still want play-testing by people. Tune the `v` arrays in `events.js`.
- The economy numbers below come from measured road distances and a 13 m/s average, not from people playing. The scripted playthrough bot drives too poorly (it crashes, gets lost and gets busted) to measure income directly.
- Job destinations come from the map's named places (businesses, churches, schools), never homes.
- The police do not chase during races or golf rounds. Their road graph is the town's (`W.roads` ends at the town edge), so out on IN-157, SR 54 or US 231 the units drive straight at you instead of along the road, and usually lose you.
- No CHANGELOG or README entry, to keep the merge clean. Their text can be copied from this file at merge time.
