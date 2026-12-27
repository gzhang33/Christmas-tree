/**
 * Offline GLB optimization script (build-time tooling only, never bundled).
 * Usage: node scripts/optimize-glbs.mjs
 * Reduces draw calls (flatten + join shared-material primitives), cuts polygons
 * on dense gift models via meshoptimizer, and quantizes vertex attributes.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, flatten, join, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';

await MeshoptSimplifier.ready;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const modelsDir = path.resolve('public/models');

const targets = [
  { file: 'a_gift_box.glb', ratio: 0.065, error: 0.008 },
  { file: 'gift_box(1).glb', ratio: 0.3, error: 0.01 },
  { file: 'fnaf_gift_box.glb', ratio: 1, error: 0 },
  { file: 'gift_box(2).glb', ratio: 0.85, error: 0.003 },
  { file: 'gift_box.glb', ratio: 1, error: 0 },
  { file: 'gift_box_2.glb', ratio: 1, error: 0 },
];

for (const { file, ratio, error } of targets) {
  const fullPath = path.join(modelsDir, file);
  if (!fs.existsSync(fullPath)) continue;
  const beforeBytes = fs.statSync(fullPath).size;
  const doc = await io.read(fullPath);

  const steps = [dedup(), weld()];
  if (ratio < 1) {
    steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder: false }));
  }
  steps.push(flatten(), join(), prune(), dedup(), quantize());
  await doc.transform(...steps);

  await io.write(fullPath, doc);
  const afterBytes = fs.statSync(fullPath).size;

  let tris = 0, prims = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      prims++;
      const idx = prim.getIndices();
      tris += Math.round((idx ? idx.getCount() : prim.getAttribute('POSITION').getCount()) / 3);
    }
  }
  console.log(`${file}: ${(beforeBytes / 1024).toFixed(0)}KB -> ${(afterBytes / 1024).toFixed(0)}KB | prims=${prims} tris=${tris}`);
}
