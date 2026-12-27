import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const LAND = 'core/skills/retire-product/scripts/retire-land.mjs';
const APPLY = 'core/skills/retire-product/scripts/retire-apply.mjs';
const DEST_DIR = '.github/tools/workflow-core/tests/acceptance';

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const glossaryText = () => `# Language

## Terms
- \`Finding\` - a reported break. Avoid: issue.

## Retired
`;

const sessionText = () => `# Context - 2026-11-20 11:24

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

const specText = (slug, ids) => `# Behavior Spec - ${slug}

## Requirements

${ids.map((n) => `### R${n} - ${slug} behavior ${n}\n- Rules:\n  - v${n}\n`).join('\n')}`;

const planText = ({ slug, sha, oracle, covers }) => `# Plan - ${slug}

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | init | completed | ${covers} |

## Current state

- Lane: standard
- Reconciled: \`${sha}\`
- Tests locked: \`${sha}\`
- Next: done
- Oracle: \`${oracle}\`
`;

const suiteText = (ids) => `import { test } from 'node:test';
import assert from 'node:assert/strict';

${ids.map((n) => `test('[R${n}-01] ok', () => {\n  assert.equal(1, 1);\n});\n`).join('\n')}`;

function initRepo(slug, { targetSlug = null, outgoingIds, targetIds = [1], suites }) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', glossaryText());
  repo.write('.workflow/sessions/context-2026-11-20-1124.md', sessionText());
  repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug, outgoingIds));
  for (const [path, text] of Object.entries(suites)) repo.write(path, text);
  if (targetSlug) {
    repo.write(`.workflow/specs/${targetSlug}-spec.md`, specText(targetSlug, targetIds));
    repo.write(`${DEST_DIR}/p01.test.mjs`, suiteText(targetIds));
  }
  repo.write('tests/sib/sib.test.mjs', suiteText([1]));
  repo.write('.workflow/specs/sib-spec.md', specText('sib', [1]));
  const sha = repo.commit('chore: init specs and tests').slice(0, 7);
  repo.write(`.workflow/plans/${slug}/plan.md`, planText({ slug, sha, oracle: 'tests/ga', covers: 'R1' }));
  repo.write('.workflow/plans/sib/plan.md', planText({ slug: 'sib', sha, oracle: 'tests/sib', covers: 'R1' }));
  if (targetSlug) {
    repo.write(
      `.workflow/plans/${targetSlug}/plan.md`,
      planText({ slug: targetSlug, sha, oracle: '.github/tools/workflow-core/tests', covers: 'R1' }),
    );
  }
  repo.commit('docs: init plans');
  return repo;
}

test('[R143-10] verify prints Untested after fold listing moved R#s whose scenarios were dropped', () => {
  const repo = initRepo('glossary-alignment', {
    targetSlug: 'workflow-core',
    outgoingIds: [29, 30],
    suites: { 'tests/ga/p01-s01.test.mjs': suiteText([29, 30]) },
  });
  try {
    const apply = repo.run(APPLY, [
      'apply',
      'glossary-alignment',
      'into',
      'workflow-core',
      '--override',
      'tests/ga/p01-s01.test.mjs -> drop',
    ]);
    assert.equal(apply.status, 0, `apply: ${apply.stdout}\n${apply.stderr}`);

    const res = repo.run(LAND, ['verify', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /^- Untested after fold: R29, R30$/m);
  } finally {
    repo.cleanup();
  }
});

test('[R143-11] verify prints Untested after fold: none for a retirement with no target', () => {
  const repo = initRepo('calc-repl-walkthroughs', {
    outgoingIds: [1],
    suites: { 'tests/ga/p01-s01.test.mjs': suiteText([1]) },
  });
  try {
    const apply = repo.run(APPLY, ['apply', 'calc-repl-walkthroughs']);
    assert.equal(apply.status, 0, `apply: ${apply.stdout}\n${apply.stderr}`);

    const res = repo.run(LAND, ['verify', 'calc-repl-walkthroughs']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /^- Untested after fold: none$/m);
  } finally {
    repo.cleanup();
  }
});

test('[R143-16] verify stops on a failing test of a target harness line that holds a single-quoted glob', () => {
  const repo = initRepo('calc-repl-walkthroughs', {
    outgoingIds: [2],
    suites: { 'tests/ga/p01-s01.test.mjs': suiteText([2]) },
  });
  try {
    repo.write('.workflow/specs/ledger-spec.md', specText('ledger', [1]));
    repo.write(
      'tests/ledger/ledger.test.mjs',
      `import { test } from 'node:test';
import assert from 'node:assert/strict';

test('[R${1}-01] ledger total', () => {
  assert.equal(1, 2);
});
`,
    );
    const sha = repo.commit('chore: add the ledger spec and tests').slice(0, 7);
    const harness = "- harness: `node --test --test-reporter=tap 'tests/ledger/*.test.mjs'`";
    repo.write(
      '.workflow/plans/ledger/plan.md',
      `${planText({ slug: 'ledger', sha, oracle: 'tests/ledger', covers: 'R1' })}${harness}\n`,
    );
    repo.commit('docs: init the ledger plan');
    const main = git(repo, 'rev-parse', 'main');
    const apply = repo.run(APPLY, ['apply', 'calc-repl-walkthroughs', 'into', 'ledger']);
    assert.equal(apply.status, 0, `apply: ${apply.stdout}\n${apply.stderr}`);

    const res = repo.run(LAND, ['verify', 'calc-repl-walkthroughs', 'into', 'ledger']);
    const output = `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`;
    assert.match(res.stdout, /^Landing stopped \(target-not-green\): workflow\/retire-calc-repl-walkthroughs /m, output);
    assert.match(res.stdout, /^- .* > \[R1-01\] ledger total$/m, output);
    assert.equal(res.status, 3, output);
    assert.equal(git(repo, 'rev-parse', 'main'), main);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/retire-calc-repl-walkthroughs');
  } finally {
    repo.cleanup();
  }
});
