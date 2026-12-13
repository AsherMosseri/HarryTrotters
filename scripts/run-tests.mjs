// `npm test`: runs every scripts/test-*.mjs one at a time with QUICK=1, stops
// at the first failure (printing that test's output) and ends with a summary.
// The deploy workflows run it first and deploy only if it passes.
//
// Left out: the browser tests, which need `vite preview` and Playwright and
// are run by hand (see each file's header).
//
//   npm test                  everything
//   npm test -- pet chess     only the tests whose names contain "pet" or "chess"
//   KEEP_GOING=1 npm test     run them all, then report every failure
//   JOBS=3 npm test           three at a time (on CI it uses up to 4 cores;
//                             here one at a time, the machine is small)
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BROWSER_TESTS = ['test-no-shift.mjs', 'test-learn-taps.mjs', 'test-deco-restart.mjs'];
// One test that hangs shouldn't hold up a deploy for long.
const TIMEOUT_MS = Number(process.env.TEST_TIMEOUT_MS || 180000);

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const only = process.argv.slice(2);
const keepGoing = process.env.KEEP_GOING === '1';
const JOBS = Math.max(1, Number(process.env.JOBS) || (process.env.CI ? Math.min(4, availableParallelism()) : 1));

const tests = readdirSync(here)
  .filter((f) => /^test-.*\.mjs$/.test(f) && !BROWSER_TESTS.includes(f))
  .filter((f) => !only.length || only.some((w) => f.includes(w)))
  .sort();
if (!tests.length) {
  console.log('No tests matched.');
  process.exit(1);
}

function run(file) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, [join(here, file)], {
      cwd: root,
      env: { ...process.env, QUICK: '1', VERBOSE: '', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => {
      out += `\n(stopped after ${TIMEOUT_MS / 1000} s)`;
      child.kill('SIGKILL');
    }, TIMEOUT_MS);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      done({ file, ok: code === 0 && !signal, code: code ?? signal, out, secs: (Date.now() - started) / 1000 });
    });
  });
}

// The test's own last line ("58 passed, 0 failed", "ALL OK", ...).
const lastLine = (out) =>
  out
    .trim()
    .split('\n')
    .filter((l) => l.trim())
    .pop() || '';

const started = Date.now();
const failed = [];
let ran = 0;
let next = 0;
let stop = false;
// JOBS workers take the next test until the list runs out (or one fails).
async function worker() {
  while (!stop && next < tests.length) {
    const file = tests[next++];
    const r = await run(file);
    ran++;
    const name = file.replace(/\.mjs$/, '');
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${name.padEnd(28)} ${r.secs.toFixed(1).padStart(5)} s  ${lastLine(r.out).slice(0, 90)}`);
    if (r.ok) continue;
    failed.push(name);
    console.log(`\n----- ${name} output (exit ${r.code}) -----\n${r.out.trim()}\n----- end of ${name} -----\n`);
    if (!keepGoing) stop = true;
  }
}
await Promise.all(Array.from({ length: Math.min(JOBS, tests.length) }, worker));

const secs = ((Date.now() - started) / 1000).toFixed(0);
const skipped = tests.length - ran;
console.log(
  `\n${ran - failed.length} of ${tests.length} test files passed in ${secs} s (${JOBS} at a time)` +
    (failed.length ? `; failed: ${failed.join(', ')}` : '') +
    (skipped ? `; ${skipped} not run after the failure` : '') +
    `. (Browser tests not run here: ${BROWSER_TESTS.map((f) => f.replace(/\.mjs$/, '')).join(', ')}.)`,
);
process.exit(failed.length ? 1 : 0);
