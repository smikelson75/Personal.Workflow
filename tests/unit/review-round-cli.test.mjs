import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCards, roundState } from '../../.github/skills/pull-work/scripts/review-round.mjs';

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

test('parseCards ignores lines that are not Card headings', () => {
  const text = [
    '### S01 - Deep',
    ' ## S02 - Indented',
    'x ## S03 - Prefixed',
    '## S04 -NoSpace',
    '## SX - Letters',
    '## S - NoDigits',
    '## S05 - Real',
    'a',
    'b',
    '',
    'c',
  ].join('\n');
  const cards = parseCards(text);
  assert.deepEqual(cards, [{ id: 'S05', title: 'Real', body: 'a\nb\n\nc' }]);
});

test('a heading is a whole line: a title cut short by a line separator is not a Card', () => {
  assert.deepEqual(parseCards('## S01 - T\u2028x'), []);
  assert.deepEqual(parseCards('## S01 - T\ru'), []);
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

test('parseCards takes the whole rest of the title and handles CRLF', () => {
  const cards = parseCards('## S10 - A - B\r\nx\r\n## S11 - \r\n');
  assert.deepEqual(cards.map((c) => [c.id, c.title]), [['S10', 'A - B'], ['S11', '']]);
  assert.equal(cards[0].body, 'x');
  assert.equal(cards[1].body, '');
});

test('parseCards body of a first line has no leading newline', () => {
  assert.equal(parseCards('## S01 - T\nfirst\nsecond')[0].body, 'first\nsecond');
});

test('roundState title matching is anchored', () => {
  assert.deepEqual(roundState('## S01 - See Review round 1 fix: x\n- **Pre-fix:** abc\n'), { round: 0, preFix: null });
  assert.deepEqual(roundState('## S01 - Review round 1 fix:x\n- **Pre-fix:** abc\n'), { round: 0, preFix: null });
  assert.deepEqual(roundState('## S01 - Review round x fix: y\n- **Pre-fix:** abc\n'), { round: 0, preFix: null });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Our Review stopped: x\n`), { round: 1, preFix: 'a1' });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Review stopped:x\n`), { round: 1, preFix: 'a1' });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Review stalled after 4 fix rounds\n`), { round: 1, preFix: 'a1' });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Review stalled after 5 fix rounds - 2 remain\n`), { round: 0, preFix: null });
});

test('roundState picks the highest round, not the last or first', () => {
  const text = [fix('S01', 3, 'c3'), fix('S02', 10, 'j10'), fix('S03', 2, 'b2')].join('\n');
  assert.deepEqual(roundState(text), { round: 10, preFix: 'j10' });
});

test('roundState Pre-fix line shape', () => {
  const st = (line) => roundState(`## S01 - Review round 1 fix: x\n\n${line}\n`);
  assert.equal(st('- **Pre-fix:** `abc123`').preFix, 'abc123');
  assert.equal(st('- **Pre-fix:**   abc123   ').preFix, 'abc123');
  assert.equal(st('- **Pre-fix:**abc123').preFix, 'abc123');
  assert.throws(() => st('- **Pre-fix:** abc 123'), /round 1 has no Pre-fix/);
  assert.throws(() => st('- **Pre-fix:** '), /round 1 has no Pre-fix/);
  assert.throws(() => st('  - **Pre-fix:** abc'), /round 1 has no Pre-fix/);
  assert.throws(() => st('x - **Pre-fix:** abc'), /round 1 has no Pre-fix/);
  assert.throws(() => st('- **Pre-fix:** abc.'.replace('abc.', 'a b')), /round 1 has no Pre-fix/);
});

test('roundState finds the Pre-fix on any line of the body, CRLF included', () => {
  const text = '## S01 - Review round 2 fix: x\r\n\r\n- **Goal:** g\r\n- **Pre-fix:** deadbee\r\n- **Tier:** t\r\n';
  assert.deepEqual(roundState(text), { round: 2, preFix: 'deadbee' });
});

test('roundState uses only the first Card of the highest round for Pre-fix', () => {
  const text = `${fix('S01', 2, null)}\n${fix('S02', 2, 'zzz')}`;
  assert.throws(() => roundState(text), /round 2 has no Pre-fix/);
});
