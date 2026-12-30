// Acceptance tests for P53 S05: Card Check judges the Public functions of a Card.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/card-review.mjs';
const PHASE = '.workflow/plans/calc/phase-04.md';
const REVIEWER = 'core/agents/card-reviewer.agent.md';
const JUNIOR = 'core/agents/junior-engineer.agent.md';
const SENIOR = 'core/agents/senior-engineer.agent.md';
const SKILL = 'core/skills/work-planner/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';

const TOTAL = 'src/total.mjs: total(items) -> number - used by bin/calc.mjs';
const SPLIT = 'src/total.mjs: splitWords(text) -> string[] - used by bin/calc.mjs';
const SPEC_RULE = 'The calc command prints the total of the item prices.';
const SPEC_TEXT = `# calc spec\n\n## Requirements\n\n### R3 - The calc command totals a cart\n- Rules:\n  - ${SPEC_RULE}\n`;
const SPEC_RULE_LINE = SPEC_TEXT.split('\n').findIndex((line) => line.includes(SPEC_RULE)) + 1;

const PLAN =
  '# calc plan\n\n## P04 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n| S02 | Totals | planned |\n';

function phaseText({ tier, publicFunctions }) {
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R3',
    '- **Harness:**',
    '  - run: `node --test`',
    '  - tag: test title starts with `[R3-01]`',
    '  - count: the `# pass N` line of the tap output',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: not applicable - no Card changes such a rule',
    '  - Path case: not applicable - no Card compares Git paths',
    '- **Gate:**',
    '  - suite: `node --test tests/calc/*.test.mjs`',
    '  - traceability: `node trace.mjs R3-01`',
    '  - mutation: acme-mut (node-esm)',
    '',
    '## S02 - Totals',
    '',
    '- **Kind:** build',
    '- **Goal:** The calc command prints the total of the item prices.',
    '- **Depends on:** none',
    `- **Tier:** ${tier}`,
    '- **Scenarios:**',
    '  - R3-01 (acceptance): Given items priced 2 and 3, when calc runs, then it prints 5.',
    '- **Acceptance tests:** `tests/calc/a.test.mjs`',
    '- **Files:** edit `src/total.mjs`',
    '- **Patterns:** `src/total.mjs:1 - header comment`',
    '- **Decisions:**',
    '  - The total is the sum of the item prices.',
    '- **Public functions:**',
    ...publicFunctions.map((entry) => `  - ${entry}`),
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
    '',
  ].join('\n');
}

const BASE = { tier: 'junior - one file', publicFunctions: [TOTAL, SPLIT] };

// A committed `calc` repo with P04 and the planned Card S02; `run` calls card-review.mjs inside it.
function withRepo(fn) {
  const repo = tempRepo();
  const reports = mkdtempSync(join(tmpdir(), 'p53s05-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  try {
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write(PHASE, phaseText(BASE));
    repo.write('.workflow/specs/calc-spec.md', SPEC_TEXT);
    repo.write(
      'src/total.mjs',
      '// totals\nexport const splitWords = (text) => text.split(/\\s+/);\nexport const total = (items) => items.reduce((sum, item) => sum + item, 0);\n',
    );
    repo.write(
      'bin/calc.mjs',
      "import { splitWords, total } from '../src/total.mjs';\n\nprocess.stdout.write(`${total(splitWords(process.argv[2]).map(Number))}\\n`);\n",
    );
    repo.write('tests/calc/a.test.mjs', '// calc cases\n');
    repo.commit('docs(calc): fixture');
    const run = (args) =>
      spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], { cwd: repo.dir, env, encoding: 'utf8' });
    const report = (reportLines) => {
      const file = join(reports, 'report.txt');
      writeFileSync(file, `${reportLines.join('\n')}\n`);
      return run(['report', 'calc', 'P04', file, 'S02']);
    };
    fn({ repo, run, report });
  } finally {
    repo.cleanup();
    rmSync(reports, { recursive: true, force: true });
  }
}

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines of one `##` section; a `## ` line inside a code fence ends nothing.
function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `expected a line starting \`${heading}\` in ${path}`);
  let fenced = false;
  const end = all.findIndex((line, i) => {
    if (i <= start) return false;
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    return !fenced && line.startsWith('## ');
  });
  return all.slice(start, end === -1 ? all.length : end);
}

// The one line of `part` that starts with `prefix` holds every marker.
function assertLine(part, prefix, markers) {
  const hits = part.map((line) => line.trimStart()).filter((line) => bare(line).startsWith(bare(prefix)));
  assert.equal(hits.length, 1, `expected exactly one line starting \`${prefix}\``);
  for (const marker of markers) {
    assert.ok(bare(hits[0]).includes(bare(marker)), `expected the \`${prefix}\` line to contain \`${marker}\``);
  }
}

test('[R174-25] report accepts a Fault: line on the Public functions of a Card', () => {
  const fault = `Fault: S02 Public functions - card: "${SPLIT}" - spec: R3 line ${SPEC_RULE_LINE} "${SPEC_RULE}" - an internal step is public`;
  withRepo(({ report }) => {
    const res = report(['Checked: S02', fault]);
    assert.ok(res.stdout.split('\n').includes(fault), `stdout was: ${JSON.stringify(res.stdout + res.stderr)}`);
    assert.equal(res.status, 0);
  });
});

test('[R174-26] a changed Public functions sub-bullet makes the Card due and a changed Tier does not', () => {
  withRepo(({ repo, run, report }) => {
    const checked = report(['Checked: S02', 'Faults: none']);
    assert.equal(checked.status, 0, `setup report: ${checked.stdout}${checked.stderr}`);

    const tier = { ...BASE, tier: 'senior - changed' };
    repo.write(PHASE, phaseText(tier));
    repo.commit('docs(calc): change S02 tier');
    const afterTier = run(['due', 'calc', 'P04']);
    assert.equal(afterTier.stdout, 'Check due: none\n', afterTier.stderr);
    assert.equal(afterTier.status, 0);

    const changed = 'src/total.mjs: splitWords(line) -> string[] - used by bin/calc.mjs';
    repo.write(PHASE, phaseText({ ...tier, publicFunctions: [TOTAL, changed] }));
    repo.commit('docs(calc): change one S02 public function');
    const afterList = run(['due', 'calc', 'P04']);
    assert.equal(afterList.stdout, 'Check due: S02\n', afterList.stderr);
    assert.equal(afterList.status, 0);
  });
});

test('[R174-27] the reviewer, the planner skill, and the Card Schema name Public functions', () => {
  assertLine(lines(REVIEWER), '- Fields:', ['Public functions']);
  assertLine(section(REVIEWER, '## Rules'), '- Public functions:', [
    'internal step',
    'production file',
    'uses',
    'created by a Card',
  ]);
  assertLine(lines(SKILL), '- Developer change:', ['Public functions']);
  assertLine(section(PHASE_FORMAT, '## Card Schema'), '- **Public functions:**', [
    '<path>: <name and parameters> -> <result> - used by <production path>',
    'none',
  ]);
});

test('[R214-15] both engineer agents forbid a public function that is not listed', () => {
  for (const agent of [JUNIOR, SENIOR]) {
    assertLine(lines(agent), '- Public functions:', ['not listed', 'only for a test', 'stop']);
  }
});
