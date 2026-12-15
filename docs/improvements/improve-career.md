# Career, events and police pursuits (branch `improve/career`)

Free roam now has a reason to keep playing. You earn money and reputation all over town. Reputation levels unlock cars,
parts and bigger events. Events sit on real streets: races, time trials, street races against AI cars, delivery and taxi
jobs, and drift zones. Police patrol the streets and chase you when you speed or crash near them.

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
- Nothing else is touched: no physics, car models, golf internals, buildings or `routes.js`.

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
| Getting busted | A fine of $200 × heat plus $100 per ram, and −5 rep × heat |

### Garage

- You start with the **Mazda3 and the Dart**, plus whatever car you were driving before the career existed.
- The other cars cost money and need a level:

| Car | Price | Level |
| --- | --- | --- |
| Passat | $4,000 | 2 |
| Ranger | $6,500 | 2 |
| Miata | $9,000 | 3 |
| Crown Victoria | $11,000 | 4 |
| E300 | $16,000 | 5 |
| Mustang | $22,000 | 6 |

- Buying a car takes two clicks: the first shows the price, the second buys it.
- A respray costs $150. The factory colour is free.
- **Free garage** (Career page) unlocks every car for people who only want to free roam.

### Upgrade hooks

The upgrades are applied to the car's spec on every `car` event. They never change `physics.js`.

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
| Street race | Sand Hollar Road Drag; Lincoln Drive Run; Seminary Street Showdown (2 laps); South Washington Street Sprint | 2-3 AI rivals line up behind you and drive the race's own gates on the road graph. Rubber band of ±8 %. A position line sits under the timer. |
| Delivery | Ruler Foods, Genevas Pizza (hot: a tight clock), NAPA Auto Parts, the feed store (eggs: fragile), the hardware store (glass: fragile) | Drive the load to another real place in town before the clock runs out. Crashes damage the load and cut the pay. |
| Taxi | Courthouse square, Huck's, Dollar General | Pick up a fare nearby and take them to a real place. Calm fares tip for a smooth ride (hard g, air and crashes cost comfort). Fares in a hurry tip for time. |
| Drift zone | challenges.js's 8 zones | Score tiers are its stars. The Career page shows them and the career pays each new star. |

**Starting an event:**

- Park inside a marker (under 5 m/s) and press **F**, press the pad's **D-pad up**, or tap the card.
- Or press **Start** on the Career page, which takes you there.
- Locked events show the level they need. **Show on map** sets a target held on the minimap rim and on the compass.

### Police

- **Patrols:** Crown Victoria Police Interceptors (the garage model through `BD.buildCar`, so the upgraded look from the other branch will just appear). One patrols at Low graphics and two at Medium and High. They spawn out of view and cruise in their lane.
- **Offences**, seen within 90 m with a building-free line of sight:
  - speeding 12 mph over the posted limit (25 residential, 30 in town, 35 county, 55 highway);
  - a crash;
  - ramming a police car.
- **Heat** rises with chase time and with rams. Units grow from 1 to 4 (capped at 2 / 3 / 4 by graphics level) and get faster and grippier.
- **Roadblocks** from heat 3: two cruisers across the road 170-230 m ahead.
- **Escape:** stay out of every unit's sight (no building-free line within 160 m + 20 m per heat) for 6 s + 2 s per heat.
- **Busted:** under 2.5 m/s with a unit within 8 m for 3 s. A teleport (Map, or a far reset) ends the chase with no reward.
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

- **Cost:** a heat-3 chase with 3 units adds about 0.05 ms of CPU per frame. The AI models are the same as the player's car models, so they are pooled (9 police, 3 rivals at most) and scaled with the graphics level.

## Known limits

- AI cars are kinematic (path followers with grip and braking limits), not full tyre-model physics: they cannot spin or be PIT-manoeuvred. A ram shoves them and slows them down.
  `// ponytail:` the upgrade path is `DriftPhysics.step` per agent with a steering controller, at a reduced step rate.
- AI cars do not follow traffic.js's junction rules (stop signs). Traffic cars yield to the player but not to police or rivals; the AI slows for and steers round traffic cars instead.
- Medal targets are set from average speed over the straight gate-to-gate length, not from timed laps by a human driver. Gold is meant to be hard; tune the `v` arrays in `events.js` after play-testing.
- Job destinations come from the map's named places (businesses, churches, schools), never homes.
- The police do not chase during races or golf rounds. Their road graph is the town's (`W.roads` ends at the town edge), so out on IN-157, SR 54 or US 231 the units drive straight at you instead of along the road, and usually lose you.
- No CHANGELOG or README entry, to keep the merge clean. Their text can be copied from this file at merge time.
