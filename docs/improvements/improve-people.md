# Pedestrians (improve/people)

Townspeople now walk the downtown sidewalks round the courthouse square and along the main streets, stand at shop windows,
and chat in small groups by the Phil Harris clubhouse door. They get out of the player's way and are never hit.

![Sidewalk by day](shots/improve-people/sidewalk-day.jpg)
![Main Street at dusk](shots/improve-people/main-street-dusk.jpg)

## What changed

| File | Change |
| --- | --- |
| `people.js` (new) | The whole feature: a town module ('people') on `BD.townBuilders`. |
| `town_streetscape.js` | 1 line: publishes its sidewalk runs as `W.sidewalkRuns`. |
| `index.html` | Loads `people.js` after `town_night.js`; Options row "Pedestrians: On / Off". |
| `game.js` | 1 line: `S.peds` (stored as `bd.peds`, default On) wired to the new Options row. |

## How it works

- **Paths**: one walking line per sidewalk run (55-80 % of the way from the kerb to the shop fronts). Each run end is linked
  to any run end within 14 m, so walkers turn the corner round the block (85 %) or turn back.
- **Spots**: every 8 m along the paths (walkers), in front of each downtown lit shop window (standers, facing the glass),
  and six round the clubhouse door (standing in small groups, facing each other).
- **Figures**: procedural low-poly people in the golfer's plain style: hips, tapered torso with short sleeves, neck and head,
  hair or a cap, arms, legs with shoes. Heights 1.55-1.92 m, builds slim to broad, 6 skin tones, 7 hair colours, 4 caps,
  12 tops, 7 trousers. No lettering.
- **Animation**: walk cycle (legs and arms swing in opposition, bob, hip sway), run (longer swing, forward lean), a hop when
  they jump aside, idle weight-shift and head turns for standers.
- **Drawing**: 6 InstancedMeshes (hips, torso, head, hair, arms, legs), shared Lambert material with per-instance colour:
  6 draw calls for the whole crowd (shadows on High only). Instance matrices are written straight into the buffers. No
  per-frame allocations: the pool is typed arrays built once.
- **Count**: Low 10, Medium 40, High 80, only within 150 m of the car (or the player on foot); re-placed past 165 m, out
  beyond 50 m where possible and fading in. Two thirds at dusk, one third at night.
- **The car**: anyone the car will pass within 3.5 m in the next 1.6 s at over 5 m/s, or anyone within 5 m of a moving
  car (mounted kerb), hops and runs aside at 5.5 m/s away from the car's path, then walks back. A walker meeting a parked
  car on the walk turns back. If the car still overlaps someone, they shrink away in 0.3 s and reappear elsewhere.
- **Hidden** during races, in photo mode and when Options > Pedestrians is Off.

Public: `W.people = { count, max, paths, spots, ms, dodges, vanished, list() }` (list is for tests only).

## Testing

- physics, offroad, tyre, sim controls, force feedback, cart checks: all pass.
- Stress test (monkey, 700 steps): 0 errors.
- Scripted ram test (drive at a walker or stander from 30 m, full throttle, 6 trials): dodges in every approach, nearest
  pass 3.8-6.8 m, 0 vanished. An earlier run found walkers walking into a car parked on the walk; they now turn back.
- Cost: update about 0.2-0.9 ms per frame in SwiftShader with 30-80 people.

## Shortcuts (marked `// ponytail:` in the code)

- The "fade" when the car overlaps someone is a quick shrink, not an alpha fade (an instanced alpha needs a shader patch).
- People are not solid: the car never collides with them (they always get clear or vanish instead).
- Frustum culling is off on the instanced meshes (instances spread over 300 m); fine for 80 people.
- People are spread evenly over the 150 m radius, so a single block can look quiet on High; weighting spawns towards the
  square or towards the camera's view would make the crowd read denser.
