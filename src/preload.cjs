'use strict';
// Loaded into every Node.js process of the test run (NODE_OPTIONS=--require).
// It moves the clock and notes which processes it reached.

const fs = require('node:fs');
const vm = require('node:vm');
const {syncBuiltinESMExports} = require('node:module');

const append = fs.appendFileSync;
const {TZPROOF_LOG: log, TZPROOF_OFFSET: rawOffset} = process.env;

if (log) {
  const note = () => {
    try {
      append(log, JSON.stringify({script: process.argv[1] ?? '', tz: process.env.TZ ?? ''}) + '\n');
    } catch {}
  };

  note();
  process.on('exit', note);
}

// Runs inside each realm, so it must not use anything from this file
function shiftClock(offset) {
  const RealDate = Date;
  const realNow = RealDate.now;
  const now = () => realNow() + offset;
  const hide = (object, key, value) => Object.defineProperty(object, key, {value, writable: true, enumerable: false, configurable: true});

  // On the real Date, so that spies on Date.now keep working
  hide(RealDate, 'now', {now: () => now()}.now);
  const ShiftedDate = new Proxy(RealDate, {
    construct: (target, args, newTarget) => Reflect.construct(target, args.length > 0 ? args : [now()], newTarget),
    apply: target => new target(now()).toString(),
  });
  hide(RealDate.prototype, 'constructor', ShiftedDate);
  hide(globalThis, 'Date', ShiftedDate);

  // Without a date, these format the current time
  const format = Intl.DateTimeFormat.prototype;
  const {get} = Object.getOwnPropertyDescriptor(format, 'format');
  const bound = new WeakMap();
  Object.defineProperty(format, 'format', {
    configurable: true,
    get() {
      const real = get.call(this);
      if (!bound.has(real)) {
        bound.set(real, date => real(date === undefined ? now() : date));
      }

      return bound.get(real);
    },
  });
  const {formatToParts} = format;
  hide(format, 'formatToParts', {
    formatToParts(date) {
      return formatToParts.call(this, date === undefined ? now() : date);
    },
  }.formatToParts);

  if (typeof Temporal === 'object') {
    const clock = Temporal.Now;
    const realInstant = clock.instant;
    const instant = () => realInstant().add({milliseconds: offset});
    const zoned = (zone = clock.timeZoneId()) => instant().toZonedDateTimeISO(zone);
    hide(clock, 'instant', instant);
    hide(clock, 'zonedDateTimeISO', zoned);
    hide(clock, 'plainDateTimeISO', zone => zoned(zone).toPlainDateTime());
    hide(clock, 'plainDateISO', zone => zoned(zone).toPlainDate());
    hide(clock, 'plainTimeISO', zone => zoned(zone).toPlainTime());
  }
}

const offset = Number(rawOffset);
if (offset) {
  shiftClock(offset);

  // Jest and jsdom run code in a new realm that has its own Date
  const {createContext} = vm;
  const script = new vm.Script(`(${shiftClock})(${offset})`);
  vm.createContext = function (...args) {
    const isNew = !(args[0] && typeof args[0] === 'object' && vm.isContext(args[0]));
    const context = Reflect.apply(createContext, this, args);
    if (isNew) {
      try {
        script.runInContext(context);
      } catch {}
    }

    return context;
  };

  syncBuiltinESMExports();
}
