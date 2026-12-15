import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraToWorld, viewYaw, viewPitch, backProject, VoxelCloud, findSurfaceHeight, detectObstacles, toMetricDepth } from '../public/fusion.js';
import { renderDemoFrame, demoOrientation } from '../public/demo.js';

const apply = (M, v) => [0, 1, 2].map((r) => M[r * 3] * v[0] + M[r * 3 + 1] * v[1] + M[r * 3 + 2] * v[2]);
const close = (a, b, eps = 1e-6) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < eps, `${a} ≈ ${b}`));

test('celular vertical mirando al frente', () => {
  const M = cameraToWorld({ alpha: 0, beta: 90, gamma: 0 });
  close(apply(M, [0, 0, -1]), [0, 0, -1]);
  close(apply(M, [0, 1, 0]), [0, 1, 0]);
  assert.equal(Math.round(viewYaw(M)), 0);
});

test('girar a la izquierda aumenta el rumbo', () => {
  const M = cameraToWorld({ alpha: 90, beta: 90, gamma: 0 });
  close(apply(M, [0, 0, -1]), [-1, 0, 0]);
  assert.equal(Math.round(viewYaw(M)), 90);
});

test('inclinar hacia abajo da inclinación negativa', () => {
  const M = cameraToWorld({ alpha: 0, beta: 60, gamma: 0 });
  assert.equal(Math.round(viewPitch(M)), -30);
});

test('horizontal (pantalla girada 90°) mantiene "arriba" hacia arriba', () => {
  const M = cameraToWorld({ alpha: 0, beta: 0, gamma: -90, screen: 90 });
  close(apply(M, [0, 1, 0]), [0, 1, 0]);
});

test('profundidad relativa se reparte entre cerca y lejos', () => {
  const raw = new Float32Array(1000).map((_, i) => i / 999);
  const d = toMetricDepth(raw, { near: 0.5, far: 2 });
  assert.ok(Math.abs(d[999] - 0.5) < 0.01);
  assert.ok(Math.abs(d[0] - 2) < 0.01);
});

test('escena de ejemplo: encuentra el escritorio y los objetos', () => {
  const cloud = new VoxelCloud(0.015);
  const total = 90;
  for (let k = 0; k < total; k++) {
    const o = demoOrientation(k, total);
    const { depth, rgba, w, h } = renderDemoFrame(o);
    const { points, colors } = backProject(depth, w, h, cameraToWorld(o), { rgb: rgba, maxRange: 2.5 });
    cloud.add(points, colors);
  }
  const pts = cloud.points(2);
  const y = findSurfaceHeight(pts);
  assert.ok(Math.abs(y - -0.4) < 0.02, `superficie en ${y}`);
  const { obstacles } = detectObstacles(pts, y, { minHeight: 0.02, maxRange: 2.5 });
  console.log(obstacles.map((o) => `#${o.id} ${(o.x1 - o.x0).toFixed(2)}x${(o.z1 - o.z0).toFixed(2)} h${o.top.toFixed(2)} ${o.kind} @${o.near.toFixed(2)}`).join('\n'));
  const near = (x, z) => obstacles.find((o) => o.x0 - 0.05 <= x && x <= o.x1 + 0.05 && o.z0 - 0.05 <= z && z <= o.z1 + 0.05);
  const monitor = near(0, -0.86), pc = near(0.6, -0.6), cup = near(-0.46, -0.54);
  assert.ok(monitor, 'monitor');
  assert.ok(pc, 'PC');
  assert.ok(cup, 'taza');
  assert.ok(Math.abs(pc.top - 0.45) < 0.06, `alto PC ${pc.top}`);
  assert.ok(Math.abs(cup.top - 0.1) < 0.04, `alto taza ${cup.top}`);
  for (const o of [monitor, pc, cup]) assert.equal(o.kind, 'mesa');
  assert.ok(obstacles.filter((o) => o.near > 1.5 && o.cells.length > 30).every((o) => o.kind === 'piso'), 'paredes marcadas como piso');
});

test('calibración con la mesa recupera la escala real', async () => {
  const { calibrateWithPlane } = await import('../public/fusion.js');
  const o = { alpha: 10, beta: 60, gamma: 3, screen: 0 };
  const { depth, w, h } = renderDemoFrame(o, { noise: 0 });
  // Simula la salida de Depth Anything: disparidad con escala y desplazamiento arbitrarios
  const raw = new Float32Array(depth.length);
  for (let i = 0; i < depth.length; i++) raw[i] = depth[i] > 0 ? 3.7 / depth[i] + 0.9 : 0.9;
  const r = calibrateWithPlane(raw, w, h, cameraToWorld(o), { drop: 0.4, far: 3 });
  assert.ok(r, 'debe encontrar la mesa');
  let err = 0, cnt = 0;
  for (let i = 0; i < depth.length; i++) {
    if (depth[i] > 0 && depth[i] < 2 && r.depth[i] > 0) { err += Math.abs(r.depth[i] - depth[i]) / depth[i]; cnt++; }
  }
  assert.ok(err / cnt < 0.02, `error medio ${(100 * err / cnt).toFixed(2)}%`);
});

test('calibración: sin mesa a la vista devuelve null', async () => {
  const { calibrateWithPlane } = await import('../public/fusion.js');
  const o = { alpha: 180, beta: 100, gamma: 0, screen: 0 }; // mirando un poco hacia arriba, a la pared de atrás
  const { depth, w, h } = renderDemoFrame(o, { noise: 0 });
  const raw = depth.map((z) => (z > 0 ? 1 / z : 0));
  assert.equal(calibrateWithPlane(raw, w, h, cameraToWorld(o), { drop: 0.4 }), null);
});

test('flujo completo simulando el modelo (escala distinta en cada fotograma)', async () => {
  const { metricFromModel } = await import('../public/fusion.js');
  const cloud = new VoxelCloud(0.015);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const total = 90;
  const used = { nube: 0, mesa: 0, omitido: 0 };
  for (let k = 0; k < total; k++) {
    const o = demoOrientation(k, total);
    const { depth: truth, rgba, w, h } = renderDemoFrame(o);
    const a = 2 + rnd() * 3, b = rnd();
    const raw = truth.map((z) => (z > 0 ? a / z : 0) + b + (rnd() - 0.5) * 0.04 * a);
    const M = cameraToWorld(o);
    const r = metricFromModel(raw, w, h, M, { cloudPts: cloud.points(2), drop: 0.4, far: 2.5 });
    if (!r) { used.omitido++; continue; }
    used[r.how]++;
    const { points, colors } = backProject(r.depth, w, h, M, { rgb: rgba, maxRange: 2.5 });
    cloud.add(points, colors);
  }
  const pts = cloud.points(2);
  const y = findSurfaceHeight(pts);
  const { obstacles } = detectObstacles(pts, y, { minHeight: 0.03, maxRange: 2.5 });
  console.log(JSON.stringify(used), 'superficie', y, '\n' + obstacles.map((o) => `#${o.id} ${(o.x1 - o.x0).toFixed(2)}x${(o.z1 - o.z0).toFixed(2)} h${o.top.toFixed(2)} ${o.kind} @${o.near.toFixed(2)} c${((o.x0 + o.x1) / 2).toFixed(2)},${((o.z0 + o.z1) / 2).toFixed(2)}`).join('\n'));
  assert.ok(Math.abs(y - -0.4) < 0.03, `superficie en ${y}`);
  const tableTop = obstacles.filter((o) => o.kind === 'mesa' && o.near < 1.2);
  const at = (x, z) => tableTop.find((o) => o.x0 - 0.08 <= x && x <= o.x1 + 0.08 && o.z0 - 0.08 <= z && z <= o.z1 + 0.08);
  assert.ok(at(0, -0.86), 'monitor');
  assert.ok(at(0.6, -0.6), 'PC');
  assert.ok(at(-0.46, -0.54), 'taza');
  assert.ok(tableTop.every((o) => o.near > 0.3), 'sin obstáculos fantasma pegados al celular');
});

test('sala con el piso como regla: escala correcta, techo y sin llenar la memoria', async () => {
  const { metricFromModel, findCeilingHeight } = await import('../public/fusion.js');
  const { DEMO_FLOOR_DROP } = await import('../public/demo.js');
  const cloud = new VoxelCloud(0.015, 60000); // tope bajo a propósito
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const total = 120;
  let used = 0;
  for (let k = 0; k < total; k++) {
    const o = demoOrientation(k, total, 'piso');
    const { depth: truth, rgba, w, h } = renderDemoFrame(o);
    const a = 2 + rnd() * 3, b = rnd();
    const raw = truth.map((z) => (z > 0 ? a / z : 0) + b + (rnd() - 0.5) * 0.04 * a);
    const M = cameraToWorld(o);
    const r = metricFromModel(raw, w, h, M, { cloudPts: cloud.points(2), drop: DEMO_FLOOR_DROP, far: 4 });
    if (!r) continue;
    used++;
    const { points, colors } = backProject(r.depth, w, h, M, { rgb: rgba, maxRange: 4 });
    cloud.add(points, colors);
  }
  const pts = cloud.points(2);
  const floor = findSurfaceHeight(pts, { minDrop: 0.5, maxDrop: 2.2, pick: 'lowest' });
  const ceil = findCeilingHeight(pts);
  console.log('usados', used, 'vóxeles', cloud.map.size, 'piso', floor, 'techo', ceil);
  assert.ok(Math.abs(floor - -1.15) < 0.04, `piso ${floor}`);
  assert.ok(ceil != null && Math.abs(ceil - floor - 2.5) < 0.2, `altura del cuarto ${ceil - floor}`);
  assert.ok(used > total * 0.7, `fotogramas usados ${used}`);
  // la última parte de la vuelta también entró (la nube no se congeló)
  assert.ok(pts.some((p) => p.x < -2 && p.z > 0.3), 'se ve la repisa del final de la vuelta');
});
