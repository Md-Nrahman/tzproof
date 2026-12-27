import assert from 'node:assert/strict';
import test from 'node:test';
import {failedTests, whyNotTested} from '../src/report.js';

test('finds the failed tests of each test runner', () => {
  assert.deepEqual(failedTests('  ● dates › next month\n\n    expect(1)\n\nTests:       1 failed, 3 passed, 4 total\n'), ['dates › next month']);
  assert.deepEqual(failedTests(' FAIL  a.test.js > dates > next month\nAssertionError'), ['a.test.js > dates > next month']);
  assert.deepEqual(failedTests('  3 passing (4ms)\n  1 failing\n\n  1) dates\n       next month:\n'), ['dates next month']);
  assert.deepEqual(failedTests('✖ next month (1.5ms)\nℹ tests 1\n✖ failing tests:\n✖ next month (1.5ms)'), ['next month']);
  assert.deepEqual(failedTests('ok 1 - fine\nnot ok 2 - next month\n'), ['next month']);
  assert.deepEqual(failedTests('Segmentation fault'), []);
});

test('says when a passed scenario was not a real test', () => {
  const zone = {tz: 'Asia/Tokyo'};
  const date = {at: 1};
  const run = (scenario, processes, output = '') => whyNotTested({scenario, processes, output});
  const jest = tz => ({script: '/app/node_modules/jest/bin/jest.js', tz});
  const npm = {script: '/usr/lib/node_modules/npm/bin/npm-cli.js', tz: 'Asia/Tokyo'};

  assert.equal(run(zone, [npm, jest('Asia/Tokyo')]), undefined);
  assert.equal(run(date, [npm, jest('')]), undefined);
  assert.equal(run(zone, [npm, jest('UTC')]), 'the tests set their own time zone, UTC');
  assert.equal(run(date, [npm]), 'the clock could not be changed');
  assert.equal(run(date, []), 'the clock could not be changed');
  assert.equal(run(date, [jest('')], '>>> FULL TURBO'), 'the results came from a cache');
});
