const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const formats = new Map();

/** Offset of a time zone from UTC, in milliseconds. */
export function offsetAt(zone, time) {
  if (!formats.has(zone)) {
    formats.set(zone, new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }

  const parts = Object.fromEntries(formats.get(zone).formatToParts(time).map(({type, value}) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(time / 1000) * 1000;
}

/** The instant at which the clocks of a zone show this time. */
export function zonedTime(zone, year, month, day, hour, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const guess = wall - offsetAt(zone, wall);
  return wall - offsetAt(zone, guess);
}

/** Noon on the next day on which the clocks of a zone go forward (1) or back (-1). */
export function nextClockChange(zone, direction, now) {
  const change = (from, to) => Math.sign(offsetAt(zone, to) - offsetAt(zone, from));
  for (let day = now; day < now + 400 * DAY; day += DAY) {
    if (change(day, day + DAY) === direction) {
      let time = day;
      while (change(time, time + HOUR) !== direction) {
        time += HOUR;
      }

      const local = new Date(time + offsetAt(zone, time));
      return zonedTime(zone, local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate(), 12);
    }
  }

  throw new Error(`The clocks of ${zone} do not change in the next year`);
}

export function isZone(zone) {
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: zone});
    return true;
  } catch {
    return false;
  }
}

/** False for a day like 2027-02-29, which `new Date` moves to March 1. */
export function isCalendarDay(date) {
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)/.exec(date) ?? [];
  return day === undefined || Number(day) <= new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
}

/**
 * Scenarios have a `tz` (undefined: the zone of this computer), an `at` (undefined: the
 * current time) or both. The dates are always in the future, so they never get old.
 */
export function defaultScenarios(now = Date.now(), localZone = new Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const next = (month, day, hour, minute, matches = () => true) => {
    for (let year = new Date(now).getUTCFullYear() - 1; ; year++) {
      const time = zonedTime(localZone, year, month, day, hour, minute);
      if (time > now && matches(year)) {
        return time;
      }
    }
  };

  const isLeap = year => new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return [
    {id: 'utc', label: 'UTC', tz: 'UTC'},
    {id: 'los-angeles', label: 'Los Angeles', tz: 'America/Los_Angeles'},
    {id: 'kolkata', label: 'Kolkata, a half-hour zone', tz: 'Asia/Kolkata'},
    {id: 'auckland', label: 'Auckland, often on the next day', tz: 'Pacific/Auckland'},
    {id: 'dst-start', label: 'New York, clocks go forward', tz: 'America/New_York', at: nextClockChange('America/New_York', 1, now)},
    {id: 'dst-end', label: 'Berlin, clocks go back', tz: 'Europe/Berlin', at: nextClockChange('Europe/Berlin', -1, now)},
    {id: 'month-end', label: 'January 31', at: next(1, 31, 12, 0)},
    {id: 'leap-day', label: 'February 29', at: next(2, 29, 12, 0, isLeap)},
    {id: 'year-end', label: 'December 31, 23:30', at: next(12, 31, 23, 30)},
    {id: 'two-years', label: 'Two years from now', at: now + 730 * DAY},
  ];
}
