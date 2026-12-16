# Bloomfield Drift changelog

## 0.49.1

- Free Play has races again, from the Races menu only: the preset races (the Taco Bell Run included), your own courses and the course creator. The race markers out in the world stay hidden, and races pay nothing in Free Play. The Race ghost option is back in Free Play's Options.

## 0.49.0

### Story and Free Play

- The title screen now asks how you want to play:
  - **Story** is the game as it was: races, events, jobs, golden apples, drift zones, speed traps, the career, money and the police.
  - **Free Play** is just driving. There are no races (the Taco Bell Run included), events, jobs, goals or career, and no cash. Every car is in the garage, with free paint, upgrades and repairs. In golf you get the Tour clubs, with free rounds and a free cart.
- Free Play never touches your Story save. Cars, paint, upgrades and money from a Free Play session last until you go back to the menu.
- The pause menu has a Main menu button, and its heading shows the mode you're in. In Story you have to lose the police first.
- On the title screen, the Garage, Options and Controls close with Back, so you still pick Story or Free Play.

### Golf

- You play golf as Happy G: on the leaderboard, on the scorecard and in the match and skins messages.

## 0.48.0

### Map

- The Map (T, or the Map button) now covers the whole game world. Zoom all the way out to see Bloomfield, IN-157, US-231 and SR-54 through Switz City to Linton, then drag anywhere and tap any road to drop your car there.
- Phil Harris Golf Course is drawn on the map with its fairways, greens, bunkers, ponds, cart paths, clubhouse and hole numbers. Place names are labelled.
- New quick drop: Phil Harris Golf puts you in the course car park facing the clubhouse.
- The minimap shows the course when you drive there.

### Golf

- Four holes are longer, with new back tees, tee boxes and fairway leading out from them. Trees in the way of the new tee shots were cleared.

  | Hole | Card | Before | Now |
  |---|---|---|---|
  | 2 | 366 yd | 271 yd | 337 yd |
  | 12 | 454 yd | 302 yd | 434 yd |
  | 13 | 389 yd | 301 yd | 389 yd |
  | 16 | 338 yd | 172 yd | 284 yd |

- Holes 2 and 16 can't go further back: other holes' greens, tees and lines sit behind them. The tee shot on 12 carries over the corner of hole 3, as it has to on the space available.
- The old tees stay as forward tee boxes.

## 0.47.1

- The driving hint (W gas · S brake · …) no longer stays on screen while you walk or play golf, where it covered the club picker. It shows only while you're in a car.

## 0.47.0

### Golf

- Phil Harris now uses the real scorecard from the back tees: par 71, 6,013 yards. Each hole shows its real par, yardage and handicap (HCP) in the hole banner and on the HUD.
- The holes follow the real routing. The game's old hole 1 is now hole 10, as it is in real life, and the rest were matched to the card by length and by the walk from each green to the next tee.
- Four holes play shorter than the card because the course map doesn't include their back tees: hole 2 (about 271 of 366 yd), hole 12 (302 of 454), hole 13 (301 of 389) and hole 16 (172 of 338). The live "yards to pin" shows the real distance on the map.

## 0.46.0

### Golf

- The golf cart is faster, about 44 km/h (27 mph) instead of 24 km/h, and quicker off the line. It now drives as a drift build, so it slides on the handbrake or a flick of power, on grass as well as paths.
- The holes are in the right order: the game's old hole 1 was the real 10th, so the two nines are swapped.
- Controllers set up with Options > Set up buttons now work for golf and on foot (swing, clubs, camera, walking, get in and out), not only for driving. Setup has a new step for the X (get out / interact) button.

## 0.45.0

### Pedestrians

- People now walk the downtown sidewalks around the courthouse square and along the main streets. Some window-shop at lit storefronts, and a few stand around the Phil Harris clubhouse. There are fewer at dusk and night.
- They come in varied heights, builds and outfits. They hop or run aside when a car comes fast or mounts the kerb, and nobody is ever hit.
- They are hidden during races and in photo mode. Options > Pedestrians turns them on or off. The crowd size scales with Graphics: 10 on Low, 40 on Medium, 80 on High.

### Performance

- Big town, terrain and instanced meshes are split into chunks so parts off screen are not drawn, and small detail fades out at a distance. This cuts 22–39 % of the triangles drawn on Low and High.

### Fixes

- Grass no longer grows through the downtown sidewalks.

## 0.44.0

### Damage

- Cars now take visible damage: dents where you hit, scraped paint, cracked lamps and glass, and steam or smoke from a badly hit bonnet. Impacts make crunch and scrape sounds.
- A small car outline above the minimap shows which panels are damaged.
- Options > Damage: Off, Visual (default) or Full. Full adds a steering pull after front-corner hits, a lower top speed after heavy front hits, and punctures. Every effect is capped so the car stays drivable.
- Repair by changing cars, pressing Reset or R, or paying in the career garage.

### Fixes after the 0.43 merge

- Police: the bust screen no longer sticks and the next chase no longer busts instantly. You can't escape a chase by starting a race, using the map drop, or buying golf. Police come back after golf. The flashers sit on the Crown Vic's light bar, and the L key only lights your own car.
- Career: locked events no longer pay out from the Races panel. Map drops can't finish deliveries or taxi fares. Events can't start in the middle of a golf round. The Getting Started card closes with Enter, Escape or the gamepad, and closes itself after 12 seconds.
- Rain slows rivals and police in corners as well as you. Picking Clear dries the roads at once.
- Traffic now brakes for police and rival cars.
- Grass no longer grows through sidewalks and front walks. The sky follows the Graphics setting. Wet roads reflect the new street lights, and downtown lamps light up at dusk.
- Golf no longer takes the L and Space keys while you are driving.

### Performance

- Rival, police, ghost and parked cars switch to a simple stand-in model at a distance, which cuts up to about 20% of draw calls during races.

## 0.43.0

### Cars

- New high-detail models for the Ford Mustang, Ford Ranger (flareside bed), Mazda3, Mazda MX-5 Miata, Ford Crown Victoria (light bar on L), VW Passat and Dodge Dart, with full cabins.

### Career and police

- Career mode with 31 events, 5 named rivals and the night-time Courthouse Crown final. Start with $500 and buy cars from $3,500 to $14,000.
- Police pursuits with box-ins, PIT manoeuvres, spike strips that puncture tyres, and a search circle. Turn them off in Options > Police.
- First-run onboarding.

### Golf

- A visible golfer whose swing follows the meter, 1 to 3 AI partners, stroke, match and skins play (with carry-overs), a shot tracer, flags and tee markers, and golf cart sound.

### World and graphics

- Physical sky with moving clouds, moon and stars, plus a Dawn time preset.
- Weather: clear, cloudy, rain, fog or random. Rain makes roads wet, with puddles and lamp reflections, and reduces grip.
- Detailed asphalt and grass textures, swaying grass, steadier shadows, and colour grading for each time of day. Post effects can be switched on or off.
- Sidewalks and kerbs, 229 street lights and 714 porch lights across town.

## 0.42.13

### Sim racing

- Added automatic binding for the Xbox/PC Logitech G923 on Windows and manual calibration for separate wheels, pedals and shifters.
- Added a live input tester for steering travel, pedals, gear selection and wheel buttons. Individual G923 bindings can be restored after calibration.
- Added Windows DirectInput force feedback for the Xbox/PC G923, with adjustable strength, centering and damping. Centering works at a standstill.
- Fixed paddle and H-pattern handoff, shifter disconnects, pedal reconnection and controller input after focus changes. Force feedback recovers when an output request stalls.
- Cars roll naturally on slopes in neutral or with the clutch depressed. Free-revving in the Drift build leaves the car's heading steady.

### Cockpit and races

- Added a first-person cockpit with a steering wheel that mirrors calibrated steering. Camera selection, field of view and seat position are saved.
- Races record checkpoint splits and display pace against the fastest saved split run for that route. The finish screen shows checkpoint times, and the race ghost can be hidden in Options.
- Fixed countdowns on race restart, checkpoint display, minute rollover, final-corner drift scoring, and navigation between the pause menu, map and course editor.

### Free roam and golf

- Photo mode has its own camera and keeps driving, walking and golf shortcuts from interrupting it.
- Parked cars stay in place while the player walks. Tight spaces with blocked exit points keep the player in the car.
- Saved golf rounds resume at the correct hole and preserve water penalties. Finished scorecards use the same net score as round history.
