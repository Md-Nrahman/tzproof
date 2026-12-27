import {expect, test, vi} from 'vitest';
import readClock from '../clock.cjs';

test('clock', () => {
  expect(new Set(Object.values(readClock()))).toEqual(new Set([Number(new Date().getFullYear())]));
  expect(new Date()).toBeInstanceOf(Date);
  expect(new Date(0).constructor).toBe(Date);
  expect(new Date(2026, 0, 5).getMonth()).toBe(0);
  expect(new Date(2026, 0, 5)).toEqual(new Date(2026, 0, 5));
});

test('mocks', () => {
  const spy = vi.spyOn(Date, 'now').mockReturnValue(5);
  expect(Date.now()).toBe(5);
  spy.mockRestore();
  expect(Date.now()).toBeGreaterThan(5);
  vi.useFakeTimers({now: new Date('2001-01-01T00:00:00Z')});
  expect(new Date().getTime()).toBe(978307200000);
  expect(Date.now()).toBe(978307200000);
  vi.useRealTimers();
  expect(new Date().getFullYear()).toBeGreaterThan(2020);
});

test('year', () => {
  if (process.env.BREAK_IN) expect(String(new Date().getFullYear())).not.toBe(process.env.BREAK_IN);
});
