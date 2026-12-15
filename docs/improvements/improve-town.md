# improve/town — Bloomfield looks lived-in

Branch `improve/town`, based on `codex/sim-racing-controls`.

## What I looked at first

I flew `BD.game.cam` over the whole map and stood at street level by day, at dusk and at night. These are the places players spend
most time, and what was weakest there:

| Place | Time spent | Weakest before |
| --- | --- | --- |
| Courthouse square and Main Street blocks | most (start point, festival, races) | Grass between the street and the shop fronts. No kerbs, street trees, benches or bins. Shop windows dark at night. |
| Residential grid round the square | high (every race and free roam) | No sidewalks or front walks. Bare foundations. At night, black streets: lamps existed only downtown and on highway corners. |
| Washington St / Main St (state roads through town) | high | Same as the blocks above. The streets themselves already read well (signals, crosswalks, wires). |
| Schools | medium (W Main St drive) | An empty campus: long brick walls and empty lots. |
| Park, ball diamond, edges of town | low to medium | Already furnished by landmarks.js (backstops, bleachers, shelter). Left as they are. |
| Creek bridges | low | Only one road crosses a mapped creek in the play area (Furnace Road, far east). Left as it is. |

## What changed

New town modules. Each is one file, registered on `BD.townBuilders`, and run by heroes.js after the streets, landmarks and heroes
are built and before collision is built:

- **`town_kit.js`**: shared helpers. It finds the nearest road *segment*, which is exact, and the height of the road surface. `W.nearestRoad` only measures to the nearest
  polyline vertex, which is too coarse to place kerbs.
- **`town_streetscape.js`**: downtown sidewalks (the blocks round the square and along Main Street).
  - A 12 cm concrete kerb along every road edge that has a walk behind it, with gaps at crossings.
  - Concrete walks from the kerb to the actual shop-front face, found by casting from the road edge to the footprint walls. The walks
    have 2 m panels with joints. Where no building stands, the walk is 2.4 m wide. Hero frontages and the courthouse lawn keep their own walks.
  - Street trees in square iron grates, using the town's own crown model and fall colours.
  - Between the trees: benches (cast-iron ends, wood slats) with a bin, concrete planters of fall mums, bike racks, and the odd pair of
    newspaper boxes in plain colours with no lettering.
  - All furniture keeps clear of doors, lamps, hydrants, signs and crossings.
  - No parking meters: the square has free kerb parking.
- **`town_residential.js`**: the old residential grid.
  - 1.3 m sidewalks behind a 1.8 m tree lawn on the built-up streets. Most streets have walks on both sides; a few have them on one side or none (fixed per street name).
  - A front walk from every house door out to the sidewalk or the street.
  - Mulch beds with clipped shrubs along the street wall of most houses.
  - Pumpkins on two stoops in five, and pots of mums at some.
- **`town_schools.js`**: a row of parked yellow school buses on the elementary campus pavement. They are plain bodies with no lettering. The module finds the
  longest row of 11.6 m bays that fits on paved ground, clear of everything solid, and squares it up to the street.
- **`town_night.js`**: the town glows after dark.
  - Street lights on the residential utility poles: a cobra-head on a curved bracket, junction poles first, at least 48 m apart. That makes 229 new lights.
  - A porch light beside each lit door: every shop, church and public door, and two houses in three. Each gets a lantern, a wash of light on the wall and a pool on the step. That makes 714 in all.
  - Lit shop interiors behind the downtown glass, with shelves, goods, ceiling lights and the odd diner. Light spills onto the sidewalk up to the kerb.
  - Day shows the fittings only. Dusk lights them at half strength. Night lights everything.

Small edits to files I own:

- **landmarks.js**: records where it put every door (with the wall extent and porch) and every shop window, as `W.lightSpots`.
  The night and residential modules hang lamps, walks and plants on those records.
- **heroes.js**: `BD.buildHeroes` now also runs the town modules (`runTown`), even if a hero throws. This means game.js needed no edit.
- **hero_square_east.js, hero_square_north.js**: their shop glass is added to `W.lightSpots.shops`, so the square's hero shop fronts light up at night as well.
- **buildings.js**: downtown plate-glass shop rows show lit interiors on 75% of windows at dusk, up from 40%.
- **index.html**: five script tags after `hero_us231.js` and before `heroes.js`.

world.js, game.js, the car models, golf, races and career are untouched. Lighting and sky are untouched: night lighting hooks in by
wrapping `W.windowGlow`, which world.js already calls from `W.setTime`, and `W.setQuality`.

## How to use it

Nothing to switch on. Drive downtown or through any older street. Set **Options > Time of day** to Dusk or Night to see the lights.
The night-only race (Taco Bell Run) gets the lit streets automatically.

Stats for tuning are on the world object: `W.town` (build ms per module), `W.streetscape`, `W.residential`, `W.schools`,
`W.townNight` and `W.lightSpots`.

## Cost and quality presets

- **Build time**: about 0.8–0.9 s in total on SwiftShader (streetscape ~0.15–0.2 s, residential ~0.5–0.6 s, night ~0.06–0.15 s, schools ~0.03–0.09 s).
- **Draw calls**:
  - Streetscape: 3 (walks, furniture, trees instanced).
  - Residential walks: 1 per 1 km chunk.
  - Residential plants: 1 per 256 m chunk. Only chunks within 180 / 300 / 380 m of the camera are drawn (Low / Medium / High), checked twice a second.
  - Night: 2 meshes plus 2 halo Points. Light pools come in 512 m chunks, are frustum-culled and are hidden by day.
  - Buses: 1.
- **Triangles at Low, at the start point**: 236k of the scene's 1.76M on visible meshes, and 26 of 1,366 meshes.
- **Low drops**:
  - sidewalk joints
  - every other shrub
  - pots of mums
  - bike racks and newspaper boxes
  - tree shadows
  - porch and shop-spill ground pools (lamp halos and lit windows stay)
- No per-frame allocation. The only per-frame work is the plant distance check, every 0.5 s.
- No lights are added. All light is faked with additive decals, which cost fill rate only.

## Testing

| Check | Result |
| --- | --- |
| `node tools/physics_check.js` | physics check OK |
| `node tools/offroad_check.js` | offroad check OK |
| `node tools/tyre_check.js` | all ok |
| `node tools/sim_controls_check.js` | Sim controls check passed |
| `node tools/force_feedback_check.js` | Force-feedback check passed |
| Monkey stress test (Q=0) | 700 steps, 0 errors (run after the night, streetscape and residential modules, and again at the end) |
| Browser tours | Day, dusk and night screenshots of the square, Main St, Washington St, the residential grid, the schools and the park. No page errors. |

## Known limits

- Kerbs and walks are drawn only. The tyres still read the terrain, so a car on a walk sits 4–12 cm "in" it. I did not change
  `W.heightXZ`, because that is physics. Each limit is marked `// ponytail:` where it matters.
- Residential sidewalks follow a rule (built-up streets, fixed per street name), not survey data. Where the real town has none, the game may have one.
- Street lights go only on existing utility poles. A street without poles stays dark apart from porch lights.
- Shop interiors are one repeated texture with four looks.
- **No new hand-modelled hero buildings.** Every one of the 1,752 buildings already takes its footprint from Overture/OSM and its heights and
  roof shapes from the 3DEP lidar (roofs.js). A new hero needs reference photos for the facade, which the owner supplies for the hero_*
  files. I spent the time on the streets players drive instead. The square's west and south blocks are the next candidates.
- Only one school campus has a paved lot large enough for a bus row (elementary). The Jr/Sr High lot is broken up by islands.

## Screenshots

![Main Street by day: walks to the shop fronts, street trees, kerbs](shots/improve-town/main-street-day.jpg)
![A shop front at dusk: lit interior, bench, bin, planter, street tree](shots/improve-town/shop-front-dusk.jpg)
![A residential street at night: pole-mounted street light, porch light, lit windows, sidewalk and front walk](shots/improve-town/residential-night.jpg)
![The residential grid from above: sidewalks, front walks, foundation shrubs](shots/improve-town/residential-aerial.jpg)
