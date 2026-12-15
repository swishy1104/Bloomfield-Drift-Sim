# High-detail Mazda3 and Mazda MX-5 Miata models (branch `improve/cars-mazda`)

## What changed

- **`car_mazda3.js`** (new) is the 2021 Mazda3 2.5 Turbo hatchback in Snowflake White Pearl. It wraps `BD.buildCar` for spec id `mazda3` only, the same way `car_e300.js` does.
- **`car_miata.js`** (new) is the MX-5 Miata ND roadster with the soft top closed. It wraps `BD.buildCar` for spec id `miata` only.
- **`BD.loftKit`** (in `car_mazda3.js`) is the E300's body engine made data-driven, so both cars share it:
  - a lofted skin with crisp rows on the character lines
  - region outlines cut into the skin as signed distances
  - sweeps, front/rear patches, tyre, rim and brake builders
  - the shared material set and the assembly (wheels, lights, cockpit)

  Three engine fixes were needed for these shapes:
  - The side/top junction search now finds the first root, or a tangential touch. Without this, a face meeting the top at a shallow angle folded the skin.
  - Large skin cells are subdivided where a thin lamp outline lies inside them. Only regions marked `fine` (the lamps) are subdivided, which keeps the triangle count down.
  - The floor material is only used under the car.

  `car_e300.js` is untouched.
- **`index.html`**: two script tags were added right after `car_e300.js`. The Mazda3 script must come first, because the Miata uses its kit.

Both models keep the return shape `{ group, wheels[FL,FR,RL,RR], steer[L,R], brake, setLights, noseX, tailX, cockpit }`:
- Wheelbase, track and tyre radius come from the spec in physics.js. Length, width and height match the spec.
- The body is painted in the spec colour, so the garage paint chips work. No other material has that exact colour.
- Head lamps and night beams go through `BD.headBeam`.
- Geometry is built once, cached, and warmed when the page goes idle. Every build gets fresh materials.

**Mazda3** (about 142k triangles, 32 meshes):
- Body: long bonnet, cab set back, the window line kicking up into the thick C-pillar, hollow lower doors.
- Front: forward-leaning nose, dot-pattern grille in a gloss throat, gunmetal signature wing running under the lamps into the grille. Slim head lamps behind clear lenses, with a projector, the high-beam projector and LED guides.
- Rear: round twin-ring tail lamps (brake ring plus lit tail band) in slim units that run into the tailgate. Roof spoiler with the third brake lamp. Black lower bumper with reflectors, twin round exhausts, blank plate.
- Side and roof: gloss-black mirrors (Turbo), bright window surround, black B-pillar, body-colour handles, shut lines, fuel door, front and rear wipers, shark fin.
- Wheels: 18-inch black-metallic twin-five-spoke wheels on 215/45 R18, vented discs and calipers.
- Cabin: dash with the binnacle and three dials (live speedometer needle), 8.8-inch screen, vents, console, sport seats and rear bench, door trims, visors, mirror.

**Miata** (about 120k triangles, 32 meshes):
- Body: low bonnet sitting in a valley between the front wings, whose peaks carry the slim LED lamps. Wide five-point mouth with fins, the crisp door line, round rear haunches, short deck.
- Soft top: a closed woven top with a small rear window.
- Rear: round tail lamps with their inner bars, black diffuser, twin exhausts on the left.
- Side: frameless door glass, body-colour mirrors and handle, mast antenna.
- Wheels: 17-inch gunmetal ten-spoke wheels with 4 studs on 205/45 R17.
- Cabin: body-colour door tops (they follow the paint chip), three dials with a live tachometer, free-standing screen, round vents with bright rings, buckets, roll hoops.

There are no logos, badges or lettering anywhere: badge places are plain or empty, and plates are blank.

## Decisions taken without the owner

- **Overhangs.** The Miata's overhangs (0.76 m front, 0.85 m rear) and the Mazda3's (0.935 m / 0.80 m) are not in physics.js. They were set from the spec length and the reference photos.
- **Where the kit lives.** I put the kit in `car_mazda3.js` rather than a third file, because the task named exactly two script tags. `car_miata.js` does nothing if the kit is missing.
- **Exhaust side.** The Miata's exhausts are on the left, as on the reference cars.
- **Miata tail lamps.** These are separate parts that stand slightly proud of the wing, not cut into the skin. That keeps them clean where the deck meets the rear face.
- **Cockpit wheel.** The driver's view uses the shared articulated wheel from `BD.makeCockpit`, including its yellow top stripe. Each car's own three-spoke wheel is shown only in builds without a cockpit.
- **Live needles.** Each car has its own needle: the Mazda3 speedometer (0-160 mph) and the Miata tachometer (0-8000 rpm). They move by wrapping `cockpit.update`.

## Reference

The shapes were traced over Wikimedia Commons photos used only as reference; none are shipped:
- a 2019 Mazda3 hatchback (front three-quarter and rear three-quarter views)
- an ND RF in pure side view; its body below the belt is the same as the roadster's
- ND soft-top front and rear three-quarter views and its cabin

A rendered orthographic side view of the Miata overlays the RF side photo closely: wheels, door, belt and windscreen line up.

## Testing

All five required checks pass:

| Check | Result |
|---|---|
| `node tools/physics_check.js` | OK |
| `node tools/offroad_check.js` | OK |
| `node tools/tyre_check.js` | all ok |
| `node tools/sim_controls_check.js` | passed |
| `node tools/force_feedback_check.js` | passed |

The monkey stress test (`W=640 H=360 Q=0 node tools/shot.js monkey.png "$(cat tools/monkey_page.js)"`) reports 700 steps and **0 errors**.

In the game (`tools/shot.js` at High quality), each car was checked:
- next to an E300 in daylight and at night
- from the front three-quarter, rear three-quarter and side
- in the cockpit view, standing and moving
- driving with handbrake and steering

Wheels spin and steer, and brake lamps light. Separate orthographic, close-up and wireframe renders were used to iterate on the shape.

Build time on the first build is about 0.3 s (cached after that, and warmed on idle). Both cars are close to the E300's budget of about 130k triangles and 31 meshes.

## Known limits

- **Lamp-housing slot.** There are no side walls between a lens and the housing pushed in behind it (the same limit as the E300).
- **Mazda3 tail lamps.** There are small sliver artifacts at the inner tip of the lens.
- **Shut lines.** They ride just above the skin, as on the E300. They read slightly strong on the white Mazda3.
- **Mazda3 likeness.** The front face is close but not traced from a straight-on photo; no pure side or front view of the BP hatch was available. The grille and nose proportions could be refined against better reference.
- **Interiors.** They are modelled with rounded boxes and extruded profiles: good from the driver's seat, simpler than a scan.
- **Kit triangle cap.** The kit's lamp subdivision has a cap of 8 x 8 sub-cells. A very thin feature on a very large cell can still show steps (`// ponytail` notes in the code).
