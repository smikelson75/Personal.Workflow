import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const CARD_CHECK = 'core/skills/pull-work/scripts/card-check.mjs';
const MUTATION_ROUND = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';

const LINE_SEPARATOR = String.fromCharCode(8232);
const PARAGRAPH_SEPARATOR = String.fromCharCode(8233);
const LONE_CR = String.fromCharCode(13);

const GATE_BODY = `
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

appendFileSync(process.env.FAKE_GATE_COUNT, '1\\n');
const cfg = JSON.parse(readFileSync(process.env.FAKE_GATE_CFG, 'utf8'));
mkdirSync('reports', { recursive: true });
writeFileSync(cfg.payload.log, 'native gate log\\n');
console.log(JSON.stringify(cfg.payload));
process.exit(cfg.exitCode);
`;

const PAYLOAD = {
  files: ['src/a.mjs'],
  unitSuites: ['tests/unit/total.test.mjs'],
  counts: { killed: 3, survived: 1 },
  survivors: [
    { id: 'src/a.mjs:2:10:Arith', file: 'src/a.mjs', line: 2, mutator: 'Arith', status: 'survived', diff: 'a + b -> a - b' },
  ],
  cause: null,
  log: 'reports/m.log',
};

// Names a value with every non-ASCII or control character spelled as U+<code>, so a failure shows the separator.
const show = (value) =>
  JSON.stringify(value)
    .replace(/\\r/g, 'U+D')
    .replace(/[^ -~]/g, (c) => `U+${c.charCodeAt(0).toString(16).toUpperCase()}`);

const outLines = (text) => {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
};

const read = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');

function phaseText(cards) {
  return [
    '# P01 - Core',
    '',
    '- **Outcome:** Demo works',
    '- **Covers:** R1',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: `[R1-01]`',
    '  - count: `pass`',
    '  - assert: `assert`',
    '- **Gate:**',
    '  - suite: `node --test "tests/unit/*.test.mjs"`',
    '  - traceability: `node trace.mjs R1`',
    '  - lock: `git diff --exit-code HEAD -- tests/acceptance`',
    '  - mutation: fake-mut (fake-stack)',
    '',
    ...cards.flatMap(([id, title, file]) => [
      `## ${id} - ${title}`,
      '',
      '- **Kind:** build',
      `- **Goal:** Change ${file}`,
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Review:** none',
      `- **Files:** edit \`${file}\``,
      '- **Done when:** `node --test "tests/unit/*.test.mjs"` exits 0',
      '',
    ]),
  ].join('\n');
}

function planText(baseSha, rows, phaseBase = baseSha) {
  return [
    '# Demo plan',
    '',
    '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
    '- Lane: standard',
    '- Next: gate P01',
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/acceptance`',
    `- Phase base: \`${phaseBase}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P01 slices',
    '',
    '| Card | Title | Status |',
    '| --- | --- | --- |',
    ...rows.map(([id, title, status]) => `| ${id} | ${title} | ${status} |`),
    '',
  ].join('\n');
}

// Two running Cards, both with an uncommitted edit; reverts S01 and returns what is left.
function revertFirstCard(secondName) {
  const repo = tempRepo();
  try {
    const first = 'export const first = 1;\n';
    const second = 'export const second = 1;\n';
    const secondEdited = 'export const second = 2;\n';
    repo.write('src/first.mjs', first);
    repo.write('src/second.mjs', second);
    repo.write('tests/acceptance/demo.test.mjs', '// locked\n');
    const baseSha = repo.commit('base');

    repo.write(
      PLAN_FILE,
      planText(baseSha, [
        ['S01', 'First slice', 'in progress'],
        ['S02', secondName, 'in progress'],
      ]),
    );
    repo.write(
      PHASE_FILE,
      phaseText([
        ['S01', 'First slice', 'src/first.mjs'],
        ['S02', secondName, 'src/second.mjs'],
      ]),
    );
    repo.commit('phase setup');

    repo.write('src/first.mjs', 'export const first = 2;\n');
    repo.write('src/second.mjs', secondEdited);

    const res = repo.run(CARD_CHECK, ['demo', 'S01', '--revert']);
    const label = `S02 name ${show(secondName)}`;
    assert.equal(res.status, 0, `${label}: exit ${res.status}, stderr: ${res.stderr}`);
    assert.equal(read(repo, 'src/second.mjs'), secondEdited, `${label}: S02's file must keep its content`);
    assert.equal(read(repo, 'src/first.mjs'), first, `${label}: S01's file must be restored`);
    assert.deepEqual(outLines(res.stdout), ['reverted: src/first.mjs'], label);
  } finally {
    repo.cleanup();
  }
}

test('[R98-12] card-check --revert keeps the file of a running Card whose slice row holds U+2028, U+2029, or a lone CR', () => {
  revertFirstCard('Second slice');
  for (const separator of [LINE_SEPARATOR, PARAGRAPH_SEPARATOR, LONE_CR]) {
    revertFirstCard(`Second${separator}slice`);
  }
});

test('[R128-18] mutation-round open refuses a second open while the fix Card slice row name holds U+2028', () => {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-gate-'));
  try {
    const cfgPath = join(extDir, 'gate.json');
    const countPath = join(extDir, 'count.log');
    writeFileSync(cfgPath, JSON.stringify({ exitCode: 2, payload: PAYLOAD }));
    // Every file added after this commit holds only changed lines.
    const emptyBase = repo.commit('empty');

    const open = () => {
      const env = { ...process.env, FAKE_GATE_CFG: cfgPath, FAKE_GATE_COUNT: countPath };
      delete env.WORKFLOW_HOME;
      return spawnSync(process.execPath, [join(repoRoot, MUTATION_ROUND), 'open', 'demo', 'P01'], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
    };

    repo.write('.gitignore', 'reports/\n');
    repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
    repo.write('src/a.mjs', 'export function add(a, b) {\n  return a + b;\n}\n');
    repo.write(
      'tests/unit/total.test.mjs',
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { add } from "../../src/a.mjs";\ntest("total", () => { assert.equal(add(1, 2), 3); });\n',
    );
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_BODY);
    const baseSha = repo.commit('base');

    repo.write(PLAN_FILE, planText(baseSha, [['S01', 'First slice', 'completed']], emptyBase));
    repo.write(PHASE_FILE, phaseText([['S01', 'First slice', 'src/a.mjs']]));
    repo.commit('phase setup');

    const first = open();
    assert.equal(first.status, 3, `initial open: exit ${first.status}, stderr: ${first.stderr}`);
    assert.deepEqual(outLines(first.stdout), ['Dispatch: S02']);

    const row = '| S02 | Kill P01 mutation survivors, round 1 | in progress |';
    const opened = read(repo, PLAN_FILE);
    assert.ok(opened.split(/\r?\n/).includes(row), 'the open round must have an in progress slice row');
    const planBefore = opened.replace(row, row.replace('mutation survivors', `mutation${LINE_SEPARATOR}survivors`));
    repo.write(PLAN_FILE, planBefore);
    const phaseBefore = read(repo, PHASE_FILE);
    const runsBefore = readFileSync(countPath, 'utf8');

    const again = open();
    assert.equal(again.status, 2, `second open: exit ${again.status}, stdout: ${again.stdout}, stderr: ${again.stderr}`);
    assert.deepEqual(outLines(again.stderr), ['mutation fix round already open: S02']);
    assert.equal(again.stdout, '');
    assert.equal(read(repo, PHASE_FILE), phaseBefore);
    assert.equal(read(repo, PLAN_FILE), planBefore);
    assert.equal(readFileSync(countPath, 'utf8'), runsBefore, 'the gate script must not run again');
  } finally {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }
});
