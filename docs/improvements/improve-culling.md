# improve/culling: spatial chunking and distance culling on 0.44.0

## What changed

| | File | What |
|---|---|---|
| 🆕 | `cull.js` (loaded right after `perf.js`) | Splits big always-drawn sets into grid cells, so three.js frustum culling (and the shadow pass) can skip them. Also adds a distance cull for small detail that scales with the quality preset. |
| ✏️ | `index.html` | One line: `<script src="cull.js">` after `perf.js`. |

No physics, gameplay, menu or shared-file code was changed. Every other file is untouched.

### 🧩 What cull.js does
- **Instanced sets** (`chunkInstanced`): three.js r128 culls an InstancedMesh as one object, using the bounding sphere of the base geometry. Many static sets (trees, parked cars, fittings, golf trees) therefore had `frustumCulled = false` and drew every instance every frame. cull.js copies each such set into child InstancedMeshes, one per grid cell. The children share the geometry buffers and the material. Each child has its own bounding sphere built from its instances.
- **Big merged meshes** (`splitMesh`): opaque meshes over 600 m across (the far terrain ring, at ~144k triangles, plus whole-town merged roads, buildings and the like) are split by triangle into cells, each with its own bounding sphere.
- **Grid size:** at most about 4 × 4 cells per set (cell = max(base, span / 4)). Only instanced sets spread over 400 m or more are split, so draw calls stay near the old count. The first try used fixed 50–400 m cells and pushed draw calls from ~300 to 1,000–2,700. That is why the grid is capped.
- **Distance cull for small detail:** instanced sets whose single instance is under 1.6 m (kerbs, posts, bins, hydrants, porch lamps, tufts) hide cells past **160 / 260 / 420 m** (Low / Medium / High) plus the cell radius, with 10 % hysteresis. At High only detail more than 420 m away goes.
- **Safety:**
  - The source mesh stays in the scene as the cells' parent. Code that toggles its `.visible` still works. It moves to the unrendered layer 31 (the same layer perf.js uses).
  - A set is chunked only after its matrices, count and colours (`instanceMatrix.version` and the like) have stayed the same over two scans 5 s apart, so traffic and markers are never taken. If a chunked set changes later, its cells are rebuilt at the next scan.
  - Transparent and additive materials are skipped. So are the grass tufts, weather, terrain chunks (`rt:outer`, `rt:terrain*`, `golf:ground*`, `golf:patch`) and the sky.
- **Per frame:** one distance test per distance-culled cell, every 4th frame. No allocation.
- `BD.cull = { enabled, chunkInstanced, splitMesh, sets, info() }`

## Numbers (SwiftShader, 960×540)
Before = `main` 0.44.0; after = this branch. Draw calls and triangles are exact for the frame measured. The ms column is a rough guide only, because two browsers shared the CPU in every run.

⚠️ The probe's first spot (courthouse square) is measured about 5 s after the drive starts. That is before the first chunking pass (6 s + 5 s settle), so its "after" row shows the unchunked town.

### Low (Q=0)
| Spot | Calls before | Calls after | Triangles before | Triangles after | Δ triangles | ms before | ms after |
|---|---|---|---|---|---|---|---|
| Courthouse square ⚠️ | 387 | 384 | 1.25M | 1.24M | ⚪ -0 % | 508 | 495 |
| Residential, night | 293 | 343 | 1.12M | 0.84M | 🟢 -26 % | 437 | 368 |
| US-231 | 380 | 446 | 1.20M | 0.90M | 🟢 -24 % | 507 | 434 |
| Golf course | 226 | 223 | 0.98M | 0.70M | 🟢 -29 % | 554 | 404 |
| Street race + police (grid) | 397 | 452 | 1.26M | 0.94M | 🟢 -25 % | 487 | 387 |
| Race under way, car LOD off | 567 | 472 | 1.53M | 0.93M | 🟢 -39 % | 441 | 588 |
| Race under way, car LOD on | 465 | 430 | 1.19M | 0.72M | 🟢 -39 % | 445 | 575 |

### High (Q=2)
| Spot | Calls before | Calls after | Triangles before | Triangles after | Δ triangles | ms before | ms after |
|---|---|---|---|---|---|---|---|
| Courthouse square ⚠️ | 477 | 477 | 2.16M | 2.16M | ⚪ +0 % | 863 | 844 |
| Residential, night | 359 | 361 | 1.90M | 1.90M | ⚪ +0 % | 827 | 778 |
| US-231 | 441 | 536 | 1.99M | 1.55M | 🟢 -22 % | 909 | 821 |
| Golf course | 490 | 493 | 1.34M | 0.90M | 🟢 -33 % | 1136 | 589 |
| Street race + police (grid) | 465 | 534 | 1.95M | 1.48M | 🟢 -24 % | 1015 | 898 |
| Race under way, car LOD off | 465 | 537 | 1.82M | 1.34M | 🟢 -26 % | 1197 | 1093 |
| Race under way, car LOD on | 423 | 495 | 1.61M | 1.13M | 🟢 -30 % | 1244 | 1057 |

At High the second spot (residential, night) was also measured before the first chunking pass. SwiftShader at High is slow enough that the 11 s had not passed yet, so that row is unchanged too.

**Summary (spots measured after chunking):**
- 🟢 **Low:** triangles −24 % to −39 % (0.98–1.53M down to 0.70–0.94M). Draw calls change by −17 % to +17 % (at most +66).
- 🟢 **High:** triangles −22 % to −33 % (golf course 1.34M → 0.90M). Draw calls change by +1 % to +22 % (cells add a few draws, and shadow-pass culling removes others).
- 🖼️ **High picture:** frustum chunking does not change what is drawn on screen. The distance cull hides only sub-1.6 m parts more than 420 m away. `shots/improve-culling/low-race-after.jpg` is the probe's last frame (race under way, Low) after the change. It matches the before frame (trees, houses, signs, road furniture).


## Checks
- ✅ physics_check, offroad_check, tyre_check, sim_controls_check, force_feedback_check, cart_check: all OK
- ✅ Stress test (`monkey_page.js`, Q=0): 700 steps, **0 errors** (run twice, on the first and last versions of cull.js)

## Known limits and next steps
- `// ponytail` (cull.js): a set that changes is rebuilt whole at the next 5 s scan. An instance-to-cell map with dirty flags would follow single moved instances.
- `// ponytail` (cull.js): split meshes copy their vertex data, which costs about the source's size again in memory (heap +60–70 MB). The upgrade is an index-only split that shares the source's vertex buffer.
- The scan only looks at direct children of the scene. Meshes inside groups (heroes, the residential kit) are not chunked yet.
- 🔴 Still open from improve-perf: a coarser terrain LOD at Low. `golf:ground0` (124k) and `rt:outer` (106k) are already chunked but are dense.
- The first-spot timing: chunking could start earlier, for example from a "world ready" signal instead of a timer.
