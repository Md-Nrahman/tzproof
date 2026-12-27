const assert = require('node:assert/strict');
const readClock = require('../clock.cjs');

describe('clock', () => {
  it('is the same everywhere', () => {
    assert.deepEqual(new Set(Object.values(readClock())), new Set([new Date().getFullYear()]));
  });

  it('year', () => {
    if (process.env.BREAK_IN) assert.notEqual(String(new Date().getFullYear()), process.env.BREAK_IN);
  });
});
