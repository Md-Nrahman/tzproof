import path from 'node:path';

/** Names of failed tests in the output of Jest, Vitest, Mocha, AVA, node:test and TAP. */
export function failedTests(output) {
  const names = new Set();
  // Mocha writes the suites and the test on lines of their own, up to a line that ends with ":"
  if (/^ *\d+ failing$/m.test(output)) {
    for (const [, name] of output.slice(output.search(/^ *\d+ failing$/m)).matchAll(/^ *\d+\) ((?:.+\n)+?.*):$/gm)) {
      names.add(name.replaceAll(/\s+/g, ' '));
    }

    if (names.size > 0) {
      return [...names];
    }
  }

  const isJest = /^Tests: +.*total$/m.test(output);
  const patterns = isJest
    ? [/^ *● (.+ › .+|(?!Console\b).+)$/gm]
    : [
      /^ *FAIL +(.+ > .+?)(?: \d+ms)?$/gm,
      /^ *\d+\) (.+)$/gm,
      /^ *[✖✘] (.+?)(?: \(\d[\d.]*ms\))?$/gmu,
      /^ *not ok \d+ (?:- )?(.+)$/gm,
    ];
  for (const pattern of patterns) {
    for (const [, name] of output.matchAll(pattern)) {
      if (!/^(failing tests:|\d+ (problems?|tests? failed))/.test(name)) {
        names.add(name.trim());
      }
    }

    if (names.size > 0) {
      break;
    }
  }

  return [...names];
}

const MANAGERS = /[\\/](npm-cli|npx-cli|npm-prefix|yarn[\w.-]*|pnpm|pnpx|corepack|cross-env[\w-]*|npm-run-all|run-[sp])(\.[cm]?js)?$/;
const isManager = script => MANAGERS.test(script) || /[\\/](cross-env|npm-run-all2?|corepack|npm)[\\/]/.test(script);

/** Reasons why a passed scenario does not say much, or undefined. */
export function whyNotTested({scenario, processes, output}) {
  const tests = processes.filter(({script}) => !isManager(script));
  if (/FULL TURBO|cache hit, replaying|Nx read the output from the cache|\[local cache\]|\[remote cache\]/.test(output)) {
    return 'the results came from a cache';
  }

  if (scenario.at !== undefined && tests.length === 0) {
    return 'the clock could not be changed';
  }

  const other = scenario.tz && tests.find(({tz}) => tz !== scenario.tz);
  return other ? `the tests set their own time zone${other.tz ? `, ${other.tz}` : ''}` : undefined;
}

export const HINTS = {
  'the results came from a cache': 'Turn the cache of your build tool off, for example with "turbo --force" or "nx --skip-nx-cache".',
  'the clock could not be changed': 'Your test script probably sets NODE_OPTIONS itself, or does not use Node.js. Give tzproof the test command itself, for example: tzproof node --experimental-vm-modules node_modules/jest/bin/jest.js',
  'the tests set their own time zone': 'Remove TZ from your test script or test setup to test other time zones.',
};

export function describeTime({tz, at}) {
  if (at === undefined) {
    return tz ?? '';
  }

  const time = new Intl.DateTimeFormat('sv-SE', {timeZone: tz, dateStyle: 'short', timeStyle: 'short'}).format(at);
  return tz ? `${time} in ${tz}` : time;
}

export function shortPath(file, cwd) {
  const relative = path.relative(cwd, file);
  return relative.startsWith('..') ? file : relative;
}
