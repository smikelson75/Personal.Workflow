import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';
const SOURCE = 'src/total.mjs';
const UNIT = 'tests/unit/total.test.mjs';
const UNIT_SUITE = 'node --test "tests/unit/*.test.mjs"';
const OVER_SUBJECT = 'Commit: docs(calc): record P04 mutation round';

// 45 lines, one export each; `changed` lines differ from the text on main.
function sourceText(prefix, changed = []) {
  const lines = [];
  for (let n = 1; n <= 45; n += 1) {
    lines.push(`export const ${prefix}${n} = ${changed.includes(n) ? `${n} + 100` : n};`);
  }
  return `${lines.join('\n')}\n`;
}

const survivor = (line) => ({
  id: `${SOURCE}:${line}:1:Arithmetic`,
  file: SOURCE,
  line,
  mutator: 'Arithmetic',
  status: 'survived',
  diff: `${line} - 1`,
});

function gateResult({ files = [SOURCE], survivors = [], killed = 40, timeout = 0 } = {}) {
  return {
    files,
    unitSuites: files.length === 0 ? [] : [UNIT],
    counts: { killed, timeout, survived: survivors.length, noCoverage: 0 },
    survivors,
    cause: null,
  };
}

function planText(baseSha) {
  return [
    '# calc plan',
    '',
    '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
    '- Lane: standard',
    '- Next: gate P04',
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/calc`',
    `- Phase base: \`${baseSha}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P04 slices',
    '',
    '| ID | Title | Status |',
    '| --- | --- | --- |',
    '| S01 | First slice | completed |',
    '| S02 | Second slice | completed |',
    '',
  ].join('\n');
}

function phaseText(baseSha, mutation) {
  const card = (id, title, files) => [
    `## ${id} - ${title}`,
    '',
    '- **Kind:** build',
    `- **Goal:** ${title}`,
    '- **Depends on:** none',
    '- **Tier:** senior',
    '- **Review:** none',
    `- **Files:** edit \`${files}\``,
    `- **Done when:** \`${UNIT_SUITE}\` exits 0`,
    '',
  ];
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R3',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: test title starts with the scenario ID',
    '  - count: `pass`',
    '  - assert: `assert`',
    '- **Gate:**',
    `  - suite: \`${UNIT_SUITE}\``,
    '  - traceability: `node trace.mjs R3`',
    `  - lock: \`git diff --exit-code ${baseSha} -- tests/calc\``,
    `  - mutation: ${mutation}`,
    '',
    ...card('S01', 'First slice', SOURCE),
    ...card('S02', 'Second slice', UNIT),
  ].join('\n');
}

// `calc` P04 on `workflow/calc-p04`. `sources` maps a path to its [text on main, text on the branch].
// The canned gate result and the gate's run log stay outside the repository.
function fixture({
  status = 0,
  result = gateResult(),
  sources = { [SOURCE]: [sourceText('v'), sourceText('v', [10, 11, 12, 13, 14])] },
  config = { addon: 'fake-mut' },
  mutation = 'fake-mut (fake-stack)',
} = {}) {
  const outside = mkdtempSync(join(tmpdir(), 'wfp49s05-'));
  const runs = join(outside, 'gate-runs.log');
  const state = join(outside, 'gate-state.json');
  const log = join(outside, 'native.log');
  writeFileSync(log, 'native log line\n');
  writeFileSync(state, JSON.stringify({ status, result: { ...result, log } }));

  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  const read = (rel) => readFileSync(join(repo.dir, rel), 'utf8');

  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('.workflow/language.md', '# Language\n');
  repo.write('mutation.workflow.json', `${JSON.stringify(config)}\n`);
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { appendFileSync, readFileSync } from 'node:fs';",
      `appendFileSync(${JSON.stringify(runs)}, \`\${JSON.stringify(process.argv.slice(2))}\\n\`);`,
      `const state = JSON.parse(readFileSync(${JSON.stringify(state)}, 'utf8'));`,
      'console.log(JSON.stringify(state.result));',
      'process.exitCode = state.status;',
      '',
    ].join('\n'),
  );
  for (const [path, [before]] of Object.entries(sources)) repo.write(path, before);
  repo.write(UNIT, "import { test } from 'node:test';\n\ntest('totals', () => {});\n");
  repo.write('tests/calc/sum.test.mjs', "import { test } from 'node:test';\n\ntest('sum', () => {});\n");
  const baseSha = repo.commit('base');
  git('switch', '-q', '-c', 'workflow/calc-p04');
  repo.write(PLAN, planText(baseSha));
  repo.write(PHASE, phaseText(baseSha, mutation));
  repo.commit('docs(calc): start P04');
  for (const [path, [, after]] of Object.entries(sources)) repo.write(path, after);
  repo.commit('feat(calc): change totals');

  return {
    log,
    read,
    git,
    append: (rel, text) => appendFileSync(join(repo.dir, rel), text),
    exists: (rel) => existsSync(join(repo.dir, rel)),
    gateRuns: () => (existsSync(runs) ? readFileSync(runs, 'utf8').split('\n').filter(Boolean).length : 0),
    run(...args) {
      const env = { ...process.env };
      delete env.WORKFLOW_HOME;
      delete env.NODE_OPTIONS;
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      const lines = res.stdout.split(/\r?\n/).filter((line) => line !== '');
      return { status: res.status, stdout: res.stdout, stderr: res.stderr, lines };
    },
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

// The lines of one Card of the phase file, or null.
function cardLines(text, id) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  if (start === -1) return null;
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines.slice(start, end === -1 ? lines.length : end);
}

// The survivor ids under the Card's `Targets`.
function targetIds(card) {
  const start = card.findIndex((line) => line.startsWith('- **Targets:**'));
  assert.notEqual(start, -1, 'the Card has no Targets line');
  const ids = [];
  for (let i = start + 1; i < card.length && /^\s+- /.test(card[i]); i += 1) {
    ids.push(/`([^`]+)`/.exec(card[i])[1]);
  }
  return ids;
}

const mutationLines = (lines) => lines.filter((line) => line.startsWith('Mutation: '));

function openRound(fx) {
  const res = fx.run('open', 'calc', 'P04');
  assert.equal(res.status, 3, `open: ${res.stdout}${res.stderr}`);
  assert.equal(res.lines.at(-1), 'Dispatch: S03');
  return res;
}

// Two targets on changed lines and one survivor on an unchanged line, 40 kills, and no `killedLines`.
const twoTargets = () => ({ status: 2, result: gateResult({ survivors: [survivor(11), survivor(12), survivor(40)] }) });

// What a round that is over leaves behind, for the fixture of `twoTargets`.
function assertRoundOver(fx, res, reason) {
  assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
  assert.equal(res.lines[0], `Mutation round over: ${reason}`);
  assert.equal(res.lines.at(-1), OVER_SUBJECT);
  assert.deepEqual(mutationLines(res.lines), [
    'Mutation: fake-mut - 1 files, 40 killed, 2 unproven survivors, score at most 95.2% on changed lines',
  ]);
  assert.ok(res.lines.includes('Mutation fix round: closed 0 of 2 survivors, 0 equivalents'), res.stdout);
  assert.equal(fx.git('status', '--porcelain', '--', SOURCE, 'tests/unit'), '');
  assert.match(fx.read(PLAN), /^\|\s*S03\s*\|.*\|\s*completed\s*\|\s*$/m);
  assert.match(fx.read(PLAN), /^- Next: gate P04\r?$/m);
  assert.equal(cardLines(fx.read(PHASE), 'S04'), null);
}

test('[R205-01] open targets only the survivor on a changed line', () => {
  const fx = fixture({ status: 2, result: gateResult({ survivors: [survivor(12), survivor(40)] }) });
  try {
    openRound(fx);
    assert.equal(fx.gateRuns(), 1);
    assert.deepEqual(targetIds(cardLines(fx.read(PHASE), 'S03')), [survivor(12).id]);
  } finally {
    fx.cleanup();
  }
});

test('[R205-02] survivors on unchanged lines only open no round and score 100.0%', () => {
  const fx = fixture({ status: 2, result: gateResult({ survivors: [survivor(3), survivor(40)] }) });
  try {
    const planBefore = fx.read(PLAN);
    const phaseBefore = fx.read(PHASE);

    const res = fx.run('open', 'calc', 'P04');

    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(mutationLines(res.lines), [
      'Mutation: fake-mut - 1 files, 40 killed, 0 unproven survivors, score 100.0% on changed lines',
    ]);
    assert.equal(fx.read(PLAN), planBefore);
    assert.equal(fx.read(PHASE), phaseBefore);
  } finally {
    fx.cleanup();
  }
});

test('[R127-33] open on a clean gate result prints exactly the Mutation and log lines', () => {
  const files = [SOURCE, 'src/sum.mjs', 'src/avg.mjs'];
  const sources = Object.fromEntries(
    files.map((path) => [path, [sourceText('v'), sourceText('v', [10, 11, 12, 13, 14])]]),
  );
  const fx = fixture({ sources, result: gateResult({ files, killed: 41, timeout: 1 }) });
  try {
    const res = fx.run('open', 'calc', 'P04');

    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(res.lines, [
      'Mutation: fake-mut - 3 files, 41 killed, 0 unproven survivors, score 100.0% on changed lines',
      `Mutation log: ${fx.log}`,
    ]);
  } finally {
    fx.cleanup();
  }
});

test('[R205-03] deleted lines, no files, and a mutation none header each print their own line', () => {
  const full = sourceText('v');
  const shortened = full
    .split('\n')
    .filter((_, index) => index < 9 || index > 13)
    .join('\n');
  const cases = [
    {
      name: 'only deleted lines',
      options: { sources: { [SOURCE]: [full, shortened] } },
      line: 'Mutation: fake-mut - 1 files, nothing to score on changed lines',
      runs: 1,
    },
    {
      name: 'no files',
      options: { result: gateResult({ files: [], killed: 0 }) },
      line: 'Mutation: fake-mut - nothing to mutate',
      runs: 1,
    },
    { name: 'mutation none', options: { mutation: 'none' }, line: 'Mutation: none', runs: 0 },
  ];
  for (const { name, options, line, runs } of cases) {
    const fx = fixture(options);
    try {
      const res = fx.run('open', 'calc', 'P04');

      assert.equal(res.status, 0, `${name}: ${res.stdout}${res.stderr}`);
      assert.deepEqual(mutationLines(res.lines), [line], name);
      assert.equal(fx.gateRuns(), runs, name);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R128-28] check after a unit-suite-only edit asks for Review and runs no gate script', () => {
  const fx = fixture(twoTargets());
  try {
    openRound(fx);
    fx.append(UNIT, "\ntest('total of none', () => {});\n");

    const res = fx.run('check', 'calc', 'P04');

    assert.equal(res.status, 4, `${res.stdout}${res.stderr}`);
    assert.ok(res.lines.includes('Review: S03'), res.stdout);
    assert.equal(fx.gateRuns(), 1);
  } finally {
    fx.cleanup();
  }
});

test('[R128-29] check after a production edit reverts the round and ends the step', () => {
  const fx = fixture(twoTargets());
  try {
    openRound(fx);
    fx.append(UNIT, "\ntest('total of none', () => {});\n");
    fx.append(SOURCE, 'export const extra = 1;\n');

    const res = fx.run('check', 'calc', 'P04');

    assertRoundOver(fx, res, `changed ${SOURCE} outside unitSuites`);
    assert.equal(fx.gateRuns(), 1);
  } finally {
    fx.cleanup();
  }
});

test('[R128-30] fail ends the step, and a second open repeats the line without a gate run', () => {
  const fx = fixture(twoTargets());
  try {
    openRound(fx);
    fx.append(UNIT, "\ntest('total of none', () => {});\n");

    const failed = fx.run('fail', 'calc', 'P04', '--reason', 'no verdict');
    assertRoundOver(fx, failed, 'no verdict');
    assert.equal(fx.gateRuns(), 1);

    const again = fx.run('open', 'calc', 'P04');

    assert.equal(again.status, 0, `${again.stdout}${again.stderr}`);
    assert.deepEqual(mutationLines(again.lines), mutationLines(failed.lines));
    assert.equal(fx.gateRuns(), 1);
    assert.equal(cardLines(fx.read(PHASE), 'S04'), null);
  } finally {
    fx.cleanup();
  }
});

test('[R129-17] check with no test change and no claim ends the round without Review', () => {
  const fx = fixture(twoTargets());
  try {
    openRound(fx);

    const res = fx.run('check', 'calc', 'P04');

    assertRoundOver(fx, res, 'no test change and no claim');
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Review:')),
      [],
    );
    assert.equal(fx.gateRuns(), 1);
  } finally {
    fx.cleanup();
  }
});

test('[R126-23] a waiverCap of 0 has no effect on open, and the cap verb is a usage error', () => {
  const fx = fixture({
    status: 2,
    result: gateResult({ survivors: [survivor(12)] }),
    config: { addon: 'fake-mut', waiverCap: 0 },
  });
  try {
    openRound(fx);

    const res = fx.run('cap', 'calc', 'P04', 'approve');

    assert.equal(res.status, 2, `${res.stdout}${res.stderr}`);
    assert.match(res.stderr, /^usage: node mutation-round\.mjs /);
  } finally {
    fx.cleanup();
  }
});

// Sets up one diff setting in the fixture's own repository, then opens the round on survivor(12).
function assertTargetsLine12(configure, options = {}) {
  const fx = fixture({ status: 2, result: gateResult({ survivors: [survivor(12)] }), ...options });
  try {
    configure(fx);
    assert.equal(fx.git('status', '--porcelain'), '', 'fixture: the setting changes no file');

    openRound(fx);
    assert.deepEqual(targetIds(cardLines(fx.read(PHASE), 'S03')), [survivor(12).id]);
  } finally {
    fx.cleanup();
  }
}

test('[R205-04] open reads the changed lines under a diff.dstPrefix setting', () => {
  assertTargetsLine12((fx) => fx.git('config', 'diff.dstPrefix', 'new/'));
});

test('[R205-05] open reads the changed lines of a file with the -diff attribute', () => {
  assertTargetsLine12((fx) => fx.append('.git/info/attributes', '*.mjs -diff\n'));
});

test('[R205-06] open reads the changed lines of a file with a textconv driver', () => {
  assertTargetsLine12((fx) => {
    fx.append('.git/info/attributes', '*.mjs diff=up\n');
    fx.git('config', 'diff.up.textconv', 'sort -r');
  });
});

test('[R205-07] open targets no unchanged line under a diff.interHunkContext setting', () => {
  const fx = fixture({
    status: 2,
    result: gateResult({ survivors: [survivor(12), survivor(20)] }),
    sources: { [SOURCE]: [sourceText('v'), sourceText('v', [12, 30])] },
  });
  try {
    fx.git('config', 'diff.interHunkContext', '30');

    openRound(fx);
    assert.deepEqual(targetIds(cardLines(fx.read(PHASE), 'S03')), [survivor(12).id]);
  } finally {
    fx.cleanup();
  }
});

test('[R205-08] open reads the changed lines after a changed 70 MB file', () => {
  const clip = Buffer.alloc(70 * 1024 * 1024);
  const sources = {
    [SOURCE]: [sourceText('v'), sourceText('v', [10, 11, 12, 13, 14])],
    'assets/clip.bin': ['', clip],
  };
  assertTargetsLine12(() => {}, { sources });
});
