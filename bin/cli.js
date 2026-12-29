#!/usr/bin/env node
import process from 'node:process';
import {parseArgs, styleText} from 'node:util';
import {rmSync} from 'node:fs';
import {defaultScenarios, isCalendarDay, isZone} from '../src/scenarios.js';
import {killAll, makeWorkFolder, runScenario} from '../src/run.js';
import {describeTime, failedTests, HINTS, whyNotTested} from '../src/report.js';

const HELP = `Run your tests in other time zones and on other dates.

  tzproof [options] <test command>

  tzproof npm test
  tzproof --only leap-day,dst-end npx vitest run
  tzproof --tz Asia/Tokyo --at 2027-03-28T02:30 npm test

Options
  --only <ids>       Run only these scenarios (see --list)
  --skip <ids>       Leave these scenarios out
  --tz <zone>        Run one scenario of your own in this time zone
  --at <date>        Run one scenario of your own at this date and time
  --jobs <number>    Scenarios to run at the same time (default 1)
  --timeout <sec>    Stop a scenario after this many seconds
  --list             Show the scenarios
  --help, --version

Exit code: 0 if every scenario passed, 1 if one failed, 2 if the tests could not be checked.`;

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const color = (style, text) => useColor ? styleText(style, text) : text;
const print = (text = '') => process.stdout.write(`${text}\n`);

function stop(message) {
  process.stderr.write(`tzproof: ${message}\n`);
  process.exit(2);
}

// Everything from the first word that is not an option belongs to the test command
function splitArguments(argv) {
  const withValue = new Set(['--only', '--skip', '--tz', '--at', '--jobs', '--timeout']);
  let index = 0;
  while (index < argv.length && argv[index].startsWith('-') && argv[index] !== '--') {
    index += withValue.has(argv[index]) ? 2 : 1;
  }

  return [argv.slice(0, index), argv.slice(argv[index] === '--' ? index + 1 : index)];
}

const [own, command] = splitArguments(process.argv.slice(2));
let options;
try {
  options = parseArgs({
    args: own,
    options: {
      only: {type: 'string'}, skip: {type: 'string'}, tz: {type: 'string'}, at: {type: 'string'},
      jobs: {type: 'string', default: '1'}, timeout: {type: 'string'},
      list: {type: 'boolean'}, help: {type: 'boolean', short: 'h'}, version: {type: 'boolean', short: 'v'},
    },
  }).values;
} catch (error) {
  stop(error.message);
}

function positiveNumber(name) {
  const number = Number(options[name]);
  return number > 0 ? number : stop(`--${name} must be a number above 0`);
}

function chooseScenarios() {
  if (options.tz !== undefined || options.at !== undefined) {
    if (options.tz !== undefined && !isZone(options.tz)) {
      stop(`"${options.tz}" is not a time zone. Use a name like Europe/Paris.`);
    }

    let at;
    if (options.at !== undefined) {
      // A date without an offset is the local time of the zone of the scenario
      process.env.TZ = options.tz ?? process.env.TZ ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;
      at = new Date(/^\d{4}-\d\d-\d\d$/.test(options.at) ? `${options.at}T12:00` : options.at).getTime();
      if (Number.isNaN(at) || !isCalendarDay(options.at)) {
        stop(`"${options.at}" is not a date. Use a date like 2027-03-28 or 2027-03-28T02:30.`);
      }
    }

    return [{id: 'custom', label: 'Your scenario', tz: options.tz, at}];
  }

  const all = defaultScenarios();
  const pick = name => {
    const ids = options[name].split(',').map(id => id.trim());
    const unknown = ids.find(id => !all.some(scenario => scenario.id === id));
    return unknown === undefined ? ids : stop(`there is no scenario "${unknown}". See tzproof --list.`);
  };

  const only = options.only === undefined ? undefined : pick('only');
  const skip = options.skip === undefined ? [] : pick('skip');
  return all.filter(({id}) => (!only || only.includes(id)) && !skip.includes(id));
}

const seconds = duration => `${(duration / 1000).toFixed(1)}s`;

function printNames({output}) {
  const names = failedTests(output);
  for (const name of names.slice(0, 5)) {
    print(`    ${name}`);
  }

  if (names.length > 5) {
    print(`    and ${names.length - 5} more`);
  }
}

function printResult(result) {
  const {scenario} = result;
  const reason = result.isPassed ? whyNotTested(result) : undefined;
  const mark = reason ? color('yellow', '-') : (result.isPassed ? color('green', '✓') : color('red', '✗'));
  print(`${mark} ${scenario.id.padEnd(12)} ${scenario.label.padEnd(32)} ${color('dim', `${describeTime(scenario)}  ${seconds(result.duration)}`)}`);
  if (reason) {
    print(`    not tested: ${reason}`);
  }

  if (!result.isPassed) {
    printNames(result);

    if (result.isTimedOut) {
      print('    stopped: it took too long');
    } else if (result.isFlaky) {
      print('    passed when run again, so it may be a flaky test');
    }

    print(color('dim', `    output: ${result.outputFile}`));
  }

  return reason;
}

async function main() {
  if (options.help) {
    return print(HELP);
  }

  if (options.version) {
    const {default: {version}} = await import('../package.json', {with: {type: 'json'}});
    return print(version);
  }

  const originalTz = process.env.TZ;
  const scenarios = chooseScenarios();
  if (originalTz === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = originalTz;
  }

  if (options.list) {
    for (const scenario of scenarios) {
      print(`${scenario.id.padEnd(12)} ${scenario.label.padEnd(32)} ${describeTime(scenario)}`);
    }

    return;
  }

  if (command.length === 0) {
    stop('give the command that runs your tests, for example: tzproof npm test');
  }

  if (scenarios.length === 0) {
    stop('no scenarios left to run');
  }

  const jobs = positiveNumber('jobs');
  if (!Number.isInteger(jobs)) {
    stop('--jobs must be a whole number');
  }

  const folder = makeWorkFolder();
  const settings = {folder, timeout: options.timeout === undefined ? undefined : positiveNumber('timeout') * 1000};

  print(`Running the tests as they are: ${command.join(' ')}`);
  const baseline = await runScenario(command, {id: 'baseline'}, settings);
  if (!baseline.isPassed) {
    // Perhaps they only fail in the time zone of this computer
    if (!baseline.isTimedOut && (await runScenario(command, {id: 'baseline-utc', tz: 'UTC'}, settings)).isPassed) {
      print('\nThey fail here, but they pass in UTC. So they depend on the time zone');
      print(`of this computer, ${process.env.TZ ?? new Intl.DateTimeFormat().resolvedOptions().timeZone}:\n`);
      printNames(baseline);
      print(`    output: ${baseline.outputFile}`);
      print('\nTo test the other scenarios, set TZ=UTC for this command.');
      process.exitCode = 1;
      return;
    }

    print(baseline.output.trimEnd().split('\n').slice(-30).join('\n'));
    stop(baseline.isTimedOut ? 'the tests took too long' : 'the tests already fail here and now. Fix that first.');
  }

  print(`They pass, in ${seconds(baseline.duration)}. Now ${scenarios.length === 1 ? 'the scenario' : `${scenarios.length} scenarios`}:\n`);

  const results = [];
  const reasons = new Set();
  const queue = [...scenarios];
  await Promise.all(Array.from({length: Math.min(jobs, queue.length)}, async () => {
    while (queue.length > 0) {
      const scenario = queue.shift();
      let result = await runScenario(command, scenario, settings);
      if (!result.isPassed && !result.isTimedOut) {
        const again = await runScenario(command, {...scenario, id: `${scenario.id}-again`}, settings);
        result = {...result, isFlaky: again.isPassed};
      }

      results.push(result);
      const reason = printResult(result);
      if (reason) {
        reasons.add(Object.keys(HINTS).find(key => reason.startsWith(key)));
        result.isUntested = true;
      }
    }
  }));

  const failed = results.filter(result => !result.isPassed);
  const untested = results.filter(result => result.isUntested);
  print();
  for (const reason of reasons) {
    print(HINTS[reason]);
  }

  const passed = results.length - failed.length - untested.length;
  print([`${passed} passed`, `${failed.length} failed`, untested.length > 0 && `${untested.length} not tested`].filter(Boolean).join(', '));
  if (failed.length > 0) {
    if (failed[0].scenario.id !== 'custom') {
      print(`Run one again: tzproof --only ${failed[0].scenario.id} ${command.join(' ')}`);
    }

    process.exitCode = 1;
  } else {
    rmSync(folder, {recursive: true, force: true});
    process.exitCode = untested.length > 0 ? 2 : 0;
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    killAll();
    process.exit(130);
  });
}

await main();
