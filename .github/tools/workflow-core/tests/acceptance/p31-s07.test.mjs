import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = '.github/skills/retire-product/scripts/blast-radius.mjs';

const LS = ' ';
const PS = ' ';
const CR = '\r';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function planText(slug, oracle, sha) {
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Next: done',
    `- Oracle: \`${oracle}\``,
    `- Reconciled: \`${sha}\``,
    '',
    '## Phases',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    '| P01 | Init | completed | R1 | |',
    '',
  ].join('\n');
}

// `calc` is the outgoing Product with Oracle `tests/calc`; `core` is a valid resting target.
// `files` are extra tracked files; `calcSpec` is calc's whole spec text.
function setupRepo({ calcSpec, files = {} }) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/specs/calc-spec.md', calcSpec);
  repo.write('.workflow/specs/core-spec.md', '# Behavior Spec - core\n\n## Requirements\n### R20 - Core\n');
  repo.write('tests/core/c.test.mjs', "test('[R20-01] c', () => {});\n");
  repo.write('tests/calc/a.test.mjs', "test('[R1-01] a', () => {});\n");
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  repo.commit('chore: init specs');
  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write('.workflow/plans/calc/plan.md', planText('calc', 'tests/calc', sha));
  repo.write('.workflow/plans/core/plan.md', planText('core', 'tests/core', sha));
  repo.commit('chore: init plans');
  return repo;
}

const SPEC_HEAD = '# Behavior Spec - calc\n\n## Requirements\n';

function headingCase(label, sep) {
  test(`[R141-30] a requirement heading title holding ${label} is listed like a plain one`, () => {
    const spec = `${SPEC_HEAD}### R1 - Calc${sep}CLI\n- Runs \`calc add\`.\n`;
    const repo = setupRepo({ calcSpec: spec });
    try {
      const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
      assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
      assert.ok(res.stdout.includes(`- R1 - Calc${sep}CLI\n`), JSON.stringify(res.stdout));
    } finally {
      repo.cleanup();
    }
  });
}

headingCase('U+2028', LS);
headingCase('U+2029', PS);
headingCase('a lone CR', CR);

test('[R141-31] an override naming a suite path holding U+2028 applies and the suite is dropped', () => {
  const suite = `tests/calc/x${LS}y.test.mjs`;
  const repo = setupRepo({
    calcSpec: `${SPEC_HEAD}### R1 - Calc CLI\n- Runs \`calc add\`.\n`,
    files: { [suite]: "test('[R1-02] x', () => {});\n" },
  });
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'calc', 'into', 'core', '--override', `${suite} -> drop`]);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const start = res.stdout.indexOf('Drop:\n');
    assert.notEqual(start, -1, JSON.stringify(res.stdout));
    const rest = res.stdout.slice(start);
    const dropBlock = rest.slice(0, rest.indexOf('\n\n'));
    assert.ok(dropBlock.split('\n').includes(`- ${suite}`), JSON.stringify(res.stdout));
    const moveStart = res.stdout.indexOf('Move:\n');
    const moveBlock = res.stdout.slice(moveStart, res.stdout.indexOf('\n\n', moveStart));
    assert.ok(!moveBlock.includes(suite), JSON.stringify(res.stdout));
  } finally {
    repo.cleanup();
  }
});

test('[R141-32] a tracked file line naming calc followed by U+2028 text is a leftover reference', () => {
  const repo = setupRepo({
    calcSpec: `${SPEC_HEAD}### R1 - Calc CLI\n- Runs \`calc add\`.\n`,
    files: { 'docs/note.md': `see calc${LS}more text\n` },
  });
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const start = res.stdout.indexOf('Leftover references:');
    assert.notEqual(start, -1, JSON.stringify(res.stdout));
    assert.ok(res.stdout.slice(start).includes('- docs/note.md (1): lines 1 - sweep'), JSON.stringify(res.stdout));
  } finally {
    repo.cleanup();
  }
});
