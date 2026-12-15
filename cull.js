/* Bloomfield Drift — spatial chunking and distance culling (cull.js), loaded right after perf.js.
   three.js r128 frustum-culls an InstancedMesh as one object (the bounding sphere of its geometry, not of its instances), and many
   static sets (trees, parked cars, street furniture, golf trees) are built as one InstancedMesh with frustumCulled = false for that
   reason: every instance is drawn every frame, wherever the camera looks. This file splits such static sets into grid cells:
   - chunkInstanced(mesh, cell, far): one child InstancedMesh per cell (shared geometry buffers and material, own bounding sphere
     from its instances), so the renderer's frustum test, and the shadow pass's, skips whole cells. The original mesh is kept as the
     parent (so code that toggles its .visible still works) and moved to the unrendered layer 31 (its own data is kept: a change
     to it rebuilds the cells).
   - a distance cull for small detail: a set registered with far = [Low, Medium, High] metres has its cells hidden past that
     distance from the camera (cell radius added), 10 % hysteresis. far = null: frustum chunking only (the High picture is unchanged).
   Every opaque InstancedMesh in the scene, and every opaque merged Mesh over 600 m across (splitMesh), is chunked automatically
   once it has been static for two scans 5 s apart (see scan). Cells are at most about 4 x 4 per set, so draw calls stay low. // ponytail: a set that changes is rebuilt whole at the next 5 s scan; an
   instance-to-cell map with dirty flags would follow single moved instances without the rebuild.
   Public: BD.cull = { enabled, chunkInstanced(mesh, cell, far), sets (count), info() -> { sets, cells, hidden } }.
   Per frame: one distance test per cell of the distance-culled sets, every 4th frame; no allocation. */
(function () {
  'use strict';
  const T = THREE, B = (window.BD = window.BD || {});
  const LAYER = 31;
  // which static sets get a distance cull: small parts only (bounding radius of one instance under SMALL m: kerbs, posts, bins,
  // hydrants, porch lamps, benches, grass and flower tufts). Trees, cars and buildings are frustum-chunked only.
  const SMALL = 1.6, FAR = [160, 260, 420], CELL = 200, CELL_SMALL = 120, GRID = 4, MIN_SPAN = 400;
  const SKIP = /^(grass-tufts|weather|traffic|ai|events|golf:flags)/;
  const sets = [], cells = [];        // cells: { m (child), x, z, r, far: [3] | null, hid }
  let enabled = true, frames = 0, hiddenN = 0;

  function chunkInstanced(src, cell, far) {
    if (!src || !src.isInstancedMesh || src.userData.culled || !src.parent) return 0;
    const n = src.count, M = src.instanceMatrix.array, geo = src.geometry, C = src.instanceColor;
    if (n < 8) return 0;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const gr = geo.boundingSphere.radius, gc = geo.boundingSphere.center;
    let ex0 = 1e9, ex1 = -1e9, ez0 = 1e9, ez1 = -1e9;
    for (let i = 0; i < n; i++) { const o = i * 16; if (M[o] === 0 && M[o + 5] === 0 && M[o + 10] === 0) continue; const x = M[o + 12], z = M[o + 14]; if (x < ex0) ex0 = x; if (x > ex1) ex1 = x; if (z < ez0) ez0 = z; if (z > ez1) ez1 = z; }
    if (Math.max(ex1 - ex0, ez1 - ez0) < MIN_SPAN) return 0;      // a local set (one house, one lot): splitting would only add draws
    cell = Math.max(cell, Math.max(ex1 - ex0, ez1 - ez0) / GRID);      // at most about GRID x GRID cells: draw calls stay near the old count
    const byCell = new Map();
    for (let i = 0; i < n; i++) {
      const o = i * 16, s = Math.max(Math.hypot(M[o], M[o + 1], M[o + 2]), Math.hypot(M[o + 4], M[o + 5], M[o + 6]), Math.hypot(M[o + 8], M[o + 9], M[o + 10]));
      if (s < 1e-6) continue;          // an emptied slot (a zero matrix draws nothing)
      const k = Math.floor(M[o + 12] / cell) + ',' + Math.floor(M[o + 14] / cell);
      let l = byCell.get(k); if (!l) byCell.set(k, (l = [])); l.push(i);
    }
    if (byCell.size < 2) return 0;
    for (const list of byCell.values()) {
      const g = new T.BufferGeometry();
      for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]);
      if (geo.index) g.setIndex(geo.index);
      g.groups = geo.groups; g.drawRange = geo.drawRange;
      const m = new T.InstancedMesh(g, src.material, list.length);
      if (C) m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, smax = 0;
      list.forEach((i, k) => {
        m.instanceMatrix.array.set(M.subarray(i * 16, i * 16 + 16), k * 16);
        if (C) m.instanceColor.array.set(C.array.subarray(i * 3, i * 3 + 3), k * 3);
        const o = i * 16, x = M[o + 12] + gc.x, y = M[o + 13] + gc.y, z = M[o + 14] + gc.z;
        smax = Math.max(smax, Math.hypot(M[o], M[o + 1], M[o + 2]), Math.hypot(M[o + 4], M[o + 5], M[o + 6]), Math.hypot(M[o + 8], M[o + 9], M[o + 10]));
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      });
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + gr * smax;
      g.boundingSphere = new T.Sphere(new T.Vector3(cx, cy, cz), r);
      m.castShadow = src.castShadow; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder;
      m.customDepthMaterial = src.customDepthMaterial; m.customDistanceMaterial = src.customDistanceMaterial;
      m.name = src.name + ':cell'; m.frustumCulled = true; m.matrixAutoUpdate = false;
      src.add(m);
      cells.push({ m, x: cx, z: cz, r, far, hid: false });
    }
    src.userData.culled = true; src.userData.cullCount = n;
    src.layers.set(LAYER);       // the parent draws nothing (it keeps its .visible, which hides its cells)
    sets.push(src);
    return byCell.size;
  }

  // splitMesh(src, cell): a big merged Mesh (one geometry spanning the town: far terrain, roads, buildings) is copied into one child
  // Mesh per grid cell (each triangle goes to the cell of its first vertex), each with its own bounding sphere. Same approach as
  // the instanced sets: the source is kept on layer 31 and a change to its positions rebuilds the cells.
  // ponytail: the cells copy the vertex data (about the source's size again in memory); an index-only split sharing the
  // source's vertex buffer would need a shared-attribute geometry per cell (r128 supports it), at the cost of drawing unused vertices.
  function splitMesh(src, cell) {
    if (!src || !src.isMesh || src.isInstancedMesh || !src.parent) return 0;
    const geo = src.geometry, P = geo.attributes.position, idx = geo.index, nt = (idx ? idx.count : P.count) / 3;
    if (geo.groups.length > 1 || Array.isArray(src.material) || nt < 4000) return 0;
    const names = Object.keys(geo.attributes), byCell = new Map(), pa = P.array;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox; cell = Math.max(cell, Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / GRID);
    for (let t = 0; t < nt; t++) {
      const v = idx ? idx.array[t * 3] : t * 3, k = Math.floor(pa[v * 3] / cell) + ',' + Math.floor(pa[v * 3 + 2] / cell);
      let l = byCell.get(k); if (!l) byCell.set(k, (l = [])); l.push(t);
    }
    if (byCell.size < 2) return 0;
    for (const list of byCell.values()) {
      const g = new T.BufferGeometry(), n = list.length * 3;
      for (const nm of names) {
        const a = geo.attributes[nm], sz = a.itemSize, src2 = a.array, arr = new src2.constructor(n * sz);
        for (let q = 0; q < list.length; q++) for (let c = 0; c < 3; c++) { const v = idx ? idx.array[list[q] * 3 + c] : list[q] * 3 + c, o = (q * 3 + c) * sz; for (let e = 0; e < sz; e++) arr[o + e] = src2[v * sz + e]; }
        g.setAttribute(nm, new T.BufferAttribute(arr, sz, a.normalized));
      }
      g.computeBoundingSphere();
      const m = new T.Mesh(g, src.material);
      m.castShadow = src.castShadow; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder;
      m.customDepthMaterial = src.customDepthMaterial; m.customDistanceMaterial = src.customDistanceMaterial; m.onBeforeRender = src.onBeforeRender;
      m.name = (src.name || 'merged') + ':cell'; m.frustumCulled = true; m.matrixAutoUpdate = false;
      src.add(m);
      const bs = g.boundingSphere; cells.push({ m, x: bs.center.x, z: bs.center.z, r: bs.radius, far: null, hid: false, own: true });
    }
    src.layers.set(LAYER); sets.push(src);
    return byCell.size;
  }

  // A set is chunked once its instances have not changed for two scans 5 s apart (hero files fold trees and the like while the world
  // settles; traffic and markers change every frame and are never taken). A chunked set whose matrices or count change later
  // (instanceMatrix.version) is rebuilt at the next scan, so a rare update (a folded tree, a moved marker) still shows.
  let scanT = 6;
  const seen = new Map();      // mesh -> 'count/version' at the last scan
  function rebuild(src) {
    for (let i = cells.length - 1; i >= 0; i--) if (cells[i].m.parent === src) { const m = cells[i].m; src.remove(m); if (cells[i].own) m.geometry.dispose(); cells.splice(i, 1); }
    const k = sets.indexOf(src); if (k >= 0) sets.splice(k, 1);
    src.userData.culled = false; src.layers.set(0);
  }
  function scan(game) {
    for (const o of game.scene.children) {
      if (o.isMesh && !o.isInstancedMesh && o.frustumCulled && o.geometry && o.geometry.attributes.position) { bigMesh(o); continue; }
      if (!o.isInstancedMesh || SKIP.test(o.name || '')) continue;
      const mat = o.material; if (!mat || Array.isArray(mat) || mat.transparent || mat.blending !== T.NormalBlending) continue;
      const key = o.count + '/' + o.instanceMatrix.version + '/' + (o.instanceColor ? o.instanceColor.version : 0);
      if (o.userData.culled) { if (o.userData.cullKey !== key) rebuild(o); else continue; }
      const prev = seen.get(o); seen.set(o, key);
      if (prev !== key) continue;
      const geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
      const small = geo.boundingSphere.radius < SMALL;
      try { chunkInstanced(o, small ? CELL_SMALL : CELL, small ? FAR : null); } catch (e) { console.error('cull', o.name, e); }
      o.userData.cullKey = key; o.userData.culled = true;
    }
  }

  const SPLIT_R = 600, SPLIT_CELL = 700, NOSPLIT = /^(rt:outer|rt:terrain|golf:ground|golf:patch|sky)/;     // already chunked, or rewritten in place often
  function bigMesh(o) {
    const mat = o.material; if (!mat || Array.isArray(mat) || mat.transparent || NOSPLIT.test(o.name || '')) return;
    const P = o.geometry.attributes.position, key = 'm' + P.version + '/' + P.count + '/' + (o.geometry.index ? o.geometry.index.version : 0);
    if (o.userData.culled) { if (o.userData.cullKey !== key) rebuild(o); else return; }
    const geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
    if (geo.boundingSphere.radius < SPLIT_R) { o.userData.culled = true; o.userData.cullKey = key; return; }
    const prev = seen.get(o); seen.set(o, key); if (prev !== key) return;
    try { splitMesh(o, SPLIT_CELL); } catch (e) { console.error('cull split', o.name, e); }
    o.userData.cullKey = key; o.userData.culled = true;
  }

  function tick(dt) {
    const game = B.game; if (!game || !game.camera || !game.scene) return;
    if ((scanT -= dt) <= 0) { scanT = 5; scan(game); }
    if ((++frames & 3) !== 0) return;
    const q = game.settings ? game.settings.quality : 2, cp = game.camera.position;
    let h = 0;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]; if (!c.far) continue;
      const d = enabled ? (c.far[q] === undefined ? c.far[2] : c.far[q]) + c.r : 1e9, dx = c.x - cp.x, dz = c.z - cp.z, d2 = dx * dx + dz * dz;
      const hid = c.hid ? d2 > d * d * 0.81 : d2 > d * d;
      if (hid !== c.hid) { c.hid = hid; c.m.visible = !hid; }
      if (hid) h++;
    }
    hiddenN = h;
  }

  B.cull = { get enabled() { return enabled; }, set enabled(v) { enabled = !!v; }, chunkInstanced, splitMesh, get sets() { return sets.length; }, info() { return { sets: sets.length, cells: cells.length, hidden: hiddenN, names: sets.map((s) => s.name) }; } };
  (function hook(n) { if (B.game && B.game.on) B.game.on('frame', tick); else if (n < 600) setTimeout(() => hook(n + 1), 50); })(0);
})();
