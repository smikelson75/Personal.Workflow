import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = 'core/skills/retire-product/scripts/blast-radius.mjs';
const RETIRE_APPLY = 'core/skills/retire-product/scripts/retire-apply.mjs';

const PHASE_LINE = '- suite: `node --test ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`';
const LAYOUT_LINE = 'Verifies the `tests/acceptance` layout.';
const COMPANION_LINE = '- Companion: [calc-spec.md](calc-spec.md)';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

// `calc` owns root `tests/acceptance`; workflow-core files name a nested `.../tests/acceptance` path,
// a doc names the bare path as a layout convention, and the workflow-core spec links calc's spec on line 3.
function setupRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/specs/calc-spec.md', '# Behavior Spec - calc\n\n## Requirements\n### R1 - Calc CLI\n');
  repo.write(
    '.workflow/specs/workflow-core-spec.md',
    `# Behavior Spec - workflow-core\n\n${COMPANION_LINE}\n\n## Requirements\n### R10 - Core\n`,
  );
  repo.write('tests/acceptance/a.test.mjs', "test('[R1-01] a', () => {});\n");
  repo.write('tests/acceptance/b.test.mjs', "test('[R1-02] b', () => {});\n");
  repo.write('.github/tools/workflow-core/tests/acceptance/p01.test.mjs', "test('[R10-01] ok', () => {});\n");
  repo.write('docs/layout.md', `${LAYOUT_LINE}\n`);
  repo.commit('chore: init specs');

  const sha = git(repo, 'rev-parse', 'HEAD');
  const plan = (slug, next, oracle) =>
    [
      `# ${slug} plan`,
      '',
      `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
      `- Next: ${next}`,
      `- Oracle: \`${oracle}\``,
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R1 | |',
      '',
    ].join('\n');
  repo.write('.workflow/plans/calc/plan.md', plan('calc', 'done', 'tests/acceptance'));
  repo.write('.workflow/plans/workflow-core/plan.md', plan('workflow-core', 'plan P02', '.github/tools/workflow-core/tests'));
  repo.write('.workflow/plans/workflow-core/phase-01.md', `# P01 - Init\n\n${PHASE_LINE}\n`);
  repo.commit('chore: init plans');
  return repo;
}

function leftoverSection(out) {
  const start = out.indexOf('Leftover references:');
  assert.notEqual(start, -1, `expected Leftover references: in:\n${out}`);
  return out.slice(start);
}

function section(out, heading) {
  const start = out.indexOf(`${heading}\n`) === -1 ? out.indexOf(`${heading}\r\n`) : out.indexOf(`${heading}\n`);
  assert.notEqual(start, -1, `expected ${heading} in:\n${out}`);
  const rest = out.slice(start + heading.length).replace(/^\r?\n/, '');
  const end = rest.search(/\r?\n\r?\n/);
  return end === -1 ? rest : rest.slice(0, end);
}

test('[R141-26] a nested Oracle-like path in another plan is not a leftover reference', () => {
  const repo = setupRepo();
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(!leftoverSection(res.stdout).includes('.workflow/plans/workflow-core/phase-01.md'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-27] a line matching only the Oracle path is report; a line naming the Product is sweep', () => {
  const repo = setupRepo();
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const refs = leftoverSection(res.stdout);
    assert.ok(refs.includes('- docs/layout.md (1): lines 1 - report'), refs);
    assert.ok(refs.includes('- .workflow/specs/workflow-core-spec.md (1): lines 3 - sweep'), refs);
    assert.ok(!/- docs\/layout\.md \(\d+\): lines [\d, ]+ - sweep/.test(refs), refs);
  } finally {
    repo.cleanup();
  }
});

test('[R141-28] apply leaves Oracle-only lines unchanged and removes lines naming the Product', () => {
  const repo = setupRepo();
  try {
    const read = (rel) => readFileSync(join(repo.dir, rel), 'utf8');
    const layoutBefore = read('docs/layout.md');
    const phaseBefore = read('.workflow/plans/workflow-core/phase-01.md');

    const res = repo.run(RETIRE_APPLY, ['apply', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/retire-calc');
    assert.equal(read('docs/layout.md'), layoutBefore);
    assert.equal(read('.workflow/plans/workflow-core/phase-01.md'), phaseBefore);
    assert.ok(!read('.workflow/specs/workflow-core-spec.md').includes('calc-spec.md'));
  } finally {
    repo.cleanup();
  }
});

test('[R141-29] a folder row override applies to every file under the folder', () => {
  const repo = setupRepo();
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'calc', '--override', 'tests/acceptance -> keep']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const keep = section(res.stdout, 'Keep:');
    assert.ok(keep.includes('- tests/acceptance/a.test.mjs'), res.stdout);
    assert.ok(keep.includes('- tests/acceptance/b.test.mjs'), res.stdout);
    const drop = section(res.stdout, 'Drop:');
    assert.ok(!/^- tests\/acceptance\r?$/m.test(drop), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-35] a Keep doc with a non-ASCII name gets its Keep row and no leftover row', () => {
  const repo = setupRepo();
  try {
    repo.write('docs/café.md', '<!-- tracked-doc: calc -->\n');
    repo.commit('docs: add tagged doc');

    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(section(res.stdout, 'Keep:').split(/\r?\n/).includes('- docs/café.md: tag removed'), res.stdout);
    const refs = leftoverSection(res.stdout);
    assert.ok(!refs.includes('caf'), refs);
  } finally {
    repo.cleanup();
  }
});

test('[R141-36] an outgoing suite with a non-ASCII name gets no leftover row', () => {
  const repo = setupRepo();
  try {
    repo.write('tests/acceptance/ü.test.mjs', `test('[R${1}-03] calc u', () => {});\n`);
    repo.commit('test: add calc suite');

    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const refs = leftoverSection(res.stdout);
    assert.ok(!refs.includes('.test.mjs'), refs);
  } finally {
    repo.cleanup();
  }
});

test('[R141-37] ADR and locked files with non-ASCII names get report rows under their real paths', () => {
  const repo = setupRepo();
  try {
    repo.write('.workflow/adr/0001-é.md', 'Chose calc.\n');
    repo.write('.github/tools/workflow-core/tests/acceptance/ñ.test.mjs', `test('[R${10}-02] calc', () => {});\n`);
    repo.commit('docs: add records naming calc');

    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const rows = leftoverSection(res.stdout).split(/\r?\n/);
    assert.ok(rows.includes('- .workflow/adr/0001-é.md (1): lines 1 - report'), res.stdout);
    assert.ok(
      rows.includes('- .github/tools/workflow-core/tests/acceptance/ñ.test.mjs (1): lines 1 - report'),
      res.stdout,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R142-27] apply removes or rewrites a sweep line in a doc with a non-ASCII name', () => {
  const cases = [
    { args: ['apply', 'calc'], expected: 'Notes.\n' },
    { args: ['apply', 'calc', 'into', 'workflow-core'], expected: 'Notes.\nRun workflow-core daily.\n' },
  ];
  for (const { args, expected } of cases) {
    const repo = setupRepo();
    try {
      repo.write('docs/résumé.md', 'Notes.\nRun calc daily.\n');
      repo.commit('docs: add doc naming calc');

      const res = repo.run(RETIRE_APPLY, args);
      assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
      assert.equal(git(repo, 'branch', '--show-current'), 'workflow/retire-calc');
      assert.equal(readFileSync(join(repo.dir, 'docs/résumé.md'), 'utf8'), expected, args.join(' '));
    } finally {
      repo.cleanup();
    }
  }
});
