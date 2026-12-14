import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const APPLY = '.github/skills/retire-product/scripts/retire-apply.mjs';
const LAND = '.github/skills/retire-product/scripts/retire-land.mjs';

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

// Lines split on LF only, so U+2028, U+2029, and a lone CR stay inside their line.
const lineStarting = (text, prefix) => text.split('\n').filter((l) => l.startsWith(prefix));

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

const planText = ({ slug, sha, oracleLine }) => `# Plan - ${slug}

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | init | completed | R1 |

## Current state

- Lane: standard
- Reconciled: \`${sha}\`
- Tests locked: \`${sha}\`
- Next: done
${oracleLine}
`;

const suiteText = (title, pass = true) => `import { test } from 'node:test';
import assert from 'node:assert/strict';

test('${title}', () => {
  assert.equal(1, ${pass ? 1 : 2});
});
`;

function baseRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', glossaryText());
  repo.write('.workflow/sessions/context-2026-11-20-1124.md', sessionText());
  return repo;
}

const SEPARATORS = [
  ['U+2028', ' '],
  ['U+2029', ' '],
  ['lone CR', '\u000D'],
];

test('[R142-25] apply stops on a Keep doc locked under the second Oracle path of another Product whose Oracle line holds U+2028, U+2029, or a lone CR', () => {
  const run = (sep) => {
    const repo = baseRepo();
    try {
      repo.write('.workflow/specs/calc-spec.md', specText('calc', [2]));
      repo.write('.workflow/specs/sib-spec.md', specText('sib', [1]));
      repo.write('tests/calc/a.test.mjs', suiteText('[R2-01] ok'));
      repo.write('tests/sib/p01.test.mjs', suiteText('[R1-01] ok'));
      repo.write('docs/sib/guide.md', '# Guide\n\n<!-- tracked-doc: calc -->\n\nGuide text.\n');
      const sha = repo.commit('chore: init specs, tests, and docs').slice(0, 7);
      repo.write('.workflow/plans/calc/plan.md', planText({ slug: 'calc', sha, oracleLine: '- Oracle: `tests/calc`' }));
      repo.write(
        '.workflow/plans/sib/plan.md',
        planText({ slug: 'sib', sha, oracleLine: `- Oracle: \`tests/sib\`${sep}\`docs/sib\`` }),
      );
      repo.commit('docs: init plans');
      const before = git(repo, 'rev-parse', 'main');
      const res = repo.run(APPLY, ['apply', 'calc']);
      const branches = git(repo, 'branch', '--list', 'workflow/retire-calc');
      const after = git(repo, 'rev-parse', 'main');
      return { res, branches, same: before === after, sha };
    } finally {
      repo.cleanup();
    }
  };
  const norm = (out, sha) => out.replaceAll(sha, '<ref>');
  const plain = run(' ');
  assert.notEqual(plain.res.status, 0, `plain: expected a stop:\n${plain.res.stdout}\n${plain.res.stderr}`);
  const plainOut = norm(plain.res.stdout + plain.res.stderr, plain.sha);
  assert.match(plainOut, /retire-step-failed \(keep-doc\): docs\/sib\/guide\.md is locked by sib \(<ref>\)/);
  for (const [name, sep] of SEPARATORS) {
    const got = run(sep);
    assert.equal(got.res.status, plain.res.status, `${name}: exit code as for a plain line:\n${got.res.stdout}\n${got.res.stderr}`);
    assert.equal(norm(got.res.stdout + got.res.stderr, got.sha), plainOut, `${name}: same lock stop output`);
    assert.equal(got.branches, '', `${name}: no retire branch is left`);
    assert.ok(got.same, `${name}: main is unchanged`);
  }
});

test('[R143-15] verify stops on a failing target test whose title holds U+2028 and prints the whole title', () => {
  const repo = baseRepo();
  try {
    for (const p of ['calc', 'target']) {
      repo.write(`.workflow/specs/${p}-spec.md`, specText(p, [1]));
      repo.write(`tests/${p}/${p}.test.mjs`, suiteText(`${p} ok`));
    }
    repo.commit('chore: init specs and tests');
    const base7 = git(repo, 'rev-parse', '--short=7', 'HEAD');
    const plan = (slug, sha) => planText({ slug, sha, oracleLine: `- Oracle: \`tests/${slug}\`` });
    repo.write('.workflow/plans/calc/plan.md', plan('calc', base7));
    repo.write('.workflow/plans/target/plan.md', plan('target', base7));
    repo.commit('docs: init plans');

    git(repo, 'switch', '-c', 'workflow/retire-calc');
    git(repo, 'rm', '-r', '.workflow/specs/calc-spec.md', '.workflow/plans/calc/plan.md', 'tests/calc/calc.test.mjs');
    repo.write('.workflow/specs/target-spec.md', specText('target', [1]) + '\n- folded calc\n');
    repo.write('tests/target/calc-folded.test.mjs', suiteText('folded title broke', false));
    repo.commit('refactor: fold calc into target');
    const fold7 = git(repo, 'rev-parse', '--short=7', 'HEAD');
    repo.write('.workflow/plans/target/plan.md', plan('target', fold7));
    repo.commit('docs(target): reconcile folded spec');

    const res = repo.run(LAND, ['verify', 'calc', 'into', 'target']);
    assert.notEqual(res.status, 0, `expected a stop:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /Landing stopped \(target-not-green\)/);
    assert.ok(
      lineStarting(res.stdout, '- ').some((l) => l.endsWith(' > folded title broke')),
      `failure line holds the whole title:\n${JSON.stringify(res.stdout)}`,
    );
  } finally {
    repo.cleanup();
  }
});
