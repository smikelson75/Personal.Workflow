// P53 S14: the new unit suite of a mutation fix Card lies outside every `Oracle`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';
const SOURCE = 'src/total.mjs';

// A unit suite that imports src/total.mjs from the folder depth of `path`.
function suiteText(path, title) {
  const up = '../'.repeat(path.split('/').length - 1);
  return [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    `import { total } from '${up}${SOURCE}';`,
    '',
    `test('${title}', () => assert.equal(total([]), 0));`,
    '',
  ].join('\n');
}

const sourceText = (body) => `export function total(items) {\n  return ${body};\n}\n`;

const planText = (slug, oracle, next, baseSha) =>
  [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Lane: standard',
    `- Next: ${next}`,
    `- Tests locked: \`${baseSha}\``,
    `- Oracle: \`${oracle}\``,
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

function phaseText(baseSha, oracle, locked) {
  const card = (id, title) => [
    `## ${id} - ${title}`,
    '',
    '- **Kind:** build',
    `- **Goal:** ${title}`,
    '- **Depends on:** none',
    '- **Tier:** senior',
    '- **Review:** none',
    `- **Files:** edit \`${SOURCE}\``,
    `- **Done when:** \`node --test ${locked}\` exits 0`,
    '',
  ];
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R3',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`; select `--test-name-pattern="<ids>"`',
    '  - tag: test title starts with the scenario ID',
    '  - count: `# pass N`',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    `  - suite: \`node --test "${locked}"\``,
    '  - traceability: `node trace.mjs R3`',
    `  - lock: \`git diff --exit-code ${baseSha} -- ${oracle}\``,
    '  - mutation: acme-mut (acme-stack)',
    '',
    ...card('S01', 'First slice'),
    ...card('S02', 'Second slice'),
  ].join('\n');
}

// The gate script prints a result with one survivor on a changed line of src/total.mjs and exits 2.
function gateScript(unitSuites, log) {
  const result = {
    files: [SOURCE],
    unitSuites,
    counts: { killed: 40, timeout: 0, survived: 1, noCoverage: 0 },
    survivors: [
      { id: `${SOURCE}:2:1:Arithmetic`, file: SOURCE, line: 2, mutator: 'Arithmetic', status: 'survived', diff: '0' },
    ],
    cause: null,
    log,
  };
  return `console.log(${JSON.stringify(JSON.stringify(result))});\nprocess.exitCode = 2;\n`;
}

// `calc` P04 on `workflow/calc-p04` with `Oracle` `oracle` and the locked unit suite `locked`, the only entry of
// `unitSuites`. `sibling` adds the Plan `ledger`, whose `Oracle` is `sibling.oracle` and holds `sibling.suite`.
function setup({ oracle, locked, sibling }) {
  const outside = mkdtempSync(join(tmpdir(), 'wfp53s14-'));
  const log = join(outside, 'native.log');
  writeFileSync(log, 'native log line\n');
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: acme-stack\n');
  repo.write('.workflow/language.md', '# Language\n');
  repo.write('.workflow/specs/calc-spec.md', '# calc\n');
  repo.write('mutation.workflow.json', '{"addon": "acme-mut"}\n');
  repo.write('.github/skills/acme-mut/SKILL.md', '# acme-mut\n\n- **Mutation stack:** acme-stack\n');
  repo.write('.github/skills/acme-mut/scripts/mutation-gate.mjs', gateScript([locked], log));
  repo.write(SOURCE, sourceText('0'));
  repo.write(locked, suiteText(locked, '[R3-02] an empty list totals 0'));
  if (sibling) repo.write(sibling.suite, suiteText(sibling.suite, '[R1-01] an empty ledger totals 0'));
  const baseSha = repo.commit('base');
  git('switch', '-q', '-c', 'workflow/calc-p04');
  repo.write(SOURCE, sourceText('items.reduce((sum, n) => sum + n, 0)'));
  repo.write(PLAN, planText('calc', oracle, 'gate P04', baseSha));
  repo.write(PHASE, phaseText(baseSha, oracle, locked));
  if (sibling) {
    repo.write('.workflow/specs/ledger-spec.md', '# ledger\n');
    repo.write('.workflow/plans/ledger/plan.md', planText('ledger', sibling.oracle, 'done', baseSha));
  }
  repo.commit('feat(calc): change totals');

  return {
    repo,
    read: (rel) => readFileSync(join(repo.dir, rel), 'utf8'),
    exists: (rel) => existsSync(join(repo.dir, rel)),
    run(...args) {
      const env = { ...process.env };
      delete env.WORKFLOW_HOME;
      delete env.NODE_OPTIONS;
      delete env.NODE_TEST_CONTEXT;
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((line) => line !== '');
      return { status: res.status, lines, output: `${res.stdout}${res.stderr}` };
    },
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

// The line of the field `label` of the new fix Card S03.
function fixCardField(phase, label) {
  const all = phase.split(/\r?\n/);
  const start = all.findIndex((line) => line.startsWith('## S03 - '));
  assert.notEqual(start, -1, 'the phase file has no Card S03');
  const line = all.slice(start).find((entry) => entry.startsWith(`- **${label}:**`));
  assert.ok(line !== undefined, `the Card has no ${label} line`);
  return line;
}

const liesIn = (path, folder) => path === folder || path.startsWith(`${folder}/`);

// Opens the round, writes the one suite that the Card creates, and runs `check`. The suite must lie outside every
// folder of `oracles`, and `check` must accept it.
function assertNewSuiteOutside(options, oracles) {
  const fx = setup(options);
  try {
    const opened = fx.run('open', 'calc', 'P04');
    assert.equal(opened.status, 3, `open: ${opened.output}`);
    assert.equal(opened.lines.at(-1), 'Dispatch: S03', opened.output);

    const phase = fx.read(PHASE);
    const files = fixCardField(phase, 'Files');
    const created = /^- \*\*Files:\*\* create `([^`]+)`$/.exec(files)?.[1];
    assert.ok(created !== undefined, `expected exactly one create path: ${files}`);
    assert.deepEqual(
      oracles.filter((oracle) => liesIn(created, oracle)),
      [],
      `expected ${created} outside every Oracle`,
    );
    assert.ok(created.endsWith('.test.mjs'), `expected a unit suite: ${created}`);
    const doneWhen = fixCardField(phase, 'Done when');
    assert.ok(doneWhen.includes(created), `expected the Done when to name ${created}: ${doneWhen}`);
    assert.equal(fx.exists(created), false, opened.output);

    const text = suiteText(created, 'total of none');
    fx.repo.write(created, text);
    const checked = fx.run('check', 'calc', 'P04');

    assert.equal(checked.status, 4, `check: ${checked.output}`);
    assert.deepEqual(checked.lines, ['Review: S03'], checked.output);
    assert.equal(fx.read(created), text, checked.output);
  } finally {
    fx.cleanup();
  }
}

test('[R128-44] with the Oracle tests the new suite lies outside tests and check accepts it', () => {
  assertNewSuiteOutside({ oracle: 'tests', locked: 'tests/unit/total.test.mjs' }, ['tests']);
});

test('[R128-45] with a sibling Oracle tests/unit the new suite lies outside both Oracles and check accepts it', () => {
  const options = {
    oracle: 'tests/calc',
    locked: 'tests/calc/unit/total.test.mjs',
    sibling: { oracle: 'tests/unit', suite: 'tests/unit/rate.test.mjs' },
  };
  assertNewSuiteOutside(options, ['tests/calc', 'tests/unit']);
});
