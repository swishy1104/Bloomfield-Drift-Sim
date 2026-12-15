# High-detail Ford models: Mustang GT (S550) and Ranger Splash (branch `improve/cars-ford`)

Two player cars now have models built to the standard of `car_e300.js`: the Ford Mustang GT coupe (spec id `mustang`)
and the 1993-97 Ford Ranger Splash regular cab Flareside (spec id `ranger`).

![Mustang next to the E300](shots/improve-cars-ford/mustang-day.jpg)
![Ranger next to the E300](shots/improve-cars-ford/ranger-day.jpg)

## What changed

| File | Change |
| --- | --- |
| `car_mustang.js` (new) | The Mustang model, plus `BD.carKit`, the loft kit both new cars are built with. |
| `car_ranger.js` (new) | The Ranger model. It uses `BD.carKit`, so it loads after `car_mustang.js`. |
| `index.html` | Two script tags right after `car_e300.js`. No other edits. |

Both files wrap `BD.buildCar` the same way `car_e300.js` does. They handle their own id only and pass every other id
through. They return the same shape: `{ group, wheels[FL,FR,RL,RR], steer[L,R], brake, setLights, noseX, tailX, cockpit }`.
No physics, shared code or other cars were changed.

### The loft kit (`BD.carKit`, in `car_mustang.js`)

The E300's skin builder is tied to one car's measured curves. The kit generalises it so that new cars are described by
data:

- **Section keys.** A section is ten key points, each a curve along the car: floor, floor edge, sill or rocker, lower
  body, body-side character line, shoulder, glass base or belt, roof rail, crown edge and top. Rows between keys follow a
  Hermite curve. Each key has a crease weight from 0 to 1. At 0 the curve passes smoothly through the key, at 1 it forms a
  crisp crease with two normals per row. The weight can vary along the car: the Mustang's hood dome edge fades out
  without a kink.
- **End caps.** The nose and tail grow from the end sections. Each row runs forward or back on a superellipse in plan
  view, with its own depth, plan exponent, linear drop and curl. One grid therefore gives the shark nose, the hood lip,
  the bumpers and the deck lid on the Mustang, and the square bumper, grille face and cab back wall on the Ranger.
- **Region cuts.** These work as in the E300. Signed-distance outlines in side, front, rear or plan view split every skin
  cell they cross, and each piece takes its region's material. Openings stay empty and recessed parts fill them. Lamp
  lenses are emitted a second time, pushed inwards, as the housing seen through the clear lens.
- **Normals.** Normals come from the grid itself. Rows run round the section and stations run rearward, so `row × station`
  always faces out, including the cap tips where the section collapses onto the centreline.
- **Surface probe.** An axis-aligned ray against the raw skin returns `sideZ`, `topY`, `faceX` and `rearX`, plus normals.
  The parts use it to sit exactly on the body: shut lines, handles, lamps, the grille, wipers and the plate.
- **Shared helpers.** The kit also provides wheel builders (tyre, multi-spoke rim, disc or drum brake), `rbox` and `slab`
  for soft-edged cabin trim, the E300's material fixes, and `assemble`. `assemble` handles the meshes, wheel pivots,
  night lamps, `BD.headBeam` and the cockpit.

### Mustang GT (S550, 2018-23 facelift look)

- **Body.** Dimensions are taken from the spec: 2.72 m wheelbase, 1.62 m track, R 0.343. The body is about 4.75 m long,
  1.91 m wide and 1.38 m high. It has a long hood with a raised centre dome and two heat extractors with louvres, a forward
  leaning shark nose and an inverted-trapezoid honeycomb grille. Other features:
  - slim headlamps (two LED projectors, three slanted LED bars and an eyebrow light guide)
  - corner intakes with a blade, and a black splitter lip
  - the door character line and rear haunches
  - a fastback with a straight rear screen and a short deck with a lip spoiler
  - three-bar tail lamps in smoked housings, with a tail glow and a separate brake core
  - a diffuser with quad tips, and a blank plate with lamps
- **Exterior details.** Body-colour mirror caps with indicator strips, a flush door handle, shut lines, a round fuel door
  (left rear only) and wipers.
- **Wheels.** 19-inch ten-spoke (five split spokes) rims on 255/40 R19 front and 275/40 R19 rear tyres. Six-piston front
  calipers on slotted discs; the calipers are red with no script.
- **Cabin.**
  - Twin-cowl dash, with the cluster recessed so that the cockpit's gauge pod and needles are visible.
  - Centre stack with a screen, two round vents and the toggle row.
  - Outer vents, console and shifter.
  - Sport buckets with bolsters, the 2+2 rear seat, door cards, armrests and the mirror.
  - The articulated wheel from `BD.makeCockpit` sits at the driver's place. The driver's eye is at 1.115 m.

### Ranger Splash (1993-97 regular cab, short Flareside)

- **Cab and front clip.** These are one lofted skin. Dimensions are taken from the spec: 2.74 m wheelbase, 1.45 m track,
  R 0.33. The truck is about 4.70 m long and 1.62 m high. Features:
  - colour-keyed wrap-round front bumper with a black rub strip and valance
  - grille with two body-colour bars over a black egg-crate
  - flush head lamps with reflector bowls, and wrap-round amber corner lamps that glow at night
  - raked windscreen, cowl panel with vent slots, one-piece door glass and the back glass
  - square cab back, high-mount stop lamp, black truck mirrors and handles, and a fender antenna
- **Flareside bed.**
  - Narrow box walls with rolled top rails and stake-pocket caps.
  - Front wall, and a tailgate between corner posts. The posts carry the tail lamps (red lens, tail glow, brake core and
    reverse lamp).
  - Painted ribbed floor.
  - Two step-side fenders lofted round the rear wheels. Their inner side is dark.
  - Step pads with black treads, side reflectors, and a chrome step bumper with the plate.
- **Chassis.** A boxed ladder frame with the kick-up over the axle, and crossmembers. Underneath:
  - the solid rear axle with the differential and pinion, four-leaf springs, shackles and shocks
  - Twin I-Beam front axles with coil springs
  - the driveshaft, exhaust with muffler and tailpipe, the engine sump and gearbox
  - the spare under the bed
- **Wheels.** 15-inch polished five-spoke alloys on 215/65 R15 tyres. Front discs with single-piston calipers, rear drums.
- **Cabin.** Dash with the round-gauge hood (the cockpit's gauges sit in it), centre stack with radio and heater panel,
  glovebox, vents, floor shifter, 60/40 bench with head restraints, door cards and mirror. The driver's eye is at 1.40 m.

Both models follow the asset rules: no logos, emblems or lettering anywhere. The pony, the blue oval, the tailgate
lettering, the Splash decals and the caliper script are all left out.

## How to use

Choose the Mustang GT or the Ranger Splash in the garage, as before. The paint chips recolour the body, because only the
body paint material carries the factory colour. Every other material is nudged off that colour, as in `car_e300.js`.

Debug hooks:
- `BD.mustangInfo()` and `BD.rangerInfo()` return build statistics.
- Materials are named `mustang.<part>` and `ranger.<part>`.

`node tools/carview.js out.png mustang` (or `ranger`) renders the model alone from six angles. The `CAM=...`, `DUSK=1` and
`W`/`H` options also work for close-ups.

## What I tested

| Check | Result |
| --- | --- |
| Syntax check of both files | ok |
| `tools/physics_check.js`, `offroad_check.js`, `tyre_check.js`, `sim_controls_check.js`, `force_feedback_check.js` | all OK |
| Random stress test (`monkey_page.js`, Q=0) | 700 steps, **0 errors** |
| Mustang build | 114,928 triangles, 30 meshes, about 340 ms first build (node), cached builds about 0 ms |
| Ranger build | 95,264 triangles, 30 meshes, about 120 ms first build, cached about 1 ms |
| Length from the built model against the spec | Mustang 4.75 m (spec 4.78), Ranger 4.705 m (spec 4.69) |

In the game (Chromium/SwiftShader, Q=2), both cars were checked next to the E300 from the front and rear three-quarters,
by day and at night. At night the lamps and beams were on: tail bars and brake cores glow, and the headlamp beams work.

The cockpit view works for both. The articulated wheel turns, the gauges are visible, and the glass is hidden as in the
E300. Driving and drifting in the Drift build work: the wheels spin and steer and the brake material lights. In the
garage the paint recolours the body.

Close-up checks found and fixed these problems:
- a flipped-normal patch at the Mustang's hood lip (the normal-orientation fix in the kit)
- a kink where the hood dome crease switched on and off (fixed by the crease weights)
- inverted shading on the bed walls
- the wheel-well return strip z-fighting with the liner

![Mustang at night](shots/improve-cars-ford/mustang-night.jpg)
![Ranger cockpit](shots/improve-cars-ford/ranger-cockpit.jpg)

## Decisions made without asking

- **Model years.** The Mustang is the 2018-23 GT facelift: slim LED lamps with the three slashes, hood extractors and
  quad tips, which suit the orange spec colour. The Ranger is the 1993-97 Splash with a colour-keyed front bumper and
  grille, and a chrome rear step bumper.
- **Where the kit lives.** The kit is in `car_mustang.js`, because the task allows two new files and two script tags.
  `car_ranger.js` needs it. If `car_mustang.js` is missing, the Ranger quietly falls back to the old builder.
- **Reference material.** Wikimedia rate-limited this session's downloads (HTTP 429), so I could not trace proportions from
  photos. The shapes come from published dimensions and from my knowledge of the vehicles. Nothing was downloaded or
  shipped.
- **Tail lamp placement.** The Flareside's tail lamps sit on the rear corner posts of the box, beside a narrower tailgate.

## Known limits

- The Mustang's face and the Ranger's grille are close, but not traced. A photo-trace pass like the E300's `shape.json`
  would tighten the grille shape, the lamp outlines and the side scallop. The kit's key curves and outlines are where to
  change them.
- // ponytail: the axle, springs and shocks are part of the body, so they do not follow the wheel pivots when the game
  moves them for suspension travel (a few cm). The upgrade path is to parent the axle to a group driven by the rear
  pivots.
- // ponytail: the cabin is built from soft-edged boxes and extruded profiles. It has no stitched or upholstered detail
  and no switch lettering. That is enough for the cockpit camera; sculpted seats would need a loft of their own.
- Neither model scales with the quality preset, the same as the E300. Each is one car at about 100k triangles and 30
  draw calls. Traffic and parked cars keep their cheap models.
- The Splash decals and the Mustang's badges are left out by rule. Paint-only stripes could be added later as plain
  shapes.
