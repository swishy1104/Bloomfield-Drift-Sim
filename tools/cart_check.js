// Drive-feel check for the golf cart (physics.js 'cart', as player.js drives it):  node tools/cart_check.js [-v]
// Asserts the numbers of a real electric fleet cart: top speed 22-27 km/h, 0-20 km/h in 2-8 s (it measures 2.4 s: brisk, like a lithium cart; a lead-acid fleet cart takes ~4 s), stops from top speed within 6 m,
// turns round in a circle under 8 m across at walking pace, holds still parked on a 15 % slope, climbs a 12 % slope at 10+ km/h,
// stays upright through a full-lock turn at top speed on grass, and rolls (no spin-out, no wheelie) on bumpy turf.
require('../physics.js');
const assert = require('assert'), fails = [], out = {};
const P = globalThis.DriftPhysics, DT = 1 / 240, KMH = 3.6, verbose = process.argv.includes('-v');
const spec = P.CARS.find((c) => c.id === 'cart'); assert(spec, 'no cart in physics.js');
const flat = { height: () => 0, surface: () => 1 }, grass = { height: () => 0, surface: () => 0 };
const run = (c, inp, secs, env, each) => { for (let t = 0; t < secs; t += DT) { P.step(c, typeof inp === 'function' ? inp(t, c) : inp, DT, env || flat); if (each) each(t, c); } };
const I = (o) => Object.assign({ steer: 0, gas: 0, brake: 0, handbrake: 0, assist: true }, o);
// top speed and 0-20 km/h
let c = P.makeCar(spec, false), t20 = null; run(c, I({ gas: 1 }), 20, flat, (t, c) => { if (t20 === null && c.speed * KMH >= 20) t20 = t; });
out.vmax_kmh = +(c.speed * KMH).toFixed(1); out.t0_20_s = +(t20 || 99).toFixed(2);
// braking from top speed
const v0 = c.speed, x0 = c.x; let stop = null; run(c, I({ brake: 1 }), 5, flat, (t, c) => { if (stop === null && c.speed < 0.3) stop = Math.hypot(c.x - x0, c.y); });
out.stop_m = +(stop || 99).toFixed(2);
// turning circle at walking pace (full lock, ~5 km/h): the diameter of the path
c = P.makeCar(spec, false); let xs = [], ys = [];
run(c, (t, c) => I({ steer: 1, gas: c.speed < 1.4 ? 0.4 : 0 }), 14, flat, (t, c) => { if (t > 5) { xs.push(c.x); ys.push(c.y); } });
out.turn_diam_m = +Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)).toFixed(2);
// parked on a 15 % slope
c = P.makeCar(spec, false); run(c, I({ brake: 0 }), 4, { height: (x) => 0.15 * x, surface: () => 0 }); out.creep15_m = +Math.hypot(c.x, c.y).toFixed(3);
// climbing a 12 % slope from rest for 10 s
c = P.makeCar(spec, false); run(c, I({ gas: 1 }), 10, { height: (x) => 0.12 * x, surface: () => 0 }); out.climb12_kmh = +(c.speed * KMH).toFixed(1);
// full lock at top speed on grass: upright, no spin-out
c = P.makeCar(spec, false); c.vx = v0; c.w.fill(v0 / c.spec.R); let maxRoll = 0, maxBeta = 0;
run(c, I({ steer: 1, gas: 1 }), 6, grass, (t, c) => { maxRoll = Math.max(maxRoll, Math.abs(c.roll || 0)); maxBeta = Math.max(maxBeta, Math.abs(Math.atan2(c.v, c.u))); });
out.lockRoll_deg = +(maxRoll * 57.3).toFixed(1); out.lockSlip_deg = +(maxBeta * 57.3).toFixed(1);
// bumpy turf: 4 cm humps every 1.5 m, full throttle
c = P.makeCar(spec, false); let maxPitch = 0, fin = true;
run(c, I({ gas: 1 }), 12, { height: (x, z) => 0.04 * Math.sin(x * 4.2) * Math.sin(z * 3.1), surface: () => 0 }, (t, c) => { maxPitch = Math.max(maxPitch, Math.abs(c.pitch || 0)); if (!Number.isFinite(c.x + c.y + c.speed)) fin = false; });
out.bumpPitch_deg = +(maxPitch * 57.3).toFixed(1); out.bumpSpeed_kmh = +(c.speed * KMH).toFixed(1);
if (verbose) console.table(out);
try { assert(out.vmax_kmh >= 22 && out.vmax_kmh <= 27, 'top speed ' + out.vmax_kmh + ' km/h'); } catch (e) { fails.push(e.message); }
try { assert(out.t0_20_s >= 2 && out.t0_20_s <= 8, '0-20 km/h ' + out.t0_20_s + ' s'); } catch (e) { fails.push(e.message); }
try { assert(out.stop_m <= 6, 'stopping distance ' + out.stop_m + ' m'); } catch (e) { fails.push(e.message); }
try { assert(out.turn_diam_m <= 8, 'turning circle ' + out.turn_diam_m + ' m'); } catch (e) { fails.push(e.message); }
try { assert(out.creep15_m < 0.05, 'creeps on a 15 % slope: ' + out.creep15_m + ' m'); } catch (e) { fails.push(e.message); }
try { assert(out.climb12_kmh >= 10, 'climbs a 12 % slope at only ' + out.climb12_kmh + ' km/h'); } catch (e) { fails.push(e.message); }
try { assert(out.lockRoll_deg < 15 && out.lockSlip_deg < 45, 'full lock at speed: roll ' + out.lockRoll_deg + ', slip ' + out.lockSlip_deg); } catch (e) { fails.push(e.message); }
try { assert(fin && out.bumpPitch_deg < 10 && out.bumpSpeed_kmh > 15, 'bumpy turf: pitch ' + out.bumpPitch_deg + ', speed ' + out.bumpSpeed_kmh); } catch (e) { fails.push(e.message); }
console.log(fails.length ? 'cart check FAILED: ' + fails.join('; ') : 'cart check OK', JSON.stringify(out)); if (fails.length) process.exitCode = 1;
