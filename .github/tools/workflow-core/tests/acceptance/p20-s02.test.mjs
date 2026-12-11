import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST = '.github/skills/retire-product/scripts/blast-radius.mjs';
const DEST_DIR = '.github/tools/workflow-core/tests/acceptance';
const SUITE = 'tests/ga/p01-s01.test.mjs';
const CORE_DEST = `${DEST_DIR}/glossary-alignment-p01-s01.test.mjs`;
const WALK_DOC = 'docs/' + 'walkthrough-node.md';
const TITLES = { R29: 'Alpha rule', R30: 'Beta rule', R31: 'Gamma rule', R32: 'Delta rule', R35: 'Zeta rule' };

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function spec(slug, session, rids, machineRead) {
  const out = [`# Behavior Spec - ${slug}`, '', '## Sources', `- ${session}`, '', '## Requirements'];
  for (const rid of rids) {
    out.push(`### ${rid} - ${TITLES[rid] ?? `Rule ${rid}`}`, '- Rules:');
    out.push(machineRead ? '  - Check `.github/skills/work-planner/SKILL.md`.' : '  - Plain rule.');
    out.push('');
  }
  return out.join('\n');
}

function planText(slug, oracle, sha, locked) {
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Next: done',
    `- Oracle: \`${oracle}\``,
    ...(locked ? [`- Tests locked: \`${sha}\``] : []),
    `- Reconciled: \`${sha}\``,
    '',
    '## Phases',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    '| P01 | Init | completed | R1 | |',
    '',
  ].join('\n');
}

// Spec-valid fold of glossary-alignment (Oracle `tests/ga`) into workflow-core
// (Oracle `.github/tools/workflow-core/tests` with an `acceptance/` folder), and
// optionally a second target workflow-check (Oracle `tests/wc`).
function setupFoldRepo({ outgoing, files, coreRids = ['R1'], check = false, checkRids = ['R2'] }) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/sessions/context-2026-11-20-1000.md', '# Context\n\nGlossary session.\n');
  repo.write('.workflow/sessions/context-2026-10-01-0900.md', '# Context\n\nCore session.\n');
  repo.write('.workflow/specs/glossary-alignment-spec.md', spec('glossary-alignment', 'context-2026-11-20-1000.md', outgoing, true));
  repo.write('.workflow/specs/workflow-core-spec.md', spec('workflow-core', 'context-2026-10-01-0900.md', coreRids, false));
  if (check) repo.write('.workflow/specs/workflow-check-spec.md', spec('workflow-check', 'context-2026-10-01-0900.md', checkRids, false));
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  repo.write(`${DEST_DIR}/p01.test.mjs`, "import { test } from 'node:test';\ntest('[R1-01] ok', () => {});\n");
  if (check) repo.write('tests/wc/p01.test.mjs', "import { test } from 'node:test';\ntest('[R2-01] ok', () => {});\n");
  repo.commit('chore: init specs');
  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write('.workflow/plans/glossary-alignment/plan.md', planText('glossary-alignment', 'tests/ga', sha, false));
  repo.write('.workflow/plans/workflow-core/plan.md', planText('workflow-core', '.github/tools/workflow-core/tests', sha, true));
  if (check) repo.write('.workflow/plans/workflow-check/plan.md', planText('workflow-check', 'tests/wc', sha, true));
  repo.commit('chore: init plans');
  return repo;
}

// Lines of a suite text with `placed` entries ({ line: text }) and filler comments elsewhere.
function suiteText(placed, total = 0) {
  const last = Math.max(total, ...Object.keys(placed).map(Number));
  const out = [];
  for (let n = 1; n <= last; n++) out.push(placed[n] ?? `// filler ${n}`);
  return `${out.join('\n')}\n`;
}

function plan(repo, args) {
  const res = repo.run(BLAST, ['plan', ...args]);
  assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
  return res.stdout.split(/\r?\n/);
}

function section(lines, header, next) {
  const from = lines.indexOf(header);
  const to = lines.indexOf(next);
  assert.ok(from >= 0, `missing "${header}" in:\n${lines.join('\n')}`);
  assert.ok(to > from, `missing "${next}" after "${header}" in:\n${lines.join('\n')}`);
  return lines.slice(from + 1, to);
}

function row(lines, path) {
  const rows = section(lines, 'Move:', 'Keep:').filter((l) => l.startsWith(`- ${path} -> `));
  assert.equal(rows.length, 1, `expected one Move row for ${path} in:\n${lines.join('\n')}`);
  return rows[0];
}

function gaFixture() {
  return setupFoldRepo({
    outgoing: ['R29', 'R30'],
    files: {
      [SUITE]: suiteText({
        1: "import { test } from 'node:test';",
        2: "test('[R29-01] a', () => {});",
        3: "test('[R30-01] b', () => {});",
        153: `const DOC = '${WALK_DOC}';`,
      }),
    },
  });
}

test('[R141-14] a Move suite holding a docs path string on line 153 breaks R139 and nothing is left untested', () => {
  const repo = gaFixture();
  try {
    const lines = plan(repo, ['glossary-alignment', 'into', 'workflow-core']);
    assert.equal(
      row(lines, SUITE),
      `- ${SUITE} -> workflow-core ${CORE_DEST} - breaks: R139 ${WALK_DOC} line 153`,
    );
    assert.deepEqual(section(lines, 'Untested after fold:', 'Unfinished work:'), ['- none', '']);
  } finally {
    repo.cleanup();
  }
});

test('[R141-15] repeated R139 strings group lines per value, ordered by first line', () => {
  const repo = setupFoldRepo({
    outgoing: ['R29'],
    files: {
      [SUITE]: suiteText({
        1: '// [R29-01]',
        3: 'const a = "docs";',
        5: "const b = 'packages/x/README.md';",
        9: "const c = 'docs';",
      }),
    },
  });
  try {
    const lines = plan(repo, ['glossary-alignment', 'into', 'workflow-core']);
    assert.equal(
      row(lines, SUITE),
      `- ${SUITE} -> workflow-core ${CORE_DEST} - breaks: R139 docs line 3, 9; R139 packages/x/README.md line 5`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R141-16] a mutation tool word under .github/ breaks R126, and not when the suite moves to workflow-check', () => {
  const word = 'Stry' + 'ker';
  const files = { [SUITE]: suiteText({ 1: '// [R29-01]', 40: `// uses ${word} here` }) };

  const toCore = setupFoldRepo({ outgoing: ['R29'], files });
  try {
    const lines = plan(toCore, ['glossary-alignment', 'into', 'workflow-core']);
    assert.equal(row(lines, SUITE), `- ${SUITE} -> workflow-core ${CORE_DEST} - breaks: R126 ${word} line 40`);
  } finally {
    toCore.cleanup();
  }

  const toCheck = setupFoldRepo({ outgoing: ['R29'], files, check: true });
  try {
    const lines = plan(toCheck, [
      'glossary-alignment', 'into', 'workflow-core,', 'workflow-check',
      '--override', 'R29 -> move workflow-check', '--override', `${SUITE} -> move workflow-check`,
    ]);
    const found = row(lines, SUITE);
    assert.equal(found, `- ${SUITE} -> workflow-check tests/wc/glossary-alignment-p01-s01.test.mjs`);
    assert.ok(!lines.some((l) => l.includes('breaks:')), lines.join('\n'));
  } finally {
    toCheck.cleanup();
  }
});

test('[R141-17] a scenario ID of a dropped R# keeps the suite a Move row and breaks scenario', () => {
  const repo = setupFoldRepo({
    outgoing: ['R31', 'R35'],
    files: { [SUITE]: suiteText({ 1: '// [R31-01]', 60: '// [R35-02]' }) },
  });
  try {
    const lines = plan(repo, ['glossary-alignment', 'into', 'workflow-core', '--override', 'R35 -> drop']);
    assert.equal(row(lines, SUITE), `- ${SUITE} -> workflow-core ${CORE_DEST} - breaks: scenario R35-02 (drop) line 60`);
  } finally {
    repo.cleanup();
  }
});

test('[R141-18] scenario IDs of another target or unknown R#s break scenario; IDs already in the target do not', () => {
  const repo = setupFoldRepo({
    outgoing: ['R31', 'R32'],
    coreRids: ['R1', 'R13'],
    check: true,
    files: {
      [SUITE]: suiteText({ 1: '// [R31-01]', 2: '// [R13-01]', 7: '// [R32-01]', 8: '// [R99-01]' }),
    },
  });
  try {
    const lines = plan(repo, [
      'glossary-alignment', 'into', 'workflow-core,', 'workflow-check', '--override', 'R32 -> move workflow-check',
    ]);
    const found = row(lines, SUITE);
    assert.ok(found.startsWith(`- ${SUITE} -> workflow-core ${CORE_DEST}`), found);
    assert.ok(
      found.endsWith(' - breaks: scenario R32-01 (moves to workflow-check) line 7; scenario R99-01 (unknown) line 8'),
      found,
    );
    assert.ok(!found.includes('R13-01'), found);
  } finally {
    repo.cleanup();
  }
});

test('[R141-19] a broken support file flags itself and every Move suite that references it', () => {
  const helper = 'tests/ga/support/helper.mjs';
  const repo = setupFoldRepo({
    outgoing: ['R29'],
    files: {
      [helper]: "export const a = 1;\nexport const b = 'README.md';\n",
      [SUITE]: suiteText({ 1: "import { a } from './support/helper.mjs';", 2: '// [R29-01] uses a' }),
    },
  });
  try {
    const lines = plan(repo, ['glossary-alignment', 'into', 'workflow-core']);
    assert.equal(
      row(lines, helper),
      `- ${helper} -> workflow-core ${DEST_DIR}/glossary-alignment-helper.mjs - breaks: R139 README.md line 2`,
    );
    assert.equal(row(lines, SUITE), `- ${SUITE} -> workflow-core ${CORE_DEST} - breaks: via ${helper}`);
  } finally {
    repo.cleanup();
  }
});

test('[R141-20] dropping the only suite clears breaks and lists the moved R#s as untested, after Drop and before Unfinished work', () => {
  const repo = gaFixture();
  try {
    const lines = plan(repo, ['glossary-alignment', 'into', 'workflow-core', '--override', `${SUITE} -> drop`]);
    assert.ok(section(lines, 'Drop:', 'Untested after fold:').includes(`- ${SUITE}`), lines.join('\n'));
    assert.ok(!lines.some((l) => l.includes('breaks:')), lines.join('\n'));
    assert.deepEqual(section(lines, 'Untested after fold:', 'Unfinished work:'), [
      '- R29 - Alpha rule -> workflow-core',
      '- R30 - Beta rule -> workflow-core',
      '',
    ]);
  } finally {
    repo.cleanup();
  }
});
