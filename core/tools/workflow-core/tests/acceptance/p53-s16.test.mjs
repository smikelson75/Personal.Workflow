// P53 S16: a locked unit suite runs in every suite that proves its Product.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { lines, tempRepo } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';
const LAND = 'core/skills/retire-product/scripts/retire-land.mjs';

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines of the `## Review` section, without their indent.
function reviewSection() {
  const all = lines(SKILL);
  const start = all.findIndex((line) => line.startsWith('## Review ('));
  assert.notEqual(start, -1, `expected the \`## Review\` heading in ${SKILL}`);
  const end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  return all.slice(start, end === -1 ? all.length : end).map((line) => line.trimStart());
}

test('[R213-14] the regression Card steps name the suite line and its check', () => {
  const hits = reviewSection().filter((line) => bare(line).startsWith('- Regression cases:'));
  assert.equal(hits.length, 1, 'expected exactly one `- Regression cases:` line in `## Review`');
  for (const marker of ['traceability:', 'suite:', 'suite-line.mjs check']) {
    assert.ok(bare(hits[0]).includes(marker), `expected the \`- Regression cases:\` line to contain \`${marker}\``);
  }
});

const GLOSSARY = `# Language

## Terms
- \`Finding\` - a reported break. Avoid: issue.

## Retired
`;

const SESSION = `# Context - 2026-11-20 11:24

- Status: final
- Relationship: new
- Size: small

## Problem
- users need a tool.

## Users
- \`Developer\` - runs it.

## Workflow
- run it -> see output.

## Requirements
- R1 - Users can run it. Accept: it runs.

## Scope Guardrails
- in: running.
- out: nothing.

## Constraints
- none.

## Success
- v1 succeeds when it runs.

## Decisions
- parked: extras - later.

## Language
- \`Finding\` - a reported break.
`;

const specText = (slug, number) =>
  `# Behavior Spec - ${slug}\n\n## Requirements\n\n### R${number} - ${slug} behavior ${number}\n- Rules:\n  - v${number}\n`;

// A Plan with no `- harness:` line, so that its suite is the test files of its Oracle.
const planText = (slug, sha) => `# Plan - ${slug}

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | init | completed | R1 |

## Current state

- Lane: standard
- Reconciled: \`${sha}\`
- Tests locked: \`${sha}\`
- Next: done
- Oracle: \`tests/${slug}\`
`;

const ACCEPTANCE_TITLE = '[R1-01] the row is read';
const ACCEPTANCE_CASE = `import { test } from 'node:test';
test('${ACCEPTANCE_TITLE}', () => {});
`;

// A locked unit case of \`sib\` for a function that lives in the code of \`calc\`.
const UNIT_TITLE = '[R1-02] two rows are added';
const UNIT_CASE = `import assert from 'node:assert/strict';
import { test } from 'node:test';
const { add } = await import('../../../src/calc.mjs').catch(() => ({}));
test('${UNIT_TITLE}', () => {
  const total = add?.(1, 2);
  assert.equal(total, 3);
});
`;

test('[R213-15] verify stops when a locked unit case of a sibling fails only on the retire branch', () => {
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  try {
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    repo.write('README.md', 'demo\n');
    repo.write('.workflow/language.md', GLOSSARY);
    repo.write('.workflow/sessions/context-2026-11-20-1124.md', SESSION);
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 2));
    repo.write('.workflow/specs/sib-spec.md', specText('sib', 1));
    repo.write('src/calc.mjs', 'export const add = (a, b) => a + b;\n');
    repo.write('tests/calc/calc.test.mjs', ACCEPTANCE_CASE);
    repo.write('tests/sib/acceptance/sib-cli.test.mjs', ACCEPTANCE_CASE);
    repo.write('tests/sib/unit/sib.test.mjs', UNIT_CASE);
    const sha = repo.commit('chore: init specs and tests').slice(0, 7);
    repo.write('.workflow/plans/calc/plan.md', planText('calc', sha));
    repo.write('.workflow/plans/sib/plan.md', planText('sib', sha));
    const main = repo.commit('docs: init plans');

    git('switch', '-c', 'workflow/retire-calc');
    git('rm', '-r', '.workflow/specs/calc-spec.md', '.workflow/plans/calc/plan.md', 'tests/calc', 'src/calc.mjs');
    const head = repo.commit('refactor: retire calc');

    const res = repo.run(LAND, ['verify', 'calc']);

    assert.equal(res.status, 3, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /^Landing stopped \(new-sibling-failure\): workflow\/retire-calc stays open\.$/m);
    const named = res.stdout
      .split(/\r?\n/)
      .filter((line) => line.startsWith('- ') && line.endsWith(`tests/sib/unit/sib.test.mjs > ${UNIT_TITLE}`));
    assert.equal(named.length, 1, `expected one failure line for the unit case in:\n${res.stdout}`);
    assert.equal(git('branch', '--show-current'), 'workflow/retire-calc');
    assert.equal(git('rev-parse', 'HEAD'), head);
    assert.equal(git('rev-parse', 'main'), main);
  } finally {
    repo.cleanup();
  }
});
