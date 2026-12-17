import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, tempRepo } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';
const PHASE_FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';
const TEST_AUTHOR = '.github/agents/test-author.agent.md';
const SCRIPT = '.github/skills/pull-work/scripts/oracle-edit.mjs';

const norm = (s) => s.replace(/`/g, '').toLowerCase();

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" section`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

function lineWith(sectionLines, start, markers) {
  const row = sectionLines.find((l) => l.startsWith(start));
  assert.ok(row !== undefined, `section must have a line starting "${start}"`);
  const n = norm(row);
  for (const m of markers) {
    assert.ok(n.includes(norm(m)), `line starting "${start}" must contain: ${m}`);
  }
  return n;
}

const repair = () => section(PULL_WORK, '## Fixture Repair');

test('[R147-27] Fixture Repair step 2 runs oracle-edit check before done-when own, and step 3 runs test-reviewer only after both pass, never in parallel', () => {
  const s2 = lineWith(repair(), '2.', [
    'oracle-edit.mjs check <slug> <SNN>',
    'done-when.mjs own <slug> <PNN> <SNN>',
  ]);
  assert.ok(
    s2.indexOf('oracle-edit.mjs check <slug> <snn>') < s2.indexOf('done-when.mjs own <slug> <pnn> <snn>'),
    'step 2 must name the edit check before done-when own',
  );
  lineWith(repair(), '3.', ['test-reviewer', 'only after both pass', 'never in parallel']);
});

test('[R147-28] Tag retry line names exit 1, both misses, keeps the draft, test-author, once more, and the Brief line', () => {
  lineWith(repair(), '- Tag retry:', [
    'exit 1',
    'has no new case',
    'is not in Adds',
    'keeps the draft',
    'test-author',
    'once more',
    'Tag retry: SNN - <miss>[; <miss>...]',
  ]);
});

test('[Q-bounded-tag-retry] Tag retry line says at most once per Card in a run and asks the Developer nothing', () => {
  lineWith(repair(), '- Tag retry:', ['at most once per Card in a run', 'asks the Developer nothing']);
});

test('[R147-29] Reject line rejects any other miss at once and gives the Card the check miss lines when no reviewer ran', () => {
  lineWith(repair(), '- Reject:', ['any other miss', 'at once', 'miss lines', 'no reviewer']);
});

test('[R147-30] PHASE-FORMAT Fixture Repair Check names done-when.mjs own and holds no gate suite', () => {
  const body = norm(section(PHASE_FORMAT, '## Fixture Repair Check').join('\n'));
  assert.ok(body.includes('done-when.mjs own <slug> <pnn> <snn>'), 'must name done-when.mjs own <slug> <PNN> <SNN>');
  assert.ok(!body.includes('gate suite'), 'must not hold "gate suite"');
});

test('[R147-31] test-author Scope: regression bullet says titles hold the ID as a literal tag, never built by a loop, template, or concatenation', () => {
  const row = lines(TEST_AUTHOR).find((l) => l.includes('Scope: regression') && l.includes('Adds'));
  assert.ok(row !== undefined, 'test-author must have a Scope: regression bullet naming Adds');
  const n = norm(row);
  for (const m of ['literal tag', 'never built by a loop, template, or concatenation']) {
    assert.ok(n.includes(m), `Scope: regression bullet must contain: ${m}`);
  }
});

const header = [
  '# P04 - calc phase',
  '',
  '- **Outcome:** calc works',
  '- **Harness:**',
  '  - run: `node --test`',
  '  - tag: test title starts with `[R3-01]`',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '',
  '## S09 - Regression cases for S03',
  '',
  '- **Kind:** test-fix',
  '- **Scope:** regression',
  '- **Adds:** R3-05, R3-06',
  '- **Acceptance tests:** `tests/acceptance/p04-s09-regression.test.mjs`',
  '',
].join('\n');

test('[R147-32] a draft that builds titles in a loop gets one has-no-new-case miss per Adds ID', () => {
  const repo = tempRepo();
  try {
    repo.write('README.md', 'calc\n');
    repo.write('tests/acceptance/p04-s02.test.mjs', "import { test } from 'node:test';\ntest('[R3-02] x', () => {});\n");
    const sha = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', `# Plan calc\n\n- Lane: standard\n- Tests locked: \`${sha}\`\n- Oracle: \`tests/acceptance\`\n`);
    repo.write('.workflow/plans/calc/phase-04.md', header);
    repo.commit('plan');
    repo.write(
      'tests/acceptance/p04-s09-regression.test.mjs',
      [
        "import assert from 'node:assert/strict';",
        "import { test } from 'node:test';",
        "for (const id of ['R3-05', 'R3-06']) {",
        '  test(`[${id}] slug is rejected`, () => {',
        '    assert.equal(1, 1);',
        '  });',
        '}',
        '',
      ].join('\n'),
    );
    const res = repo.run(SCRIPT, ['check', 'calc', 'S09']);
    const out = `status=${res.status}\n${res.stdout}\n${res.stderr}`;
    assert.equal(res.status, 1, out);
    const ls = res.stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
    assert.equal(ls.filter((l) => l.endsWith('R3-05 has no new case')).length, 1, out);
    assert.equal(ls.filter((l) => l.endsWith('R3-06 has no new case')).length, 1, out);
  } finally {
    repo.cleanup();
  }
});
