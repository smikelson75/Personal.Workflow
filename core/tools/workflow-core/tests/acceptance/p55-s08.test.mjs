import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/slow-tests.mjs';
const ENTRY_LINE = 'tests/calc/a.test.mjs - waiting - 4.5s';

const SPEC = `# Behavior Spec - calc

## Requirements

### R1 - calc totals
- Rules:
  - It prints the total.
`;

const PLAN = `# Plan - calc

- Spec: [calc-spec.md](../../specs/calc-spec.md)
- Lane: standard
- Next: plan P01
- Oracle: \`tests/calc\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
`;

const LIST = `${JSON.stringify(
  {
    tests: [
      { path: 'tests/calc/a.test.mjs', state: 'waiting', seconds: 4.5 },
      { path: 'tests/calc/b.test.mjs', state: 'waiting', seconds: 12 },
    ],
  },
  null,
  2,
)}\n`;

const testText = (name, source) => `import { test } from 'node:test';

const SOURCE = '${source}';

test('${name}', () => SOURCE);
`;

// A repository with the given `core.ignorecase` in which the listed file `a` holds the text `named`.
function withRepo({ ignoreCase, named }, body) {
  const repo = tempRepo();
  try {
    const config = spawnSync('git', ['config', 'core.ignorecase', String(ignoreCase)], { cwd: repo.dir });
    if (config.status !== 0) throw new Error('git config core.ignorecase failed');
    repo.write('.workflow/specs/calc-spec.md', SPEC);
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.write('.workflow/slow-tests.json', LIST);
    repo.write('src/total.mjs', 'export const total = 1;\n');
    repo.write('src/other.mjs', 'export const other = 1;\n');
    repo.write('tests/calc/a.test.mjs', testText('a', named));
    repo.write('tests/calc/b.test.mjs', testText('b', 'src/other.mjs'));
    repo.commit('fixture');
    body(repo);
  } finally {
    repo.cleanup();
  }
}

function expectFor(ignoreCase, named, source, stdout) {
  withRepo({ ignoreCase, named }, (repo) => {
    const r = repo.run(SCRIPT, ['list', '--for', source]);
    const label = `core.ignorecase ${ignoreCase}, text ${named}, --for ${source}`;
    assert.equal(r.stdout, stdout, `${label}: ${r.stderr}`);
    assert.equal(r.status, 0, label);
  });
}

test('[R217-21] list --for compares without letter case only when core.ignorecase is true', () => {
  expectFor(false, 'src/total.mjs', 'Src/Total.mjs', '');
  expectFor(false, 'Src/Total.mjs', 'src/total.mjs', '');
  expectFor(true, 'src/total.mjs', 'Src/Total.mjs', `${ENTRY_LINE}\n`);
  expectFor(true, 'Src/Total.mjs', 'src/total.mjs', `${ENTRY_LINE}\n`);
});
