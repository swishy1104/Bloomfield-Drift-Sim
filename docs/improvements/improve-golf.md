# Golf at Phil Harris: golfer, partners, course look, cart sound (branch `improve/golf`)

## What changed and why

### 1. A real golfer (new `golf_golfer.js`)
- A procedural person built as **one SkinnedMesh per golfer** (one draw call, shadows included). Every part is a primitive rigidly bound to one of 21 bones: hips, polo shirt with collar, head with cap / visor / ponytail, arms with sleeves, a glove on the lead hand, trousers, shoes, the club (grip, shaft, driver / iron / putter head) and a stand bag.
- The bones are posed every frame by the file's own solver, not animation clips:
  - forward kinematics for the hips, the bent and twisting spine and the head;
  - analytic two-bone IK for the arms and legs.
- **Walk and run cycles** come from the speed: stride, knee lift, lean, arm pump, hip sway and counter-twist.
- **The swing follows the 3-click meter.** The backswing tracks the meter's power, so the club goes back further with more power. The accuracy click starts the downswing, with lag and release. The ball leaves **at impact**, then the golfer holds the follow-through and finish: chest to the target, trail heel up.
  - **Chip:** narrow stance, little wrist and body turn.
  - **Putt:** bent over, a shoulder-rocked pendulum.
  - The bag is set down beside the golfer during a shot.
- In `golf.js`, a new phase `'strike'` sits between the accuracy click and impact, and `state.swing` tells the model what to play. The address camera now holds for half a second after impact, so you see the finish before the camera follows the ball.
- `player.js` uses this golfer and stands it correctly: a right-hander facing the ball, target on the left. The old stance was mirrored.

### 2. Opponents and modes (new `golf_ai.js`; changes in `golf.js` and `player.js`)
- **One to three AI golfers:** Dale, Marcy and Gene, each with a distinct look and their own ball.
- **They use the player's exact ball physics.** `golf.js` now exports it as `BD.golf.phys`, and the shot launch was refactored into one `strokeLaunch()` shared by the player, the preview and the AI.
- **How they play:**
  - They wait at the tee until you have teed off, then play in turn, then play ready golf: the golfer farthest from the pin goes first.
  - Nobody swings while another ball is in the air or while you are addressing your ball.
  - An AI will not hit while you stand in its line (it waits, then shouts "Fore!").
  - Each shot is played visibly: walk, address with a waggle, swing, flight. Rules match yours: water drop, OOB stroke and distance, max-stroke pick-up.
- **Shot planner:**
  - **Putts:** the AI reads the green by simulating the roll on the real slopes, aiming for the ball to die 35 cm past the cup.
  - **Full shots:** it tries the clubs that fit, finds the power by bisection, and scores each option by distance to the target plus penalties for water, OOB, bunkers and rough. It also corrects its aim for wind.
  - **Long holes:** it follows the hole's centre line (dogleg aware).
- **Skill levels** (`Weekend`, `Club`, `Pro`) set the execution noise: power, the meter's accuracy (which becomes sidespin), aim, putt speed, how well the break is read, and mishits. Measured over 9 simulated rounds each on the par 68:

  | Level | Average score |
  |---|---|
  | Weekend | 86.3 |
  | Club | 78.2 |
  | Pro | 68.6 |

- **Modes** (pro shop):
  - **Stroke play:** alone or with 1–3 partners, with a leaderboard.
  - **Match play:** against Dale, now really played hole by hole instead of a random score table.
  - **Skins:** against 1–3 golfers, $5 a skin, ties carry the skin over, winnings paid to the wallet at the end of the round.
- **Hole flow:** when you hole out first you wait for the partners, and **Space** plays out the rest of their hole instantly. The results toast follows: skin won or carried, match hole won, lost or halved.
- **Watch camera** for partners' shots within 160 m: a down-the-line view of their swing, then it follows their ball. **Space** skips it; **V** or the Options toggle turns it off.
- **On screen:** a leaderboard card (**L**), opponent rows on the scorecard, and a standings table (position, to par, gross, thru, skins, $).
- **Saved rounds** now include the partners' cards, balls, skins and the carry-over.

### 3. Course look (new `golf_dress.js`; changes in `golf_world.js`)
- **Waving flags:** the cloth moves in the vertex shader, streaming with the round's wind and hanging limp in a calm. They carry the hole number (red on the front nine, yellow on the back), on white poles.
- **Cups** with a white liner.
- **Tees:**
  - Real tee markers (white; blue back and red forward sets where the tee box reaches).
  - A tee sign facing the golfer, with hole, par, yards and a drawing of the hole.
  - A ball washer and a bench at every tee.
- **Yardage:** 100 (red), 150 (white) and 200 (blue) yard plates on the centre line, with matching posts at the fairway's edge.
- **Rakes** lying across bunker lips.
- **Ground shader:** a distance-field texture (to the green, to mown grass, to bunker edges) adds:
  - a collar round every green;
  - a first cut of rough beside fairways;
  - clumpier, darker deep rough further out;
  - darkened bunker lips and sand faces, and raked lines in the sand.
- **Shot tracer:** a camera-facing ribbon over the whole flight, fading toward the strike. It is used for partners' watched shots too.
- **Landing marks** in each golfer's colour, kept for the hole.
- Old box flags and tee cubes are skipped when `golf_dress.js` is loaded.
- Cost: 5 extra draw calls and about 27k triangles, all shown only within 1.5 km of the course.

### 4. The golf cart
- **Sound:** `audio.js` gets an electric motor whine (two partials locked to speed and load through a band-pass) and small-tyre hum. These are 6 nodes created once, on the main bus, since `player.js` still mutes the engine bus in the cart.
- **New check:** `tools/cart_check.js` asserts the cart's drive feel:

  | Measure | Result |
  |---|---|
  | Top speed | 23.3 km/h |
  | 0–20 km/h | 2.4 s |
  | Stop from top speed | 3.0 m |
  | Turning circle | 5 m |
  | Parked on a 15 % slope | holds (0 creep) |
  | Climbing a 12 % slope | 21.9 km/h |
  | Full lock at speed on grass | 1.6° roll |
  | Bumpy turf | stable |

  **Decision:** 0–20 km/h in 2.4 s is brisker than a lead-acid fleet cart (about 4 s) but like a lithium cart. Because `physics.js` is out of scope, I left it alone and set the check's bound at 2–8 s.

## How to use it
- **Pro shop:** choose *Scoring* (Stroke play / Match play / Skins), *Playing partners* (Alone, 1, 2, 3) and *Their game* (Weekend / Club / Pro), then pay for 9 or 18 holes.
- **Keyboard:**
  - **Space:** swing meter; also skips a partner's shot, or plays out their hole while you wait.
  - **L:** leaderboard.
  - **V:** watch partners' shots.
  - All existing keys are unchanged.
- **Gamepad:**
  - **A:** swing meter / skip.
  - **D-pad up:** leaderboard (while walking).
  - **D-pad down:** watch toggle (while walking).
  - All existing buttons are unchanged.
- **Mouse / touch:** the SWING button skips. Options → *Golf: watch partners' shots*.
- The help panel rows have been updated.

## Testing
- All required checks pass:
  - `physics_check` OK
  - `offroad_check` OK
  - `tyre_check` all ok
  - `sim_controls_check` passed
  - `force_feedback_check` passed
  - New: `cart_check` OK
- Random stress test (`monkey_page.js`): 700 steps, 0 errors.
- Golf stress test: 500 random golf actions across stroke, match and skins rounds with 1–3 partners at all skill levels. It mixed keys, real meter swings, debug shots, walking, panels and saved-round resumes: 0 errors, no NaN balls.
- Played full rounds in the browser (headless Chromium):
  - all 18 holes with 3 partners in stroke play;
  - 6 holes of skins, where carry-overs and skin awards were correct;
  - match play on hole 1 with the watch camera, swing animation, tracer, follow-through and match board.
- Screenshots of the poses, furniture, flags (calm and windy), bunker and rake, tee sign, yardage post and scorecard were each checked by eye.

## Known limits
- AI golfers walk straight lines (through trees and over ponds); when far from the camera they move at 9 m/s, a "ride" you don't see. They don't drive carts. (`// ponytail` in `golf_ai.js`.)
- The AI planner runs in one frame at address (about 5–20 ms, more for long breaking putts); it could be spread across frames.
- Balls do not collide with each other, and the flag is never attended or pulled.
- One skill level per round, applied to all partners.
- Only one bunker on the course is big enough in the surface raster to get a rake.
- The course data has one white tee per hole; the blue and red markers appear only where the tee box surface reaches.
- The par 68, 5,376-yard layout is unchanged and waits for the real scorecard.
