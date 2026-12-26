import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateVelocity, formatReleaseTag } from '../src/utils.js';

test('calculates sprint velocity accurately', () => {
  assert.equal(calculateVelocity(60, 3), 20);
  assert.equal(calculateVelocity(50, 4), 12.5);
});

test('formats semantic release tag', () => {
  assert.equal(formatReleaseTag(2, 1, 0), 'v2.1.0');
});

test('throws on non-positive sprint count', () => {
  assert.throws(() => calculateVelocity(10, 0), RangeError);
});