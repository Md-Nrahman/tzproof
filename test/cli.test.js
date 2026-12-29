import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const at = ['--tz', 'Europe/Paris', '--at', '2040-06-01'];

function tzproof(args, env = {}) {
  // node:test marks its child processes, and a nested run would then report to this one
  const {NODE_TEST_CONTEXT, NODE_OPTIONS, ...clean} = process.env;
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['bin/cli.js', ...args], {cwd: root, env: {...clean, NO_COLOR: '1', ...env}});
    let output = '';
    child.stdout.on('data', chunk => output += chunk);
    child.stderr.on('data', chunk => output += chunk);
    child.on('close', code => resolve({code, output}));
  });
}

const vitest = pool => ['node', 'node_modules/vitest/vitest.mjs', 'run', '--root', 'test/fixture/vitest', '--pool', pool];
const runners = {
  jest: ['node', 'node_modules/jest/bin/jest.js', '--rootDir', 'test/fixture/jest'],
  'jest with jsdom': ['node', 'node_modules/jest/bin/jest.js', '--rootDir', 'test/fixture/jest', '--env', 'jsdom'],
  'vitest forks': vitest('forks'),
  'vitest threads': vitest('threads'),
  'vitest vmThreads': vitest('vmThreads'),
  mocha: ['node', 'node_modules/mocha/bin/mocha.js', 'test/fixture/mocha/clock.cjs'],
  'node:test': ['node', '--test', 'test/fixture/node/clock.mjs'],
};

for (const [name, command] of Object.entries(runners)) {
  test(`changes the clock of ${name}`, async () => {
    const good = await tzproof([...at, ...command]);
    assert.equal(good.code, 0, good.output);
    const bad = await tzproof([...at, ...command], {BREAK_IN: '2040'});
    assert.equal(bad.code, 1, bad.output);
    assert.match(bad.output, /^ {4}.*year$/m);
  });
}

const script = code => ['node', '-e', code];

test('changes the time zone', async () => {
  const code = 'if (new Date(2026, 0, 1).getUTCDate() !== 1) process.exit(1)';
  const {code: exitCode, output} = await tzproof(['--only', 'utc,auckland', ...script(code)], {TZ: 'UTC'});
  assert.equal(exitCode, 1);
  assert.match(output, /✓ utc/);
  assert.match(output, /✗ auckland/);
  assert.match(output, /Run one again: tzproof --only auckland/);
});

test('stops when the tests fail anyway', async () => {
  const {code, output} = await tzproof([...at, ...script('process.exit(1)')]);
  assert.equal(code, 2);
  assert.match(output, /already fail here and now/);
});

test('explains tests that only fail in the time zone of this computer', async () => {
  const {code, output} = await tzproof([...at, ...script('if (new Date(0).getHours() !== 0) process.exit(1)')], {TZ: 'Asia/Dhaka'});
  assert.equal(code, 1);
  assert.match(output, /They fail here, but they pass in UTC[^]*Asia\/Dhaka/);
});

test('does not count scenarios that were not really tested', async () => {
  const pinned = await tzproof(['--tz', 'Asia/Tokyo', ...script('process.env.TZ = \'UTC\'')]);
  assert.equal(pinned.code, 2);
  assert.match(pinned.output, /not tested: the tests set their own time zone, UTC/);
});

test('names a test that fails only now and then', async () => {
  const state = path.join(root, 'test', 'fixture', `flaky-${process.pid}`).replaceAll('\\', '/');
  const code = `const fs = require('fs'); if (new Date().getFullYear() === 2040) { if (fs.existsSync('${state}')) fs.rmSync('${state}'); else { fs.writeFileSync('${state}', ''); process.exit(1); } }`;
  const {output} = await tzproof([...at, ...script(code)]);
  assert.match(output, /may be a flaky test/);
});

test('stops a scenario that takes too long', async () => {
  const code = 'if (new Date().getFullYear() === 2040) setInterval(() => {}, 1000)';
  const {code: exitCode, output} = await tzproof([...at, '--timeout', '3', ...script(code)]);
  assert.equal(exitCode, 1);
  assert.match(output, /it took too long/);
});

test('explains wrong options', async () => {
  for (const [args, message] of [
    [['--tz', 'Mars/Base', 'npm', 'test'], /"Mars\/Base" is not a time zone/],
    [['--at', 'soon', 'npm', 'test'], /"soon" is not a date/],
    [['--at', '2027-02-29', 'node', '-e', '0'], /"2027-02-29" is not a date/],
    [['--at', '2027-04-31T10:00', 'node', '-e', '0'], /"2027-04-31T10:00" is not a date/],
    [['--only', 'x', 'npm', 'test'], /no scenario "x"/],
    [['--jobs', '0', 'npm', 'test'], /--jobs must be a number/],
    [['--jobs', '0.5', 'node', '-e', '0'], /--jobs must be a whole number/],
    [[], /give the command/],
  ]) {
    const {code, output} = await tzproof(args);
    assert.equal(code, 2);
    assert.match(output, message);
  }
});
