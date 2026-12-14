import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_URL = new URL('../../.github/skills/pull-work/scripts/review-round.mjs', import.meta.url).href;
const SCRIPT_PATH = fileURLToPath(SCRIPT_URL);
const USAGE = 'usage: node review-round.mjs <status <slug> <PNN>|open <slug> <PNN> <findings>>\n';

const fix = (id, n, sha) => `## ${id} - Review round ${n} fix: x\n\n${sha ? `- **Pre-fix:** ${sha}\n` : ''}`;

let runs = 0;

// Runs the command line in-process from `cwd`; a cache-busting query makes every import execute the direct-run guard.
// Every global is restored before the caller asserts.
async function runCli(args, cwd, { argv1 = SCRIPT_PATH } = {}) {
  const saved = {
    out: process.stdout.write,
    err: process.stderr.write,
    argv: process.argv,
    exitCode: process.exitCode,
    cwd: process.cwd(),
  };
  const out = [];
  const err = [];
  let exitCode;
  try {
    process.stdout.write = (chunk) => (out.push(String(chunk)), true);
    process.stderr.write = (chunk) => (err.push(String(chunk)), true);
    process.argv = argv1 === null ? [process.execPath] : [process.execPath, argv1, ...args];
    process.exitCode = undefined;
    process.chdir(cwd);
    await import(`${SCRIPT_URL}?run=${++runs}`);
    exitCode = process.exitCode;
  } finally {
    process.stdout.write = saved.out;
    process.stderr.write = saved.err;
    process.argv = saved.argv;
    process.exitCode = saved.exitCode;
    process.chdir(saved.cwd);
  }
  return { code: exitCode ?? 0, out: out.join(''), err: err.join('') };
}

async function run(files, ...args) {
  const dir = mkdtempSync(join(tmpdir(), 'rr-cli-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(join(dir, rel, '..'), { recursive: true });
      writeFileSync(join(dir, rel), content);
    }
    return await runCli(args, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const phase = (text, slug = 'calc', nn = '04') => ({ [`.workflow/plans/${slug}/phase-${nn}.md`]: text });
const base = '# P\n\n## S01 - Totals\n\nbody\n';

test('status prints sweep with no round Card', async () => {
  assert.deepEqual(await run(phase(base), 'status', 'calc', 'P04'), { code: 0, out: 'Review: sweep\n', err: '' });
});

test('status prints refix and the round', async () => {
  const r = await run(phase(`${base}\n${fix('S07', 1, '1a2b3c4')}`), 'status', 'calc', 'P04');
  assert.deepEqual(r, { code: 0, out: 'Review: refix 1a2b3c4\nReview round: 1 of 5\n', err: '' });
});

test('open prints the next round', async () => {
  const text = [fix('S07', 1, 'a1'), fix('S08', 2, 'b2'), fix('S09', 3, 'c3')].join('\n');
  assert.deepEqual(await run(phase(text), 'open', 'calc', 'P04', '2'), { code: 0, out: 'Review round: 4 of 5\n', err: '' });
});

test('open with no round Card prints round 1', async () => {
  assert.equal((await run(phase(base), 'open', 'calc', 'P04', '3')).out, 'Review round: 1 of 5\n');
});

test('open after 5 rounds is a Stall with exit 5', async () => {
  const text = [1, 2, 3, 4, 5].map((n) => fix(`S${n + 6}`, n, `s${n}`)).join('\n');
  assert.deepEqual(await run(phase(text), 'open', 'calc', 'P04', '2'), {
    code: 5,
    out: 'Stall: review did not converge after 5 fix rounds - 2 findings remain\n',
    err: '',
  });
});

test('open after 4 rounds is not a Stall', async () => {
  const text = [1, 2, 3, 4].map((n) => fix(`S${n + 6}`, n, `s${n}`)).join('\n');
  assert.deepEqual(await run(phase(text), 'open', 'calc', 'P04', '2'), { code: 0, out: 'Review round: 5 of 5\n', err: '' });
});

test('a stop Card after rounds resets to sweep and round 1', async () => {
  const text = `${fix('S07', 1, 'a1')}\n${fix('S08', 2, 'b2')}\n## S09 - Review stopped: weakened-assertion\n`;
  assert.equal((await run(phase(text), 'status', 'calc', 'P04')).out, 'Review: sweep\n');
  assert.equal((await run(phase(text), 'open', 'calc', 'P04', '1')).out, 'Review round: 1 of 5\n');
});

test('a round Card with no Pre-fix exits 3', async () => {
  assert.deepEqual(await run(phase(fix('S07', 1, null)), 'status', 'calc', 'P04'), {
    code: 3,
    out: 'Review round stopped: round 1 has no Pre-fix\n',
    err: '',
  });
});

test('a missing phase file exits 3 and names the path', async () => {
  assert.deepEqual(await run({}, 'status', 'calc', 'P09'), {
    code: 3,
    out: 'Review round stopped: missing .workflow/plans/calc/phase-09.md\n',
    err: '',
  });
});

test('a multi-digit phase reads the file named by its digits', async () => {
  assert.equal((await run(phase(base, 'my-app2', '100'), 'status', 'my-app2', 'P100')).out, 'Review: sweep\n');
});

test('bad arguments exit 2 with the usage line on stderr only', async () => {
  const ok = phase(base);
  const bad = [
    [],
    ['status'],
    ['status', 'calc'],
    ['status', 'calc', 'P04', 'extra'],
    ['status', 'calc', 'P1'],
    ['status', 'calc', 'p04'],
    ['status', 'calc', 'P04x'],
    ['status', 'calc', 'xP04'],
    ['status', 'xP04'.slice(1), 'P04'.concat('\n')],
    ['status', 'Calc', 'P04'],
    ['status', '-calc', 'P04'],
    ['status', 'ca_lc', 'P04'],
    ['status', 'calc!', 'P04'],
    ['status', '', 'P04'],
    ['status', 'calc', ''],
    ['open', 'calc', 'P04'],
    ['open', 'calc', 'P04', '0'],
    ['open', 'calc', 'P04', '01'],
    ['open', 'calc', 'P04', '-1'],
    ['open', 'calc', 'P04', '1.5'],
    ['open', 'calc', 'P04', 'x'],
    ['open', 'calc', 'P04', '2x'],
    ['open', 'calc', 'P04', ''],
    ['open', 'calc', 'P04', '2', 'extra'],
    ['open', 'calc', 'P1', '2'],
    ['open', 'Calc', 'P04', '2'],
    ['bogus', 'calc', 'P04'],
    ['bogus', 'calc', 'P04', '2'],
  ];
  for (const args of bad) {
    const r = await run(ok, ...args);
    assert.deepEqual(r, { code: 2, out: '', err: USAGE }, JSON.stringify(args));
  }
});

test('valid boundary arguments are accepted', async () => {
  const ok = phase(base, 'a', '04');
  assert.equal((await run(ok, 'status', 'a', 'P04')).code, 0);
  assert.equal((await run(phase(base, '0-9', '04'), 'status', '0-9', 'P04')).code, 0);
  assert.equal((await run(phase(base, 'calc', '12345'), 'status', 'calc', 'P12345')).code, 0);
  assert.equal((await run(ok, 'open', 'a', 'P04', '10')).code, 0);
  assert.equal((await run(ok, 'open', 'a', 'P04', '9')).code, 0);
});

test('imported as a library, the command line does not run and exitCode stays undefined', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rr-cli-'));
  try {
    for (const argv1 of [join(dir, 'other-script.mjs'), null]) {
      const before = process.exitCode;
      const saved = { out: process.stdout.write, err: process.stderr.write, argv: process.argv };
      const out = [];
      try {
        process.stdout.write = (c) => (out.push(String(c)), true);
        process.stderr.write = (c) => (out.push(String(c)), true);
        process.argv = argv1 === null ? [process.execPath] : [process.execPath, argv1, 'bogus'];
        await import(`${SCRIPT_URL}?lib=${++runs}`);
      } finally {
        process.stdout.write = saved.out;
        process.stderr.write = saved.err;
        process.argv = saved.argv;
      }
      assert.deepEqual(out, []);
      assert.equal(process.exitCode, before);
      assert.equal(process.exitCode, undefined);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an unexpected error is reported on stderr with exit 1', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rr-cli-'));
  const saved = { out: process.stdout.write, err: process.stderr.write, argv: process.argv, cwd: process.cwd() };
  const out = [];
  const err = [];
  let first = true;
  try {
    mkdirSync(join(dir, '.workflow/plans/calc'), { recursive: true });
    writeFileSync(join(dir, '.workflow/plans/calc/phase-04.md'), base);
    process.stdout.write = (chunk) => {
      if (first) {
        first = false;
        throw new Error('disk full');
      }
      out.push(String(chunk));
      return true;
    };
    process.stderr.write = (chunk) => (err.push(String(chunk)), true);
    process.argv = [process.execPath, SCRIPT_PATH, 'status', 'calc', 'P04'];
    process.exitCode = undefined;
    process.chdir(dir);
    await import(`${SCRIPT_URL}?run=${++runs}`);
    assert.equal(process.exitCode, 1);
    assert.deepEqual(err, ['disk full\n']);
    assert.deepEqual(out, []);
  } finally {
    process.stdout.write = saved.out;
    process.stderr.write = saved.err;
    process.argv = saved.argv;
    process.exitCode = undefined;
    process.chdir(saved.cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});
