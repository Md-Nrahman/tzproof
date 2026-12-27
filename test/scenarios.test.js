import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultScenarios, isZone, nextClockChange, offsetAt, zonedTime} from '../src/scenarios.js';

const iso = time => new Date(time).toISOString();
const at = (now, zone = 'UTC') => Object.fromEntries(defaultScenarios(Date.parse(now), zone).map(({id, at}) => [id, at && iso(at)]));

test('finds the time in a zone', () => {
  assert.equal(offsetAt('Asia/Kolkata', 0), 5.5 * 3_600_000);
  assert.equal(offsetAt('America/New_York', Date.parse('2026-07-01T00:00:00.500Z')), -4 * 3_600_000);
  assert.equal(iso(zonedTime('Europe/Berlin', 2027, 3, 28, 12)), '2027-03-28T10:00:00.000Z');
  assert.equal(iso(zonedTime('Pacific/Auckland', 2027, 1, 1, 0)), '2026-12-31T11:00:00.000Z');
});

test('finds the next clock changes', () => {
  assert.equal(iso(nextClockChange('America/New_York', 1, Date.parse('2026-12-27T00:00:00Z'))), '2027-03-14T16:00:00.000Z');
  assert.equal(iso(nextClockChange('Europe/Berlin', -1, Date.parse('2026-12-27T00:00:00Z'))), '2027-10-31T11:00:00.000Z');
  assert.equal(iso(nextClockChange('Pacific/Auckland', 1, Date.parse('2026-01-01T00:00:00Z'))), '2026-09-26T23:00:00.000Z');
  assert.throws(() => nextClockChange('Asia/Tokyo', 1, 0), /do not change/);
});

test('the dates of the scenarios are always ahead', () => {
  const dates = at('2026-12-27T00:00:00Z');
  assert.equal(dates['month-end'], '2027-01-31T12:00:00.000Z');
  assert.equal(dates['leap-day'], '2028-02-29T12:00:00.000Z');
  assert.equal(dates['year-end'], '2026-12-31T23:30:00.000Z');
  assert.equal(dates.utc, undefined);
  assert.equal(at('2028-03-01T00:00:00Z')['leap-day'], '2032-02-29T12:00:00.000Z');
  assert.equal(at('2026-12-31T23:45:00Z')['year-end'], '2027-12-31T23:30:00.000Z');
  assert.equal(at('2026-06-01T00:00:00Z', 'Asia/Dhaka')['year-end'], '2026-12-31T17:30:00.000Z');
  for (let day = 0; day < 1500; day += 7) {
    const now = Date.UTC(2026, 0, 1) + day * 86_400_000;
    for (const {id, at} of defaultScenarios(now, 'America/New_York')) {
      assert.ok(at === undefined || at > now - 86_400_000, `${id} on ${iso(now)}`);
    }
  }
});

test('knows time zones', () => {
  assert.ok(isZone('Europe/Paris'));
  assert.ok(!isZone('Mars/Base'));
});
