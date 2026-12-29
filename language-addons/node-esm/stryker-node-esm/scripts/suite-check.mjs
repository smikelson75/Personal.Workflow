// Runs each unit suite once with no mutant active, for mutation-gate.mjs, and returns
// the suites that the gate leaves out. It writes nothing to standard output.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { suiteArgs } from './mutation-gate-core.mjs';

const TIME_LIMIT_MS = 60000;
const FAILS = 'fails without a mutant';
const NO_RESULT = 'no result after 60 seconds';

// Resolves to null when the suite passes, else to the reason to leave it out.
function runSuite(args, { cwd, env }) {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: 'ignore' });
    let failed = false;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, TIME_LIMIT_MS);
    child.on('error', () => {
      failed = true;
    });
    // 'close' comes after the process has ended, and also after a failed spawn.
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) done(NO_RESULT);
      else done(failed || code !== 0 ? FAILS : null);
    });
  });
}

// A Map from each left-out suite to its reason. At most `workers` suites run at once.
export async function leftOutSuites(suites, { cwd, nodeArgs, workers }) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const leftOut = new Map();
  const queue = [...suites];
  async function work() {
    while (queue.length > 0) {
      const suite = queue.shift();
      const reason = await runSuite(suiteArgs(nodeArgs, resolve(cwd, suite)), { cwd, env });
      if (reason !== null) leftOut.set(suite, reason);
    }
  }
  await Promise.all(Array.from({ length: workers }, work));
  return leftOut;
}
