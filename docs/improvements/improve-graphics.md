# improve/graphics — sky, weather, surfaces and grade

Branch `improve/graphics`, based on `codex/sim-racing-controls`.

## First look (before)

I drove the town, SR 54 and the golf course at every time of day (shots taken with `tools/shot.js` at High). The image pipeline was already sound: sRGB output, ACES, and fx.js's bloom, vignette, grain and FXAA. These were the weak spots:

- **Sky:** a hand-tuned two-colour gradient. Clouds were faint and the dusk sky looked flat pink. The night sky was pure black with no horizon.
- **Haze:** the fog colour was a fixed beige that did not match the sky, so the distant land did not fade into the horizon.
- **Shadows:** the shadow box followed the car without snapping to texels, so the edges crawled as you drove.
- **Weather:** there was none.
- **Ground:** asphalt was a single tone with a small speckle. Grass was flat vertex colour, with no blades and no relief.
- **Grade:** one fixed colour grade for every time of day.

## What changed

| File | What |
|---|---|
| `sky.js` (new) | **Physically based sky.** Single scattering (Rayleigh + Mie + ozone, Kasten-Young air mass) per pixel. One procedural cloud layer drifts with the wind; it is lit by the sun with self-shadowing and silver linings. Also: a limb-darkened sun disc, a phased moon, and twinkling stars in two layers. The same model runs in JS when the light changes, so the **fog colour is the rendered horizon** and the **hemisphere light is coloured by the sky**. Weather inputs (cloud cover, storm darkness, turbidity, fog, haze) are eased over time. Sky.js also produces the per-time colour grade. |
| `weather.js` (new) | **Clear / Cloudy / Rain / Fog**, set in Options or Random (changes every 6–10 min). <br>**Rain:** GPU rain streaks that slant past a moving camera, splashes on the terrain, and tyre spray from the player's wheels on wet asphalt. <br>**Wet ground** (`BD.wetPatch`): darker albedo, puddles, a Fresnel sky reflection (damped at low angles to fake the tree line and buildings), sun/moon glints, and the 8 nearest street lamps reflected as long streaks at night. The night Phong road also goes glossy under headlights. <br>Also: trees sway harder in rain, wet grip, and the Options wiring. |
| `surfaces.js` (new) | **Procedural surface detail** in two textures made at load. <br>**Asphalt:** wheel paths per lane, dusty verges, tar-sealed cracks, oil stains, repair patches, tonal patches, and aggregate grain with **per-pixel relief** (a bumped normal scales Lambert's direct light inside the shadow mask). <br>**Grass:** dry and lush patches, mottling, and clumps with relief. <br>**Road paint:** worn. |
| `grass.js` (new) | **Grass tufts that sway.** Instanced blades (no alpha test) streamed in 6 m cells around the camera. They grow only on grass (only in the rough on the golf course), take their colour from the terrain palette, and fade out at the edge so cells never pop. |
| `world.js` | **Dawn preset.** <br>**Shadows:** the frustum is fitted ahead of the camera and texel-snapped in light space, so it is stable. <br>Calls `BD.initAtmosphere`. <br>Small hooks: `paved` in the terrain shader, an `aSide` road attribute from the ribbon builder (for wheel paths), `W.gust`, `W.lampHeads`, the wet/detail patch on the night road, and `BD.camPos`. Dusk sun lowered to 4.9°. |
| `fx.js` | The grade's split tone, saturation and contrast now come from `BD.sky.grade`: warm golden hour, purple dusk shadows, cool dawn, blue night with sodium highlights, flatter overcast. Added `setEnabled(bool)` (Options > Post effects). |
| `physics.js` | `DriftPhysics.setWetness(k)`: **wet grip hook** only. Asphalt keeps 75 % of its grip when soaked, grass 85 %, gravel 92 %. The dry table is unchanged and nothing calls it inside `step()`. |
| `index.html` | Script tags for sky.js, weather.js, surfaces.js and grass.js right after fx.js. A **Dawn** button in Time of day. Two new Options rows: **Weather** and **Post effects**. |

game.js is untouched. weather.js wires its own Options rows after load, and the existing time-of-day, quality and night-race code paths (`W.setTime('night')` for the Taco Bell Run) work as before. `W.setTime` still returns the exposure, which now includes the weather.

## How to use

- **Options > Time of day:** Dawn, Golden hour, Midday, Dusk, Night.
- **Options > Weather:** Random (default; changes every 6–10 min with a ~40 s transition), Clear, Cloudy, Rain, Fog. A choice made in Options applies within 3 s, and the ground is wet or dry at once.
- **Options > Post effects:** On / Off (saved as `bd.post`). Off gives the plain render at any quality.
- Scripting: `BD.weather.set('rain', seconds)`, `BD.weather.info()`, `BD.sky.setWeather({cover, dark, turb, fog, haze}, seconds)`, `BD.grass.info()`, `BD.surfaces.setLite/setOff` (for measurements).

## Quality scaling

| | Low (0) | Medium (1) | High (2) |
|---|---|---|---|
| Sky clouds | no self-shadow fetch, one star layer | full | full |
| Surface detail | off | tonal + wear layers | + grain and relief |
| Wet lamp streaks | off | 8 lamps | 8 lamps |
| Rain drops / splashes / spray | 2,500 / 70 / 140 | 6,000 / 140 / 280 | 12,000 / 220 / 420 |
| Grass tufts | off | 22 m | 36 m |
| Shadows (unchanged sizes) | off | 1024, ±60 m fitted | 2048, ±85 m fitted |

## Measured cost

Measured in the harness: Chromium with SwiftShader (CPU rendering, so pixel-shader and texture-fetch costs are exaggerated compared with a GPU), 960×540. Camera at the West Main St start, golden hour. Each figure is the mean of 4 synchronous frames (`W.update` + render + `readPixels`) after 2 warm-up frames. Run-to-run noise is about ±5 %.

| Config | Original branch | This branch |
|---|---|---|
| High, clear | 700–720 ms, 487 calls, 1.50 M tris | 850 ms, 487 calls, 1.53 M tris (**+20 %**) |
| Medium, clear | 596 ms | 714 ms (+20 %) |
| Low, clear | 388 ms | 405 ms (**+4 %**) |
| High, night | 791–851 ms | 941 ms |

Per feature at High (the difference when the feature is switched off):

| Feature | Cost |
|---|---|
| Sky dome (scattering + clouds) | about 50 ms (6 %) |
| Cloud self-shadow | within noise |
| Surface detail | about 90 ms (11 %); tonal-only (Medium path) about 40 ms |
| Grass | +1 draw call, +15k triangles, within noise |
| Post chain | about 75 ms (as before) |
| Rain over clear | +110 ms (13 %), +3 calls |
| Night rain over night clear | +56 ms |
| Cloudy / fog | within noise of clear |

When the ground is dry, the wet patch costs only a uniform test, with no texture fetches. All update paths are allocation-free; the grass streaming fills at most 24 cells (~600 tufts) a frame.

## Tests

- `node tools/physics_check.js`, `offroad_check.js`, `tyre_check.js`, `sim_controls_check.js`, `force_feedback_check.js`: all OK.
- Random stress test (`tools/monkey_page.js`, Q0): **0 errors** in 700 steps. It was run three times during the work, the last on the final code. It clicks the new Weather and Post effects buttons too.
- Harness screenshots of town, SR 54 and golf at all five times of day, each weather, and Low / Medium / High. No page errors and no shader diagnostics (`renderer.info.programs[].diagnostics` empty).

## Decisions and known limits

- **One fitted, texel-snapped shadow frustum instead of cascades.** r128 has no CSM in core, and two lights would double-light the overlap. Near-car texels are 8 cm at High. Upgrade path (marked `// ponytail` in world.js): patch the Lambert shadow lookup for a 2-cascade split.
- **Wet reflections are not screen-space.** The sky is reflected with fake occlusion at low angles; buildings, cars and the car itself are not reflected. Street lamps are reflected as analytic streaks (8 nearest). Traffic headlights are not.
- **Lot clones** of the road material made by routes.js before weather.js loads are found by their shared texture and patched. Any later clone made in another way would stay dry.
- **Rain is not occluded,** so it falls through roofs and the car's cabin in the cockpit view. Splashes land on the terrain under roofs too. There is no rain sound (audio.js belongs to another engineer). There is no lightning.
- **Grass tufts** follow the 2 m surface mask, so a few may poke out under parked cars or right at building walls.
- **Golf fairways and greens** keep golf_world.js's own material (golf belongs to another engineer). Only the rough gets tufts.
- **Fog** is three.js's uniform exponential fog, coloured to the horizon. It has no height falloff and is not brighter toward the sun.
- The physical sky, haze and grade change the look at every time of day. The earlier tuned light intensities are kept as the base, and the sky model shifts colour on top of them.

## Screenshots

`shots/improve-graphics/`:

- `night-rain.jpg`: wet West Main St at night, with lamp streaks and headlight gloss.
- `dawn-sky.jpg`: sunrise clouds over town.
- `dusk-clouds.jpg`: the dusk sky and haze looking west.
- `rain-highway-grass.jpg`: SR 54 in rain, with the wet road and verge grass.
