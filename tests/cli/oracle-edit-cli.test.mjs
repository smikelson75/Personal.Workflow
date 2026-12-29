import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs, { appendFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_URL = new URL('../../core/skills/pull-work/scripts/oracle-edit.mjs', import.meta.url).href;
const SCRIPT_PATH = fileURLToPath(SCRIPT_URL);
const USAGE = [
  'usage: node oracle-edit.mjs check <slug> <SNN>\n',
  'usage: node oracle-edit.mjs retry <slug> <SNN> [--miss "<text>"]...\n',
].join('');
const PLAN_DIR = '.workflow/plans/calc';
const A = 'tests/acceptance/a.test.mjs';
const B = 'tests/acceptance/b.test.mjs';
const ASSERT = '  - assert: `^\\s*assert`';

let runs = 0;

// Runs the command line in-process from `cwd`; a cache-busting query makes every import execute the direct-run guard.
// Every global is restored before the caller asserts.
async function runCli(args, cwd) {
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
    process.argv = [process.execPath, SCRIPT_PATH, ...args];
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

async function inDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'oe-cli-'));
  const write = (rel, content) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  };
  try {
    await fn({ dir, write, check: (id = 'S01') => runCli(['check', 'calc', id], dir) });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const card = ({ id = 'S01', kind = 'test-fix', scope = 'fixture', adds, paths = [A] } = {}) =>
  [
    `## ${id} - Card`,
    '',
    `- **Kind:** ${kind}`,
    `- **Scope:** ${scope}`,
    ...(adds ? [`- **Adds:** ${adds}`] : []),
    ...(paths.length > 0 ? [`- **Acceptance tests:** ${paths.map((p) => `\`${p}\``).join(', ')}`] : []),
    '',
  ].join('\n');

const phase = (cards = [card()], header = [ASSERT]) => ['# P04', '', ...header, '', ...cards].join('\n');

const planLines = ({ lane, locked, oracle = '- Oracle: `tests/acceptance`' }) =>
  [
    '# Plan',
    '',
    ...(lane ? [`- Lane: ${lane}`] : []),
    ...(locked ? [`- Tests locked: \`${locked}\``] : []),
    oracle,
    '',
  ].join('\n');

const BASE_FILES = {
  'README.md': 'calc\n',
  [A]: 'const x = 1;\nassert.ok(x);\n',
  [B]: 'const y = 1;\n',
};

// A git repository with the base files committed, then the plan and phase committed on top.
// `plan` is the plan text, or a function of the base commit.
async function inRepo(
  { phaseText = phase(), plan = (sha) => planLines({ lane: 'standard', locked: sha }), files = {} },
  fn,
) {
  await inDir(async (box) => {
    const git = (...args) =>
      execFileSync('git', args, { cwd: box.dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const commit = () => {
      git('add', '-A');
      git('commit', '-q', '--allow-empty', '-m', 'c');
      return git('rev-parse', 'HEAD').trim();
    };
    git('init', '-q');
    appendFileSync(
      join(box.dir, '.git/config'),
      '[user]\n\tname = unit\n\temail = unit@example.invalid\n[core]\n\tautocrlf = false\n[commit]\n\tgpgsign = false\n',
    );
    for (const [rel, content] of Object.entries({ ...BASE_FILES, ...files })) box.write(rel, content);
    const sha = commit();
    box.write(`${PLAN_DIR}/plan.md`, typeof plan === 'function' ? plan(sha) : plan);
    box.write(`${PLAN_DIR}/phase-04.md`, phaseText);
    commit();
    await fn({ ...box, git, commit, sha });
  });
}

const pass = (scope = 'fixture') => ({ code: 0, out: `Oracle edit check: pass (${scope})\n`, err: '' });
const fail = (...misses) => ({ code: 1, out: misses.map((m) => `Oracle edit check: fail - ${m}\n`).join(''), err: '' });
const stop = (reason) => ({ code: 3, out: `Oracle edit stopped: ${reason}\n`, err: '' });

test('importing the library does not run the command line', async () => {
  await import(SCRIPT_URL);
  assert.equal(process.exitCode, undefined);
});

test('wrong arguments print usage and exit 2', async () => {
  const bad = [
    [],
    ['check', 'calc'],
    ['check', 'calc', 'S01', 'more'],
    ['run', 'calc', 'S01'],
    ['check', 'calc', 'S1'],
    ['check', 'calc', 'xS01'],
    ['check', 'calc', 'S01x'],
    ['check', 'calc', 'Sab'],
    ['retry', 'calc'],
    ['retry', 'calc', 'S1'],
    ['retry', 'calc', 'S01', '--miss'],
    ['retry', 'calc', 'S01', '--miss', '  '],
    ['retry', 'calc', 'S01', '--other', 'x'],
    ['retry', 'calc', 'S01', '--miss', 'x', 'y'],
  ];
  await inDir(async ({ dir }) => {
    for (const args of bad) assert.deepEqual(await runCli(args, dir), { code: 2, out: '', err: USAGE }, args.join(' '));
  });
});

test('a missing plan, phase file, or Card stops with exit 3', async () => {
  await inDir(async ({ write, check }) => {
    assert.deepEqual(await check(), stop(`missing ${PLAN_DIR}/plan.md`));
    write(`${PLAN_DIR}/plan.md`, planLines({ lane: 'standard' }));
    assert.deepEqual(await check(), stop('no phase file'));
    write(`${PLAN_DIR}/phase-04.md`, phase());
    assert.deepEqual(await check('S09'), stop('no Card S09'));
  });
});

test('only a fixture or regression test-fix Card is checked', async () => {
  const cards = [card({ id: 'S01', kind: 'build' }), card({ id: 'S02', scope: 'assertion' })];
  await inDir(async ({ write, check }) => {
    write(`${PLAN_DIR}/plan.md`, planLines({ lane: 'standard' }));
    write(`${PLAN_DIR}/phase-04.md`, phase(cards));
    for (const id of ['S01', 'S02']) {
      assert.deepEqual(await check(id), stop(`${id} is not a fixture, regression, or call test-fix Card`));
    }
  });
});

test('a plan without an Oracle line of its own stops', async () => {
  await inDir(async ({ write, check }) => {
    write(`${PLAN_DIR}/phase-04.md`, phase());
    for (const oracle of ['', '- Note: see - Oracle: `tests/acceptance`']) {
      write(`${PLAN_DIR}/plan.md`, planLines({ lane: 'standard', oracle }));
      assert.deepEqual(await check(), stop('no Oracle line'), oracle);
    }
  });
});

test('the latest phase file is read, and look-alike names are ignored', async () => {
  await inDir(async ({ write, check }) => {
    write(`${PLAN_DIR}/plan.md`, planLines({ lane: 'standard' }));
    for (const name of ['phase-01.md', 'phase-02.md', 'xphase-99.md', 'phase-99.md.bak']) {
      write(`${PLAN_DIR}/${name}`, phase([card({ id: 'S02' })]));
    }
    write(`${PLAN_DIR}/phase-10.md`, phase([card({ kind: 'build' })]));
    assert.deepEqual(await check(), stop('S01 is not a fixture, regression, or call test-fix Card'));
  });
});

test('the latest phase file is read whatever order the folder lists its files in', async (t) => {
  await inDir(async ({ write, check }) => {
    write(`${PLAN_DIR}/plan.md`, planLines({ lane: 'standard' }));
    write(`${PLAN_DIR}/phase-01.md`, phase([card({ id: 'S02' })]));
    write(`${PLAN_DIR}/phase-02.md`, phase([card({ kind: 'build' })]));
    const list = fs.readdirSync;
    t.mock.method(fs, 'readdirSync', (...args) => list(...args).reverse());
    syncBuiltinESMExports();
    try {
      assert.deepEqual(await check(), stop('S01 is not a fixture, regression, or call test-fix Card'));
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
    }
  });
});

test('a fixture Card without an assert line in the phase header is an error, not a pass', async () => {
  const headers = {
    none: [],
    indented: [`  ${ASSERT}`],
    prefixed: [`- **Note:**${ASSERT}`],
    trailing: [`${ASSERT} and more`],
  };
  const assertInCard = `${card()}${ASSERT}\n`;
  await inDir(async ({ write, check }) => {
    write(`${PLAN_DIR}/plan.md`, planLines({ lane: 'standard' }));
    const texts = [
      ...Object.entries(headers).map(([k, h]) => [k, phase([card()], h)]),
      ['card', phase([assertInCard], [])],
    ];
    for (const [name, text] of texts) {
      write(`${PLAN_DIR}/phase-04.md`, text);
      const { code, out, err } = await check();
      assert.deepEqual({ code, out }, { code: 1, out: '' }, name);
      assert.match(err, /assert/, name);
    }
  });
});

test('a fixture edit passes until an assert line changes', async () => {
  const header = ['- **Outcome:** continues ## S01 work', `${ASSERT}  `];
  await inRepo({ phaseText: phase([card()], header) }, async ({ write, check }) => {
    write(A, 'const x = 2;\nassert.ok(x);\n');
    assert.deepEqual(await check(), pass());
    write(A, 'const x = 2;\nassert.equal(x, 2);\n');
    assert.deepEqual(await check(), fail(`${A}:2 assert line changed`, `${A}:2 assert line changed`));
  });
});

test('untracked files are read line by line, with or without a final newline', async () => {
  const paths = ['tests/acceptance/new'];
  await inRepo({ phaseText: phase([card({ paths })], ['  - assert: `.*`']) }, async ({ write, check }) => {
    write('tests/acceptance/new/a.txt', 'one\ntwo\n\n');
    write('tests/acceptance/new/b.txt', 'one\ntwo');
    const expected = ['a.txt:1', 'a.txt:2', 'a.txt:3', 'b.txt:1', 'b.txt:2'];
    assert.deepEqual(await check(), fail(...expected.map((at) => `tests/acceptance/new/${at} assert line changed`)));
  });
});

test('a regression edit passes with a new case for every Adds ID and no assert line', async () => {
  const added = 'tests/acceptance/r.test.mjs';
  const cards = [card({ scope: 'regression', adds: 'R147-01, Q-no-loss', paths: [added] })];
  await inRepo({ phaseText: phase(cards, []) }, async ({ write, check }) => {
    write(added, "test('[R147-01] a');\ntest('[Q-no-loss] b');\n");
    assert.deepEqual(await check(), pass('regression'));
  });
});

test('a regression edit reports outside changes, removed lines, stray tags, and missing cases', async () => {
  const added = 'tests/acceptance/r.test.mjs';
  const cards = [card({ scope: 'regression', adds: 'R1-01', paths: [A, added] })];
  const files = { '.gitignore': '*.log\n' };
  await inRepo({ phaseText: phase(cards), files }, async ({ write, check }) => {
    write(A, 'const x = 1;\n');
    write(B, 'const y = 2;\n');
    write('tests/acceptance/c.test.mjs', 'new\n');
    write('tests/acceptance/debug.log', 'ignored\n');
    write('README.md', 'outside the Oracle\n');
    write(added, "// new\ntest('[R9-09] a');\n");
    assert.deepEqual(
      await check(),
      fail(
        `${A}:2 locked line removed or changed`,
        `${B} outside the Card's Acceptance tests`,
        "tests/acceptance/c.test.mjs outside the Card's Acceptance tests",
        `${added}:2 new case tag R9-09 is not in Adds`,
        'R1-01 has no new case',
      ),
    );
  });
});

test('a regression edit with two nearby added cases passes under a local diff.interHunkContext', async () => {
  const cards = [card({ scope: 'regression', adds: 'R1-01, R1-02', paths: [A] })];
  await inRepo({ phaseText: phase(cards, []) }, async ({ write, git, check }) => {
    git('config', 'diff.interHunkContext', '1');
    write(A, "const x = 1;\ntest('[R1-01] a');\nassert.ok(x);\ntest('[R1-02] b');\n");
    assert.deepEqual(await check(), pass('regression'));
  });
});

test('a Card with no Acceptance tests diffs no file', async () => {
  const cards = [card({ scope: 'regression', adds: 'R1-01', paths: [] })];
  await inRepo({ phaseText: phase(cards) }, async ({ write, check }) => {
    write('README.md', 'changed\n');
    assert.deepEqual(await check(), fail('R1-01 has no new case'));
  });
});

const seen = fail(`${A}:2 assert line changed`);

// An assert line is removed in a commit made after the lock; only the locked base still sees it.
test('the lane and the lock line decide which commit the edit is compared with', async () => {
  await inRepo({}, async ({ write, commit, check, sha }) => {
    write(A, 'const x = 1;\n');
    commit();
    const standard = planLines({ lane: 'standard', locked: sha });
    const unlocked = planLines({ lane: 'standard' });
    const plans = [
      [standard, seen],
      [planLines({ locked: sha }), seen],
      [`- Note: not - Lane: small\n${standard}`, seen],
      [planLines({ lane: 'small', locked: sha }), pass()],
      [unlocked, pass()],
      [`${unlocked}- Note: not - Tests locked: \`${sha}\`\n`, pass()],
    ];
    for (const [plan, expected] of plans) {
      write(`${PLAN_DIR}/plan.md`, plan);
      assert.deepEqual(await check(), expected, plan);
    }
  });
});

test('a git failure exits 1 and reports the reason git gave', async () => {
  await inRepo({ plan: planLines({ lane: 'standard', locked: '0123456789abcdef' }) }, async ({ check }) => {
    const result = await check();
    assert.equal(result.code, 1);
    assert.equal(result.out, '');
    assert.match(result.err, /fatal: /);
  });
});

const callCard = (paths) =>
  `${card({ scope: 'call', paths })}- **Changed calls:**\n  - src/x.mjs: $sum(a) -> $sum({ a })\n`;

test('a call Card without an assert line in the phase header is an error, not a pass', async () => {
  await inDir(async ({ write, check }) => {
    write(`${PLAN_DIR}/plan.md`, planLines({ lane: 'standard' }));
    write(`${PLAN_DIR}/phase-04.md`, phase([callCard([A])], []));
    const { code, out, err } = await check();
    assert.deepEqual({ code, out }, { code: 1, out: '' });
    assert.match(err, /assert/);
  });
});

test('a call edit reads the name at the base and in the working tree, and a deleted file has no new text', async () => {
  const files = { [A]: 'const x = $sum(1);\n', [B]: 'const y = $sums(1);\n' };
  await inRepo({ phaseText: phase([callCard([A, B])]), files }, async ({ dir, write, check }) => {
    rmSync(join(dir, A));
    assert.deepEqual(await check(), pass('call'));
    write(A, 'const x = 1;\n');
    write(B, 'const y = $sums(2);\n');
    assert.deepEqual(await check(), fail(`${B} calls no changed function`));
  });
});

test('a staged file that the base lacks is read as empty there', async () => {
  const added = 'tests/acceptance/s.test.mjs';
  await inRepo({ phaseText: phase([callCard([added])]) }, async ({ write, git, check }) => {
    write(added, 'const x = 1;\n');
    git('add', added);
    assert.deepEqual(await check(), fail(`${added} calls no changed function`));
  });
});

test('every scope matches a Card path in any letter case when core.ignorecase is true', async () => {
  const cards = [card({ paths: ['tests/Acceptance'] })];
  await inRepo({ phaseText: phase(cards) }, async ({ write, git, check }) => {
    write(A, 'const x = 1;\nassert.ok(!x);\n');
    git('config', 'core.ignorecase', 'true');
    assert.deepEqual(await check(), fail(`${A}:2 assert line changed`, `${A}:2 assert line changed`));
  });
});

test('retry reads removed assert lines of locked files outside the Card paths and writes nothing', async () => {
  const cards = [card({ paths: [B] })];
  await inRepo({ phaseText: phase(cards) }, async ({ dir, write, git }) => {
    const retry = (...rest) => runCli(['retry', 'calc', 'S01', ...rest], dir);
    assert.deepEqual(await retry(), { code: 3, out: 'Oracle edit stopped: no miss for S01\n', err: '' });
    write(A, 'const x = 1;\n');
    const status = git('status', '--porcelain');
    assert.deepEqual(await retry('--miss', 'lint: x'), {
      code: 1,
      out: `Retry: none - locked assertion line changed: ${A}:2\n`,
      err: '',
    });
    assert.equal(git('status', '--porcelain'), status);
  });
});
