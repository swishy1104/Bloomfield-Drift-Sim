# Car damage (improve/damage)

Hits now leave marks. Walls, buildings, posts, traffic, police boxing you in or a PIT, and rivals racing wheel to wheel all dent the body, scrape the paint and crack lamps and glass. A badly hit front steams. In **Full** damage the car also pulls to one side, loses top speed and can get a puncture.

![E300 after a front-left hit](shots/improve-damage/e300-front.jpg)

## What changed

| File | Change |
|---|---|
| `damage.js` (new) | Detects impacts, dents the body, scrapes the paint, cracks lamps and glass, makes smoke, sounds and the HUD outline, adds the Options row, handles repair |
| `index.html` | Loads `damage.js` right after `pursuit.js` (one line) |
| `game.js` | The input line adds `BD.damage.steer` to the steering and multiplies the gas by `BD.damage.gasMul` (one line, Full mode only; both are neutral otherwise) |
| `career.js` | A **Body shop** row in the garage's upgrade box: *Repair · $cost*, shown only when the car is damaged |

`physics.js` is not touched. Punctures use its existing `car.flat[4]` hook.

### 1. Impact detection
- `game.js` resolves every contact as an impulse on `car.vx/vy/r`. Each frame, `damage.js` compares the change in velocity with what the tyres can do (1.5 g × dt + margin). Anything above that is an impact.
- The impact's direction and the change in yaw give its line of action (r × J = Izz·Δr / m). That line is followed out to the car's plan outline (`noseX`, `tailX`, half width) to find the **contact point**. The point falls into one of 8 zones: front, rear, left, right and the 4 corners.
- An excess above 2.4 m/s is a **dent**. Smaller repeated excesses (rubbing a wall or a police car) are a **scrape**. Teleports, `placeCar` (`car.fresh`), car swaps and walking on foot are ignored.

### 2. Visual damage (one generic method, every model)
- **Dents:** on the first hit, each deformable mesh of the car gets its own `BufferGeometry`. Position and normal are cloned once; every other attribute and the index stay shared, so the car files' geometry caches are never touched.
  - Vertices within R of the contact point are pushed inwards with a smoothstep falloff, times smooth "buckle" noise hashed on rest position. Split seams therefore stay closed.
  - The push is capped at 18 cm per vertex, and normals tilt into the bowl.
  - Lamp patches and glass are dented with the skin, so nothing floats.
  - Wheel pivots, additive glows and huge helper meshes are skipped.
- **Scraped paint:** an `onBeforeCompile` patch is chained onto each paint material (`view.paint`), with its own program cache key. It adds up to 8 scrape spots that darken the paint to primer with bare-metal streaks, raise roughness and lower metalness.
- **Cracked lamps and glass:** lamp and glass materials are found generically: material names (`*.lamp`, `*.glass`, …), `transmission > 0`, or cars.js's lamp sheet. They get a patch with up to 6 crack spots: a 3D Voronoi crack web that also dims the lamp.
  - Each crack is placed on the lamp or glass vertex nearest the hit, within 0.9 m.
  - The patch is used instead of swapping materials, because cars.js merges all lamps into one mesh, and `setLights` (night lamps) must keep working on the real material.
- **Smoke:** 40 soft points rise from the bonnet once the front zone passes 0.55. It is light steam in Visual, and darker, thicker smoke in Full after a heavy hit.

### 3. Mechanical damage (Options → Damage: Off / Visual / **Full**)
- **Alignment pull:** a front-corner hit adds a steering offset toward the damaged side, capped at ±0.05 of full lock.
- **Top speed:** a heavy front hit eases the gas off above a cap of 70 − 40·severity m/s. The cap is never below 35 m/s (78 mph).
- **Puncture:** a very hard corner hit flattens that wheel, and so does a landing above 6.5 m/s (a kerb strike). The tyre goes down to at most 0.6 through `car.flat`. Pursuit's own spikes are unchanged.
- In **Off**, no patches are installed and nothing is tracked. The default is **Visual**. The choice is saved as `bd.damage`.

### 4. Sound
- **Crunch:** a filtered noise burst, a low thump and a few glass "tinkles" per dent, scaled by the impact.
- **Scrape:** one looping band-passed noise voice whose level follows the rubbing and whose pitch follows the speed.
- It plays on `BD.audio.context`, uses the master volume and is silent with Sound off. `audio.js` is not edited.

### 5. HUD
A small top-view car outline sits above the minimap. Its 8 panels tint from white through orange to red. It shows only once the car is damaged and does not overlap the rpm dial or the minimap. On touch screens it sits under the top-left map.

![HUD outline](shots/improve-damage/hud-outline.jpg)

### Repair
Damage is repaired by:
- a car change, or fitting an upgrade (both rebuild the model)
- the **Reset** button, pause-menu Reset, or **R**
- the garage's **Repair** button, which costs $60 + $900 × damage and is free in career free mode.

During a police chase, the repair leaves pursuit's spike punctures alone.

## Public surface
`BD.damage` exposes:
- `mode`, `setMode('off'|'visual'|'full')`
- `zones` (Float32Array(8), each 0..1), `total()`, `cost()`, `repair()`
- `hit(x, z, dv)`: a car-local contact point and Δv, for tools
- `steer`, `gasMul`, `info()`

Game events: `damage(zone, dv)` and `repair`.

## Tests
- All six checks pass: `physics_check`, `offroad_check`, `tyre_check`, `sim_controls_check`, `force_feedback_check`, `cart_check`.
- Stress test (`tools/monkey_page.js`): 700 steps, **0 errors**.
- Browser harness:
  - A synthetic 11 m/s backward impulse (the same path a wall collision takes) is detected as a front hit, and a sideways one as a left-side hit.
  - `BD.damage.hit()` was run on the E300, Mustang, Ranger, Mazda3, Crown Victoria and Miata: each got 11–14 dented meshes, 4–7 lamp and glass meshes found, scrapes and cracks.
  - Repair resets everything, and the HUD hides after repair.

![Crown Victoria](shots/improve-damage/crownvic-front.jpg)
![Mustang at night: steam, cracked lamp](shots/improve-damage/mustang-night-smoke.jpg)

## Known limits
- `// ponytail` notes: scrape and crack spots live in mesh-local space. That is car space for the lofted skins, but a part with its own transform (a mirror) shows its scrape slightly off. The upgrade path is a per-mesh matrix uniform.
- Dents are radial pushes along the impact direction, not a crush simulation. Very heavy repeated hits make a crumpled front, not folded sheet metal.
- Doors, bonnet and bumpers do not detach, and there are no loose parts or debris beyond `game.js`'s sparks.
- The first dent on a car clones its body attributes, a one-off cost of a few milliseconds on the E300 (~130k triangles).
- Traffic, police and AI cars do not take visual damage; only the player car does.
- Screenshots come from the SwiftShader harness. The Crown Victoria shot is from a slightly stronger tuning than the final one.
