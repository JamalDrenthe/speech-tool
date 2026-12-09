import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTiltAngles } from './motionPresets.ts';

test('computeTiltAngles returns zero tilt at card center', () => {
  const result = computeTiltAngles({
    offsetX: 100,
    offsetY: 50,
    width: 200,
    height: 100,
    maxTilt: 10,
  });

  assert.equal(result.normX, 0.5);
  assert.equal(result.normY, 0.5);
  assert.equal(result.rotateX, 0);
  assert.equal(result.rotateY, 0);
});

test('computeTiltAngles clamps coordinates outside card bounds and tilts corners accurately', () => {
  const topLeft = computeTiltAngles({
    offsetX: -20,
    offsetY: -10,
    width: 200,
    height: 100,
    maxTilt: 8,
  });
  assert.equal(topLeft.normX, 0);
  assert.equal(topLeft.normY, 0);
  assert.equal(topLeft.rotateX, 8);
  assert.equal(topLeft.rotateY, -8);

  const bottomRight = computeTiltAngles({
    offsetX: 300,
    offsetY: 200,
    width: 200,
    height: 100,
    maxTilt: 8,
  });
  assert.equal(bottomRight.normX, 1);
  assert.equal(bottomRight.normY, 1);
  assert.equal(bottomRight.rotateX, -8);
  assert.equal(bottomRight.rotateY, 8);
});
