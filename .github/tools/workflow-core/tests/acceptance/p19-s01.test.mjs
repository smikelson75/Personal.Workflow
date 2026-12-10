import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const RETIRE_APPLY = '.github/skills/retire-product/scripts/retire-apply.mjs';
const DEST_DIR = '.github/tools/workflow-core/tests/acceptance';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

// A spec-valid fold of glossary-alignment (Oracle `tests/ga`) into workflow-core
// (Oracle `.github/tools/workflow-core/tests`, with an `acceptance/` folder).
// `suites` maps outgoing-Oracle file paths to their text; `extra` adds files outside any Oracle.
function setupFoldRepo(suites, extra = {}) {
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
      '### R32 - Skill files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/work-planner/SKILL.md`.',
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
  for (const [path, text] of Object.entries(suites)) repo.write(path, text);
  for (const [path, text] of Object.entries(extra)) repo.write(path, text);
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
      '| P01 | Init | completed | R32 | |',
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

function runSuite(repo, rel) {
  return spawnSync(process.execPath, ['--test', rel], { cwd: repo.dir, encoding: 'utf8' });
}

function assertRolledBack(repo, mainSha) {
  assert.equal(git(repo, 'branch', '--show-current'), 'main');
  assert.equal(git(repo, 'rev-parse', 'HEAD'), mainSha);
  assert.equal(git(repo, 'branch', '--list', 'workflow/retire-glossary-alignment'), '');
  assert.equal(git(repo, 'status', '--porcelain'), '');
}

test('[R142-10] a moved suite whose root comes from resolve(import.meta.dirname, ...) still reaches the repo root and passes', () => {
  const suite = [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { existsSync } from 'node:fs';",
    "import { join, resolve } from 'node:path';",
    '',
    "const REPO = resolve(import.meta.dirname, '..', '..');",
    '',
    "test('[R32-01] reads the glossary', () => {",
    "  assert.ok(existsSync(join(REPO, '.workflow', 'language.md')));",
    '});',
    '',
  ].join('\n');
  const repo = setupFoldRepo({ 'tests/ga/s01.test.mjs': suite });
  try {
    assert.equal(runSuite(repo, 'tests/ga/s01.test.mjs').status, 0, 'fixture suite must pass before the move');

    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);

    const moved = `${DEST_DIR}/glossary-alignment-s01.test.mjs`;
    const text = readFileSync(join(repo.dir, moved), 'utf8');
    assert.ok(text.includes("const REPO = resolve(import.meta.dirname, '..', '..', '..', '..', '..');"), text);

    const run = runSuite(repo, moved);
    assert.equal(run.status, 0, `moved suite failed:\n${run.stdout}\n${run.stderr}`);
  } finally {
    repo.cleanup();
  }
});

test('[R142-11] a moved suite rewrites static, dynamic, and URL references to unmoved and moved files, and leaves other strings unchanged', () => {
  const suite = [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { existsSync } from 'node:fs';",
    "import { fileURLToPath } from 'node:url';",
    "import { LIB } from '../../tools/lib.mjs';",
    "import { HELP } from './helper.mjs';",
    '',
    "const ROOT = new URL('../../', import.meta.url);",
    "const NOTE = '../not-a-path';",
    '',
    "test('[R32-01] references resolve', async () => {",
    "  assert.equal(LIB, 'lib');",
    "  assert.equal(HELP, 'help');",
    "  assert.ok(existsSync(fileURLToPath(new URL('.workflow/language.md', ROOT))));",
    "  const dyn = await import('../../tools/lib.mjs');",
    "  assert.equal(dyn.LIB, 'lib');",
    "  assert.equal(NOTE, '../not-a-path');",
    '});',
    '',
  ].join('\n');
  const repo = setupFoldRepo(
    {
      'tests/ga/s01.test.mjs': suite,
      'tests/ga/helper.mjs': "// shared by R32-01\nexport const HELP = 'help';\n",
    },
    { 'tools/lib.mjs': "export const LIB = 'lib';\n" },
  );
  try {
    assert.equal(runSuite(repo, 'tests/ga/s01.test.mjs').status, 0, 'fixture suite must pass before the move');

    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);

    const moved = `${DEST_DIR}/glossary-alignment-s01.test.mjs`;
    const text = readFileSync(join(repo.dir, moved), 'utf8');
    assert.ok(text.includes("import { LIB } from '../../../../../tools/lib.mjs';"), text);
    assert.ok(text.includes("import { HELP } from './glossary-alignment-helper.mjs';"), text);
    assert.ok(text.includes("const ROOT = new URL('../../../../../', import.meta.url);"), text);
    assert.ok(text.includes("const dyn = await import('../../../../../tools/lib.mjs');"), text);
    assert.ok(text.includes("const NOTE = '../not-a-path';"), text);
    assert.ok(existsSync(join(repo.dir, `${DEST_DIR}/glossary-alignment-helper.mjs`)));

    const run = runSuite(repo, moved);
    assert.equal(run.status, 0, `moved suite failed:\n${run.stdout}\n${run.stderr}`);
  } finally {
    repo.cleanup();
  }
});

test('[R142-12] a moved suite that references a file the plan drops stops as retire-step-failed (move-suite-paths) and rolls back', () => {
  const suite = [
    "import { test } from 'node:test';",
    "import { HELP } from './helper.mjs';",
    "test('[R32-01] uses helper', () => { if (HELP !== 'help') throw new Error('x'); });",
    '',
  ].join('\n');
  const repo = setupFoldRepo({
    'tests/ga/s01.test.mjs': suite,
    'tests/ga/helper.mjs': "export const HELP = 'help';\n",
  });
  try {
    const mainSha = git(repo, 'rev-parse', 'HEAD');
    const res = repo.run(RETIRE_APPLY, [
      'apply',
      'glossary-alignment',
      'into',
      'workflow-core',
      '--override',
      'tests/ga/helper.mjs -> drop',
    ]);
    assert.equal(res.status, 3, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(res.stdout.includes('retire-step-failed (move-suite-paths)'), res.stdout);
    assert.ok(res.stdout.includes('tests/ga/s01.test.mjs'), res.stdout);
    assert.ok(res.stdout.includes('line 2'), res.stdout);
    assert.ok(res.stdout.includes('tests/ga/helper.mjs is dropped'), res.stdout);
    assertRolledBack(repo, mainSha);
    assert.ok(existsSync(join(repo.dir, 'tests/ga/s01.test.mjs')));
  } finally {
    repo.cleanup();
  }
});

test('[R142-13] a moved suite that references a folder inside the outgoing Oracle stops as retire-step-failed (move-suite-paths) and rolls back', () => {
  const suite = [
    "import { test } from 'node:test';",
    "import { readFileSync } from 'node:fs';",
    "import { join, resolve } from 'node:path';",
    "const FIX = resolve(import.meta.dirname, 'fixtures');",
    "test('[R32-01] reads fixture', () => { JSON.parse(readFileSync(join(FIX, 'a.json'), 'utf8')); });",
    '',
  ].join('\n');
  const repo = setupFoldRepo({
    'tests/ga/s01.test.mjs': suite,
    'tests/ga/fixtures/a.json': '{ "id": "R32-01" }\n',
  });
  try {
    const mainSha = git(repo, 'rev-parse', 'HEAD');
    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 3, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(res.stdout.includes('retire-step-failed (move-suite-paths)'), res.stdout);
    assert.ok(res.stdout.includes('tests/ga/s01.test.mjs'), res.stdout);
    assert.ok(res.stdout.includes('line 4'), res.stdout);
    assert.ok(res.stdout.includes('tests/ga/fixtures is a moved folder'), res.stdout);
    assertRolledBack(repo, mainSha);
  } finally {
    repo.cleanup();
  }
});
