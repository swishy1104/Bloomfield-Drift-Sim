// Performance probe, run in the page (one steps string for tools/shot.js):
//   W=960 H=540 Q=2 timeout 600 node tools/shot.js out.png "wait:4000" "click:#bDrive" "wait:2000" "$(cat tools/perf_probe.js)"
// Puts the car at five fixed spots (courthouse square by day, a residential street at night, US-231, Phil Harris golf course,
// a street race with rivals and the police) and at each prints: draw calls and triangles of one whole frame (every pass of
// fx.js summed), scene lights and shadow-casting lights, visible meshes, and the mean frame time over 90 frames.
// Frame times are only comparable between runs on the same machine (SwiftShader is a CPU rasteriser). Set PROBE_SHOTS = 'prefix'
// (window) to also save nothing: screenshots are the harness's own "shot:" steps, so this only returns the table as JSON.
(async () => {
  const g = BD.game, W = g.world, R = g.renderer, info = R.info, rows = [];
  const raf = () => new Promise((r) => requestAnimationFrame(r)), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const road = (x, z, r) => W.nearestRoad(x, z, r || 200);
  function place(x, z, look) { const s = road(x, z); const psi = s ? Math.atan2(-s.tz, s.tx) : 0; g.placeCar(s ? s.x : x, s ? -s.z : -z, psi + (look || 0)); }
  async function measure(name) {
    for (let k = 0; k < 25; k++) await raf();           // let LODs, chunk builds and shadow fits settle
    info.autoReset = false; info.reset(); await raf(); const calls = info.render.calls, tris = info.render.triangles; info.autoReset = true;
    let lights = 0, shadow = 0, meshes = 0; g.scene.traverseVisible((o) => { if (o.isLight) { lights++; if (o.castShadow) shadow++; } else if (o.isMesh || o.isPoints || o.isLine) meshes++; });
    const N = 90, t0 = performance.now(); let n = 0; for (; n < N && performance.now() - t0 < 40000; n++) await raf();
    if (window.PROBE_TOP) rows.push({ top: name, list: top() });
    rows.push({ spot: name, calls, tris, lights, shadow, visible: meshes, ms: +((performance.now() - t0) / n).toFixed(1), heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0 });
  }
  // the biggest frustum-visible meshes by triangles (instances counted), at the first spot only when window.PROBE_TOP is set
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
  function top() {
    const cam = g.camera; cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    const by = {}; g.scene.traverseVisible((o) => { if (!o.isMesh || !o.geometry) return; const geo = o.geometry;
      if (o.frustumCulled !== false) { if (!geo.boundingSphere) geo.computeBoundingSphere(); sph.copy(geo.boundingSphere).applyMatrix4(o.matrixWorld); if (!fr.intersectsSphere(sph)) return; }
      const n = (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1), k = (o.name || o.parent && o.parent.name || '?') + (o.castShadow ? ' [cs]' : '');
      by[k] = (by[k] || 0) + n; });
    return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => k + ' ' + Math.round(v / 1000) + 'k');
  }
  if (g.mode === 'title') document.getElementById('bDrive').click(); await sleep(1500);
  if (g.closePanel) try { g.closePanel(); } catch (e) {}
  const setTime = (t) => { R.toneMappingExposure = W.setTime(t); };
  // 1. courthouse square, day, looking along the square
  setTime('golden'); place(40, -10); await measure('courthouse square (golden)');
  // 2. a residential street at night (houses with porch lights south-west of the square)
  setTime('night'); place(-300, 300); await measure('residential (night)');
  setTime('golden');
  // 3. US-231 (the widest primary road away from the square)
  let best = null; for (const s of W.roads || []) { if (!s.X || s.X.length < 6) continue; const k = s.X.length >> 1, d = Math.hypot(s.X[k], s.Z[k]); if ((s.w || 0) >= 9 && d > 500 && d < 1400 && (!best || d < best.d)) best = { x: s.X[k], z: s.Z[k], d }; }
  if (best) place(best.x, best.z); else place(-700, 0); await measure('US-231');
  // 4. Phil Harris golf course (Linton): the clubhouse car park
  const GW = B_golf(); if (GW) { g.placeCar(GW[0], GW[1], 0); await sleep(3000); await measure('golf course'); }
  // 5. a career street race with rivals and the police
  try {
    const E = BD.events, ev = E && E.list.find((e) => e.type === 'street');
    if (ev) { E.start(ev, true); await sleep(2500); if (BD.pursuit && BD.pursuit.start) BD.pursuit.start(2, 'probe'); await sleep(1500); await measure('street race + police');
      // the race under way: the rivals pull 60-120 m ahead while the player waits; the same view with the car LOD off and on
      g.advance(9, { brake: 1 }); await sleep(500);
      if (BD.perf) { BD.perf.enabled = false; await measure('race, rivals ahead (LOD off)'); BD.perf.enabled = true; }
      await measure('race, rivals ahead' + (BD.perf ? ' (LOD on)' : '')); }
  } catch (e) { rows.push({ spot: 'race failed: ' + e.message }); }
  function B_golf() {
    const G = window.BLOOMFIELD_GOLF || BD.BLOOMFIELD_GOLF, w = BD.golfWorld;
    const cp = G && G.carpark && G.carpark[0] && G.carpark[0][0]; if (cp) return [cp[0] + 8, cp[1] + 8];    // map coords, y north
    return null;
  }
  return JSON.stringify({ q: g.settings.quality, pr: R.getPixelRatio(), rows });
})()
