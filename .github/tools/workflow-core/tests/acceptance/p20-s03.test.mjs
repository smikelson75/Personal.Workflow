import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST = '.github/skills/retire-product/scripts/blast-radius.mjs';
const RETIRE_APPLY = '.github/skills/retire-product/scripts/retire-apply.mjs';
const SKILL = '.github/skills/retire-product/SKILL.md';
const DEST_DIR = '.github/tools/workflow-core/tests/acceptance';
const SUITE = 'tests/ga/p01-s01.test.mjs';
const REFUSAL = 'Approval refused: 1 Move rows break target rules; change each to -> drop, or cancel.';
const WALK_DOC = 'docs/' + 'walkthrough-node.md';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

// The R141-14 fixture: Move suite holds the only R29 and R30 scenarios and
// the quoted `WALK_DOC` path on line 153 (its only quoted string).
function suiteText() {
  const lines = [
    "import { test } from 'node:test';",
    "test('[R29-01] first', () => {});",
    "test('[R30-01] second', () => {});",
  ];
  // pad with comment lines (no quoted strings) up to line 152
  while (lines.length < 152) lines.push('// filler');
  lines.push(`const DOC = '${WALK_DOC}';`);
  lines.push('');
  return lines.join('\n');
}

function setupFoldRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/sessions/context-2026-11-20-1000.md', '# Context\n\nGlossary session.\n');
  repo.write('.workflow/sessions/context-2026-10-01-0900.md', '# Context\n\nCore session.\n');
  repo.write(
    '.workflow/specs/glossary-alignment-spec.md',
    [
      '# Behavior Spec - glossary-alignment',
      '',
      '## Sources',
      '- context-2026-11-20-1000.md',
      '',
      '## Requirements',
      '### R29 - Skill files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/work-planner/SKILL.md`.',
      '',
      '### R30 - Agent files use canonical terms',
      '- Rules:',
      '  - Check `.github/agents/work-planner.agent.md`.',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/specs/workflow-core-spec.md',
    [
      '# Behavior Spec - workflow-core',
      '',
      '## Sources',
      '- context-2026-10-01-0900.md',
      '',
      '## Requirements',
      '### R1 - Core routing',
      '- Rules:',
      '  - `.github/skills/work-planner/SKILL.md` coordinates routing.',
      '',
    ].join('\n'),
  );
  repo.write(SUITE, suiteText());
  repo.write(`${DEST_DIR}/p01.test.mjs`, "import { test } from 'node:test';\ntest('[R1-01] ok', () => {});\n");
  repo.commit('chore: init specs');

  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write(
    '.workflow/plans/glossary-alignment/plan.md',
    [
      '# glossary-alignment plan',
      '',
      '- Spec: [glossary-alignment-spec.md](../../specs/glossary-alignment-spec.md)',
      '- Next: done',
      '- Oracle: `tests/ga`',
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R29, R30 | |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/workflow-core/plan.md',
    [
      '# workflow-core plan',
      '',
      '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
      '- Next: done',
      '- Oracle: `.github/tools/workflow-core/tests`',
      `- Tests locked: \`${sha}\``,
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R1 | |',
      '',
    ].join('\n'),
  );
  repo.commit('chore: init plans');
  return repo;
}

function snapshot(repo) {
  return {
    status: git(repo, 'status', '--porcelain'),
    head: git(repo, 'rev-parse', 'HEAD'),
    branches: git(repo, 'branch', '--list'),
    current: git(repo, 'branch', '--show-current'),
  };
}

function dropSection(stdout) {
  const m = stdout.match(/^Drop:\n([\s\S]*?)(?:\n\n|(?![\s\S]))/m);
  return m ? m[1] : '';
}

test('[R141-21] approve while a Move row breaks target rules exits 3 with the refusal first and changes nothing', () => {
  const repo = setupFoldRepo();
  try {
    const before = snapshot(repo);
    const res = repo.run(BLAST, ['plan', 'glossary-alignment', 'into', 'workflow-core', '--approve']);
    assert.equal(res.status, 3, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.equal(res.stdout.split('\n')[0], REFUSAL, res.stdout);
    assert.ok(res.stdout.includes('Retire glossary-alignment into workflow-core'), res.stdout);
    assert.ok(res.stdout.includes(`breaks: R139 ${WALK_DOC} line 153`), res.stdout);
    assert.deepEqual(snapshot(repo), before);
  } finally {
    repo.cleanup();
  }
});

test('[R141-22] approve with the broken suite changed to -> drop exits 0 and prints no refusal', () => {
  const repo = setupFoldRepo();
  try {
    const res = repo.run(BLAST, [
      'plan', 'glossary-alignment', 'into', 'workflow-core',
      '--override', `${SUITE} -> drop`,
      '--approve',
    ]);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(res.stdout.includes('Retire glossary-alignment into workflow-core'), res.stdout);
    assert.ok(!res.stdout.includes('Approval refused'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-23] -> move onto a target whose rules the file breaks exits 3, names the findings, and leaves the suite under Drop', () => {
  const repo = setupFoldRepo();
  try {
    const res = repo.run(BLAST, [
      'plan', 'glossary-alignment', 'into', 'workflow-core',
      '--override', `${SUITE} -> drop`,
      '--override', `${SUITE} -> move workflow-core`,
    ]);
    assert.equal(res.status, 3, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(
      res.stdout.includes(`${SUITE} breaks workflow-core rules: R139 ${WALK_DOC} line 153`),
      res.stdout,
    );
    assert.ok(dropSection(res.stdout).includes(SUITE), res.stdout);
    assert.ok(!/ - breaks: /.test(res.stdout), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-24] retire-apply apply refuses while a Move row breaks target rules, exits 3, and leaves clean main', () => {
  const repo = setupFoldRepo();
  try {
    const before = snapshot(repo);
    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 3, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(res.stdout.includes(REFUSAL), res.stdout);
    assert.equal(git(repo, 'branch', '--list', 'workflow/retire-glossary-alignment'), '');
    assert.equal(git(repo, 'branch', '--show-current'), 'main');
    assert.deepEqual(snapshot(repo), before);
    assert.equal(before.status, '');
  } finally {
    repo.cleanup();
  }
});

test('[R141-25] SKILL.md ## Approval holds the --approve plan command and the Approval refused: marker', () => {
  const text = readFileSync(SKILL, 'utf8').replace(/\r\n/g, '\n');
  const m = text.match(/^## Approval\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
  assert.ok(m, '## Approval section missing');
  const section = m[1];
  assert.ok(
    section.includes('node .github/skills/retire-product/scripts/blast-radius.mjs plan <arguments> --approve'),
    section,
  );
  assert.ok(section.includes('Approval refused:'), section);
});
