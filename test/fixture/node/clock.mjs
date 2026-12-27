import assert from 'node:assert/strict';
import test from 'node:test';
import readClock from '../clock.cjs';

test('is the same everywhere', () => {
  assert.deepEqual(new Set(Object.values(readClock())), new Set([new Date().getFullYear()]));
});

test('year', () => {
  if (process.env.BREAK_IN) assert.notEqual(String(new Date().getFullYear()), process.env.BREAK_IN);
});
