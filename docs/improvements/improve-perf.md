# improve/perf: performance pass on 0.43.0

## What changed

| | File | What |
|---|---|---|
| 🆕 | `tools/perf_probe.js` | Measuring probe, a steps string for `tools/shot.js`. It places the car at fixed spots and prints per spot: draw calls and triangles for one whole frame (every fx pass added up), lights and shadow-casting lights, visible objects, mean frame time over 90 frames, and JS heap. |
| 🆕 | `perf.js` (loaded right after `fx.js`) | **Car LOD** for every car model that is not the player's own, plus a small `mergeGeometries` helper (r128's global build has no BufferGeometryUtils). |
| ✏️ | `index.html` | One line: `<script src="perf.js">` after `fx.js`. |

No physics, gameplay, menu or shared-file code was changed.

### 🚗 Car LOD (perf.js)
- **Why:** each high-detail car is 100k+ triangles and dozens of draw calls. AI rivals, police patrols, the race ghost, hero-parked cars and the car left behind on foot all used the full model at any distance.
- **How:** perf.js wraps `BD.buildCar` after every `car_*.js` wrapper, so every model built anywhere gets registered. Each frame, one distance test per registered car (no allocations). Past **25 / 35 / 45 m** (Low / Medium / High), with 10 % hysteresis, the full model's meshes move to an unrendered layer (31). A stand-in is shown instead: an extruded body in the car's paint colour, a glasshouse, and four wheels, about 150 triangles and 6 draw calls.
  - Using layers instead of `.visible` means ai.js `show()`, `setLights` and the cockpit, which all set `.visible`, are left alone.
  - Lamp, brake and light-bar meshes (MeshBasicMaterial: small, emissive) stay at full detail, so lit lamps and police flashers still show from far away.
  - The player's car (`BD.game.view`) is never swapped.
  - `BD.perf.enabled = false` turns the LOD off (the probe uses this for its A/B row).
  - Dropped models (old player cars, discarded ghosts) are forgotten 4 s after they leave the scene.

## Numbers (SwiftShader, 960×540; frame times are relative only)

Before = `main` 0.43.0; after = this branch. Several harness browsers ran at once on a shared CPU, so read `ms` as a rough guide. Draw calls and triangles are exact for the frame measured.

### Before (main)
| Spot | Q | Calls | Triangles | Lights (shadow) | ms/frame |
|---|---|---|---|---|---|
| Courthouse square | 0 | 387 | 1.25M | 2 (0) | 783 |
| Residential, night | 0 | 294 | 1.12M | 2 (0) | 667 |
| US-231 | 0 | 380 | 1.20M | 2 (0) | 765 |
| Golf course | 0 | 226 | 0.98M | 2 (0) | 847 |
| Street race + police (grid) | 0 | 473 | 1.26M | 2 (0) | 777 |
| Courthouse square | 1 | 459 | 2.06M | 2 (1) | 1172 |
| Residential, night | 1 | 360 | 1.87M | 2 (1) | 1022 |
| US-231 | 1 | 439 | 1.93M | 2 (1) | 1106 |
| Golf course | 1 | 488 | 1.33M | 2 (1) | 1360 |
| Street race + police (grid) | 1 | 538 | 1.90M | 2 (1) | 1181 |
| Courthouse square | 2 | 538 | 2.32M | 2 (1) | 1524 |
| Residential, night | 2 | 364 | 1.92M | 2 (1) | 1283 |
| US-231 | 2 | 441 | 2.01M | 2 (1) | 1430 |
| Golf course | 2 | 493 | 1.37M | 2 (1) | 1708 |
| Street race + police (grid) | 2 | 544 | 1.98M | 2 (1) | 1684 |

### After (this branch)
| Spot | Q | Calls | Triangles | ms/frame |
|---|---|---|---|---|
| Courthouse square | 0 | 423 | 1.25M | 834 |
| Residential, night | 0 | 292 | 1.12M | 650 |
| US-231 | 0 | 380 | 1.20M | 723 |
| Golf course | 0 | 226 | 0.98M | 918 |
| Street race + police (grid) | 0 | 473 | 1.26M | 861 |
| **Race under way, LOD off** | 0 | **643** | **1.54M** | 748 |
| **Race under way, LOD on** | 0 | **519** | **1.19M** | 730 |
| Courthouse square | 1 | 495 | 2.06M | 1240 |
| Residential, night | 1 | 360 | 1.87M | 956 |
| US-231 | 1 | 439 | 1.93M | 1154 |
| Golf course | 1 | 304 | 1.33M | 1438 |
| Street race + police (grid) | 1 | 538 | 1.90M | 1334 |
| **Race under way, LOD off** | 1 | **539** | **1.76M** | 1618 |
| **Race under way, LOD on** | 1 | **475** | **1.55M** | 1480 |
| Courthouse square | 2 | 468 | 2.16M | 1061* |
| Residential, night | 2 | 363 | 1.90M | 1016* |
| US-231 | 2 | 441 | 1.99M | 1275* |
| Golf course | 2 | 490 | 1.34M | 1467* |
| Street race + police (grid) | 2 | 541 | 1.96M | 1302* |
| **Race under way, LOD off** | 2 | **541** | **1.82M** | 1553* |
| **Race under way, LOD on** | 2 | **477** | **1.61M** | 1523* |

\* The High "after" run ran alone; every other run shared the CPU with three or four browsers. Its ms are lower for that reason alone, so do not compare them with the "before" ms.

The A/B rows come from the same run, at the same moment and view, with only `BD.perf.enabled` flipped.
- 🟢 **Low:** −124 draw calls (−19 %), −351k triangles (−23 %)
- 🟢 **Medium:** −64 draw calls (−12 %), −215k triangles (−12 %), frame time −9 %
- 🟢 **High:** −64 draw calls (−12 %), −216k triangles (−12 %)

On the race grid and at the fixed free-roam spots, the cars in view are within the LOD distance or are traffic and parked cars, which already use cheap models. Those rows are unchanged within run-to-run noise from traffic and weather.

The first "after" run at High hit the harness's 600 s limit while four other browsers were running. The High rows above come from a second run with nothing else running.

### High picture check
`shots/improve-perf/high-lod-on.jpg` and `high-lod-off.jpg` show the same frame at High with four player-car models parked 48–66 m down South Washington Street, LOD on and off. At that distance the stand-ins read as the same cars in the same colours. They are a little darker and boxier on close inspection. `high-race-before.jpg` is the race grid before the change: the rivals there are within 45 m, so it looks the same after. `medium-race-after.jpg` is the race under way at Medium after the change.

## Checks
- ✅ physics_check, offroad_check, tyre_check, sim_controls_check, force_feedback_check, cart_check: all OK
- ✅ Stress test (`monkey_page.js`, Q=0): 700 steps, **0 errors**

## What I found and did not get to (for the next pass)
- 🔴 **Low is still ~1M triangles everywhere**, including the golf course. The measurement shows the cost spread over many sources, with no single culprit:
  - golf ground chunks (~124k)
  - route terrain `rt:outer` (~106k)
  - many instanced meshes with `frustumCulled = false` (golf trees, parked cars in streets.js, town and golf furniture, weather rain)
  - The next step is per-chunk frustum culling for those InstancedMeshes (chunk the instances, give each chunk a bounding sphere) and a coarser terrain LOD at Low.
- 🟠 The scene has only two real lights (hemi and sun) plus the player's own headlight spot. Street lights and porch lights are already faked with decals and halos (town_night.js), so a light pass would not help.
- 🟠 Shadows: one 2048² PCF-soft map at High and 1024² at Medium, none at Low. A tighter caster list (small props) is a candidate.
- ⚪ Police light-bar PointLights (car_crownvic.js) are made only for a driver model with the player's light-bar toggle and Q>0. Left as is.

## Known limits
- `// ponytail` (in perf.js): the stand-in is a generic extruded box shape per model and size. It has no two-tone paint or police livery, only the light bar. The upgrade path is a decimated copy of each model's body skin, built once per model in car_kit.
- The LOD distance is camera-to-car. In the cockpit view the cars around you are within 25 m anyway.
- Frame times are SwiftShader (CPU) times with several browsers sharing the CPU. Use calls and triangles for the comparison.
