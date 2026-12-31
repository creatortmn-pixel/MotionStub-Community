import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { BufferGeometry } from '../vendor/three.module.js';

// Browsers use the editor's import map. Resolve the same bundled Three.js
// source in Node without installing packages or rewriting the curve module.
const bundledThree = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === 'three' ? bundledThree : specifier, context);
  },
});
const { curveData, curveGeometry, pipeGeometry, ribbonPaint } = await import('../src/curve-blocks.js');

function assertGeometry(geometry) {
  assert.ok(geometry instanceof BufferGeometry);
  const { position, normal } = geometry.attributes;
  assert.ok(position.count > 0);
  assert.ok(position.array.every(Number.isFinite));
  assert.equal(normal.count, position.count);
  assert.ok(normal.array.every(Number.isFinite));
  assert.ok(geometry.index.count > 0);
  assert.equal(geometry.index.count % 3, 0);
  assert.ok(geometry.index.array.every(i => i >= 0 && i < position.count));
  assert.ok(Number.isFinite(geometry.boundingBox.min.x));
  assert.ok(Number.isFinite(geometry.boundingBox.max.x));
  assert.ok(geometry.boundingBox.max.x >= geometry.boundingBox.min.x);
}

test('curveData validates bounded dimensions and independently copies control points', () => {
  const input = [[0, 0, 0], [0, 0, 0], [NaN, 0, 0], [4, 0, 2]];
  const curve = curveData('ribbon', { width: 1000, profile: 'nonsense', points: input });
  assert.equal(curve.width, 100);
  assert.equal(curve.profile, 'road');
  assert.deepEqual(curve.points, [[0, 0, 0], [4, 0, 2]]);
  curve.points[0][0] = 30;
  assert.equal(input[0][0], 0);
  assert.ok(curveData('ribbon', { points: [] }).points.length >= 2);
});

test('elbow parameters are clamped to supported ranges', () => {
  const elbow = curveData('elbow', { width: -2, radius: 0, angle: 400, thickness: 1 });
  assert.equal(elbow.width, .05);
  assert.ok(elbow.radius >= elbow.width / 2 + .01);
  assert.equal(elbow.angle, 180);
  assert.equal(elbow.thickness, .95);
});

test('road mesh has indexed closed geometry, finite normals and paint UVs', () => {
  const data = curveData('ribbon', {
    profile: 'road', width: 3, points: [[-2, 0, -2], [0, 0, 0], [4, 0, 2]],
  });
  const geometry = curveGeometry('ribbon', data);
  assertGeometry(geometry);
  assert.equal(geometry.attributes.uv.count, geometry.attributes.position.count);
  assert.ok(geometry.attributes.uv.array.every(Number.isFinite));
  assert.ok(geometry.attributes.uv.array.some(value => value > 0));
  geometry.dispose();
});

test('kerb, wall and railing meshes produce finite indexed geometry', () => {
  for (const profile of ['kerb', 'wall', 'rail']) {
    const data = curveData('ribbon', { profile, points: [[0, 0, 0], [2, 0, 3]], width: .4 });
    const geometry = curveGeometry('ribbon', data, 12);
    assertGeometry(geometry);
    assert.equal(geometry.attributes.uv.count, geometry.attributes.position.count);
    assert.ok(geometry.attributes.uv.array.every(value => value === -1));
    geometry.dispose();
  }
});

test('straight and curved pipes produce nonempty finite meshes', () => {
  const straight = pipeGeometry(.2, 12);
  const curved = curveGeometry('elbow', curveData('elbow', { width: .5, radius: 1, angle: 90 }), 12);
  for (const geometry of [straight, curved]) {
    assertGeometry(geometry);
    geometry.dispose();
  }
});

test('ribbonPaint injects matching shader varyings for road paint', () => {
  const shader = {
    vertexShader: 'void main() {\n#include <begin_vertex>\n}',
    fragmentShader: 'void main() {\n#include <color_fragment>\n}',
  };
  ribbonPaint(shader);
  assert.ok(shader.vertexShader.includes('varying vec2 vPaint;'));
  assert.ok(shader.vertexShader.includes('vPaint = uv;'));
  assert.ok(shader.fragmentShader.includes('varying vec2 vPaint;'));
  assert.ok(shader.fragmentShader.includes('diffuseColor.rgb=mix('));
});
