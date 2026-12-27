import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {stripVTControlCharacters} from 'node:util';

const PRELOAD = fileURLToPath(new URL('preload.cjs', import.meta.url)).replaceAll('\\', '/');
const isWindows = process.platform === 'win32';
const running = new Set();

function quoteForCmd(argument) {
  return /^[\w./:=@\\-]+$/.test(argument) ? argument : `"${argument.replaceAll('"', '""')}"`;
}

function kill(child) {
  if (isWindows) {
    spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], {stdio: 'ignore'});
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {}
  }
}

export function killAll() {
  for (const child of running) {
    kill(child);
  }
}

export function makeWorkFolder() {
  return mkdtempSync(path.join(tmpdir(), 'tzproof-'));
}

/** Run the command once, in the time zone and at the time of the scenario. */
export function runScenario(command, scenario, {folder, timeout, cwd = process.cwd()}) {
  const log = path.join(folder, `${scenario.id}.processes`);
  const outputFile = path.join(folder, `${scenario.id}.log`);
  writeFileSync(log, '');

  const env = {...process.env, TZPROOF_LOG: log};
  // Windows can have "Path"; the copy of the environment is case-sensitive
  const pathKey = Object.keys(env).find(key => key.toUpperCase() === 'PATH') ?? 'PATH';
  env[pathKey] = [path.join(cwd, 'node_modules', '.bin'), env[pathKey]].filter(Boolean).join(path.delimiter);
  env.NODE_OPTIONS = [env.NODE_OPTIONS, `--require "${PRELOAD}"`].filter(Boolean).join(' ');
  if (scenario.tz) {
    env.TZ = scenario.tz;
  }

  const start = Date.now();
  if (scenario.at !== undefined) {
    env.TZPROOF_OFFSET = String(scenario.at - start);
  }

  return new Promise(resolve => {
    const options = {cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true};
    const child = isWindows
      ? spawn(command.map(argument => quoteForCmd(argument)).join(' '), {...options, shell: true})
      : spawn(command[0], command.slice(1), {...options, detached: true});
    running.add(child);

    const chunks = [];
    child.stdout.on('data', chunk => chunks.push(chunk));
    child.stderr.on('data', chunk => chunks.push(chunk));

    let isTimedOut = false;
    const timer = timeout && setTimeout(() => {
      isTimedOut = true;
      kill(child);
    }, timeout);

    const finish = (code, error) => {
      clearTimeout(timer);
      running.delete(child);
      const output = stripVTControlCharacters(Buffer.concat(chunks).toString()) + (error ? `${error.message}\n` : '');
      writeFileSync(outputFile, output);
      const processes = readFileSync(log, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
      resolve({scenario, isPassed: code === 0 && !isTimedOut, code, isTimedOut, error, output, outputFile, processes, duration: Date.now() - start});
    };

    child.on('error', error => finish(undefined, error));
    child.on('close', code => finish(code));
  });
}
