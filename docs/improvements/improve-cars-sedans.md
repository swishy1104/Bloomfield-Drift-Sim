# High-detail sedans: Crown Victoria P71, Passat B8, Dart (branch `improve/cars-sedans`)

## What changed and why

Three player cars that were still the simple lofted models of `cars.js` now have high-detail models built the way `car_e300.js` builds the E300:

| Car (spec id) | File | Triangles | Draw calls | Notes |
|---|---|---|---|---|
| Ford Crown Victoria Police Interceptor P71 (`crownvic`) | `car_crownvic.js` | ~141k | 30 | black-and-white livery, push bar, A-pillar spotlight, flashing roof light bar |
| Volkswagen Passat B8 (`passat`) | `car_passat.js` | ~135k | 29 | tornado line, four-bar grille into LED lamps, two-piece tail lamps |
| Dodge Dart 2013-16 (`dart`) | `car_dart.js` | ~116k | 29 | crosshair grille, ringed projector lamps, full-width racetrack tail lamp |
| (reference) Mercedes E300 | `car_e300.js` (unchanged) | ~130k | 32 | |

- **`car_kit.js` (new, shared)**: the E300's machinery generalised so a car file only describes its own shape: the lofted skin (stations x 49 rows, side/top/floor fields, front and rear faces as plan sweeps), region cutting (windows, lamps, grilles, livery), lamp housings behind clear lenses, sweeps and patches, tyres, brakes, a generic alloy wheel, wheel wells, materials and the common assembly (`BD.carKit`). `car_e300.js` is not touched. Two improvements over the E300 code: a long skin cell that an outline crosses is first cut into a grid and crossings are found by bisection, so outlines on near-vertical faces stay clean; floor rows that wrap up the nose or tail take the paint instead of the black underside.
- Each car file wraps `BD.buildCar` for its own id only (every other id falls through), returns the usual `{ group, wheels[FL,FR,RL,RR], steer[L,R], brake, setLights, noseX, tailX, cockpit }`, takes wheelbase, track, tyre radius, length, width and height from its spec in `physics.js` (the body sits on the physics: wheels at +a / -b, tyres of the spec radius), builds once and caches (also warmed when the page is idle), and gives fresh materials per build.
- Paint: the body is material `paint` in the spec colour, so the garage paint chips recolour it. On the Crown Victoria the chips recolour the dark panels; the white doors and roof are a separate `paint2`.
- Lights: head, tail, marker, DRL and plate lamps light at dusk and night through `setLights`; night beams come from `BD.headBeam` like the E300. Brake lamps use the `brake` material the game recolours.
- Cockpit: every car has a real interior seen through the glass and from the driver's seat (dash with vents, instrument hood and dials with the live needles of `BD.makeCockpit`, centre screen or radio, console and shifter, shaped seats, rear seat, mirror, sun visors) and the articulated wheel of `BD.makeCockpit` at the car's own column position with the eye at a realistic height (Crown Vic 1.19 m, Passat 1.19 m, Dart 1.17 m). The Crown Vic adds the police console with radio heads, a laptop on a pole mount, a column shifter, the spotlight handle and a prisoner partition.
- No logos, badges, emblems or lettering anywhere (the old Crown Vic's "POLICE" door text is gone; badge places are plain). All geometry and textures are procedural.

### Crown Victoria light bar
- **L** toggles the roof light bar while driving the Crown Victoria (not in menus, photo mode or text fields). L was free: no binding in `game.js`, `sim-controls.js`, `player.js`, `golf.js`, `radio.js` or `challenges.js`. Also callable as `BD.policeLights.toggle()`. A toast says "Light bar on/off", and the Controls panel lists the key.
- Red (driver side) and blue double flashes on a 0.8 s cycle, with an all-on burst every fourth cycle. At Medium and High two coloured point lights flash with it and light the street and the car; at Low the bar only glows (no extra lights). The lights are made on first use and only for the player's car (ghosts never flash). No per-frame allocation (colours are set in place in `onBeforeRender`).

## Second pass: traced from photos
After review, all three were reworked against reference photos (Wikipedia/Commons, fetched slowly with a descriptive User-Agent and
cached; used only for tracing, never committed). For each photo the car was rendered from a matching camera (position, aim and field
of view fitted by eye until wheels, nose and roof lined up) and the photo, the render and a 50 % blend were put side by side with a
small script; the shapes were then adjusted until silhouettes and features matched. What changed:
- **All three:** the glasshouse sat too far back. On all three real cars the windscreen starts right over the back of the front wheel
  (and the Crown Vic's B-pillar stands near mid-wheelbase). Each file now maps its cabin outlines through a warp `GW(x)` that shortens the
  bonnet, moves the cabin forward (Passat 15 cm, Dart 12 cm, Crown Vic 30 cm) and stretches the boot deck. Door shut lines keep their
  lower ends round the arches, and the rear door lines now arc over the rear wheel instead of cutting through the opening.
- **All three:** the black B-pillars and quarter-glass dividers were missing (their region condition had the wrong sign). Fixed. The
  wheel-well liners now meet their inner wall (no striping).
- **Crown Victoria:** taller rounded-rectangle headlamps and a taller black honeycomb grille. The cabin is now over the middle of the
  wheelbase, which gives the long flat bonnet and the long boot of the Panther platform, with the slight wedge and long rear overhang.
- **Passat B8:** the four-bar grille runs into slim angular headlamps as one band. The lower intake is now the B8's wide, thin black
  band low on the bumper with a chrome strip and slit fog lamps (it was a trapezoid). The wheel arches fit the tyres more tightly, the
  side glass is taller, and the boot and diffuser chrome are clean swept parts.
- **Dart:** a nose rounded in plan with a lower bonnet. The wide black crosshair band (two chrome bars and a centre bar) sits between
  the low inner ends of long swept headlamps that rise into the wings. Below it there is a smaller honeycomb lower grille and fog-lamp
  pods. The racetrack is now a red ring with a gloss-black centre, the plate sits on the bumper, the round tips are at the far corners,
  and the beltline is higher. Interior: the screen sits between two square vents in a gloss-black bezel, with three round climate knobs.

## How to use
Nothing to configure: pick the car in the garage. `L` for the light bar in the Crown Victoria. Debug hooks: `BD.cvInfo()`, `BD.passatInfo()`, `BD.dartInfo()` (build statistics), `BD.kitNormals = true` before a build (normal shading), materials named `cv.*`, `passat.*`, `dart.*`.

## Decisions taken without asking
- **One shared kit file** instead of three copies of the E300 code: less code to review and merge, and the outline fixes help all three. Loaded right after `car_e300.js`, then the three cars (`car_kit.js`, `car_crownvic.js`, `car_passat.js`, `car_dart.js`).
- **Passat size**: the physics spec (4.87 m long, 1.49 m high, 2.80 m wheelbase) is the North American Passat's, about 10 cm longer than the European B8 the task names. The model keeps the spec size (so it sits on the physics) with the B8's styling; the extra length is in the overhangs.
- **Crown Vic wheels**: the spec's tyre radius (0.345 m) is a 235/55 R17, so the model has the later P71/P7B 17-inch police steel wheels with chrome centre caps.
- **References**: dimensions from the published specifications; shapes traced from Wikipedia/Commons photos (Crown Victoria P71 front three-quarters, Passat B8 saloon front three-quarters and a B8 rear for the lamps, Dart Rallye front three-quarters, Dart GT rear three-quarters, Dart interior, and the Fiat Viaggio, which shares the Dart's body, for the profile). The photos stay out of the repository, including the report. Commons rate-limits automated requests, so thumbnail URLs were computed from the file names and downloaded minutes apart. No side-on photo could be fetched for any of the three, so profiles were matched in three-quarter views.

## Tests and results
- Syntax check of all new files: OK.
- `node tools/physics_check.js`, `offroad_check.js`, `tyre_check.js`, `sim_controls_check.js`, `force_feedback_check.js`: all OK / passed.
- Random stress test (`W=640 H=360 Q=0 node tools/shot.js monkey.png "$(cat tools/monkey_page.js)"`, which swaps cars and presses L): 700 steps, **0 errors** (rerun after the second pass: 0 errors).
- Looked at each car from front, rear, side, top and close-ups next to the E300 in daylight and dusk (car viewer), and in the game: chase camera, cockpit view, night with headlight beams and the light bar flashing (screenshots below). The game loads with no page errors.

## Known limits
- Matching is by eye in three-quarter views; there was no side elevation photo or published drawing, so small profile errors (a few cm) are likely. The Passat's lower front corner still shows a small facet where the face meets the side under the headlamp.
- The Crown Vic's reverse-lamp sections are small and slightly ragged at their edge at close range.
- Light bar: one flash pattern; no takedown/alley lights and no gamepad binding (`// ponytail` in the file notes the upgrade path).
- Like the E300, the body cast shadows come only from the paint, trim and gloss meshes; interior parts are simple shaded solids.

## Screenshots
- `shots/improve-cars-sedans/lineup-front.jpg`: Dart, Passat, Crown Victoria and E300, daylight.
- `shots/improve-cars-sedans/lineup-rear.jpg`: the same from behind (racetrack, two-piece and wrap-round tail lamps).
- `shots/improve-cars-sedans/crownvic-night-lightbar.jpg`: in game at night, light bar on.
- `shots/improve-cars-sedans/profiles.jpg`: side elevations of the Crown Victoria, Passat and Dart.
