// P52 S06: a `Claim fix` Card starts no `Review` round and no second mutation run. `phase-step.mjs` and
// `review-round.mjs` are driven as child processes in a temporary repository; the skill and agent text is read only
// through the markers that the scenarios name.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id, SCRIPT, SUITE } from '../../support/gate-repo.mjs';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const PHASE_STEP = 'core/skills/pull-work/scripts/phase-step.mjs';
const REVIEW_ROUND = 'core/skills/pull-work/scripts/review-round.mjs';
const SKILL = 'core/skills/pull-work/SKILL.md';
const PHASE_LEAD = 'core/agents/phase-lead.agent.md';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';

const BUILD_CARD = { id: 'S01', title: 'total', kind: 'build', files: 'edit `src/total.mjs`' };
const REGRESSION_CARD = {
  id: 'S08',
  title: 'Regression cases for S09',
  kind: 'test-fix',
  scope: 'regression',
  files: 'edit `tests/calc/claim.test.mjs`',
};
const claimCard = (card, defect) => ({
  id: card,
  title: `Claim fix: ${defect}`,
  kind: 'fix',
  files: 'edit `src/total.mjs`',
});
const NEGATIVE = claimCard('S09', 'negative length');
const UNSORTED = claimCard('S10', 'unsorted input');

function cardText({ id: card, title, kind, scope, files }) {
  return [
    `## ${card} - ${title}`,
    '',
    `- **Kind:** ${kind}`,
    ...(scope ? [`- **Scope:** ${scope}`] : []),
    `- **Goal:** ${title}`,
    `- **Files:** ${files}`,
    '',
  ].join('\n');
}

function phaseFile(cards) {
  return [
    '# P04 - work',
    '',
    '- **Outcome:** work',
    '- **Harness:**',
    '  - run: `node --test`; select `--test-name-pattern="<ids>"`; exclude with `--test-skip-pattern="<regex>"`',
    '- **Gate:**',
    `  - suite: \`${SUITE}\``,
    `  - traceability: \`node ${SCRIPT} trace calc P04\` ${id('R3', '01')}`,
    '  - mutation: acme-mut (node-esm)',
    '',
    ...cards.map(cardText),
  ].join('\n');
}

// The `calc` Plan of a gating P04. A Card without a `status` is `completed`.
function calcPlan(cards) {
  return [
    '# calc plan',
    '',
    '- Lane: standard',
    '- Next: gate P04',
    '- Tests locked: `1234567`',
    '- Oracle: `tests/calc`',
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    '| P04 | work | gating | R3 | [phase-04](phase-04.md) |',
    '',
    '## P04 slices',
    '',
    '| # | Slice | Status |',
    '|---|-------|--------|',
    ...cards.map((card) => `| ${card.id} | ${card.title} | ${card.status ?? 'completed'} |`),
    '',
  ].join('\n');
}

function commitCards(repo, cards, subject) {
  repo.write(PHASE, phaseFile(cards));
  repo.write(PLAN, calcPlan(cards));
  return repo.commit(subject);
}

function statePath(repo) {
  return join(repo.results('P04'), 'state.json');
}

// The base of the scenarios: S01 `completed`, the review commit, and, unless `record` is false, a record whose mutation
// step ended at that commit. With `record: false` a commit of the mutation step stands instead.
function withBase({ record = true }, body) {
  const repo = gateRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', '# calc spec\n');
    repo.write('src/total.mjs', 'export const total = (rows) => rows.length;\n');
    repo.tests('tests/unit/total.test.mjs', [{ title: 'total of none' }]);
    commitCards(repo, [BUILD_CARD], 'feat(calc): add total');
    repo.write('.workflow/notes.md', 'review done\n');
    const head = repo.commit('docs(calc): complete P04 review');
    if (record) {
      mkdirSync(repo.results('P04'), { recursive: true });
      const state = { version: 2, mutation: { head, state: 'ended', addon: null }, suite: null, late: null };
      writeFileSync(statePath(repo), `${JSON.stringify(state)}\n`);
    } else {
      repo.write('.workflow/notes.md', 'mutation round done\n');
      repo.commit('docs(calc): record P04 mutation round');
    }
    body(repo);
  } finally {
    repo.cleanup();
  }
}

function changeTotal(repo, expression) {
  repo.write('src/total.mjs', `export const total = (rows) => ${expression};\n`);
}

function run(cwd, script, args) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [join(repoRoot, script), ...args], { cwd, encoding: 'utf8', env });
  return { status: res.status, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
}

const step = (repo) => run(repo.dir, PHASE_STEP, ['calc', 'P04']);

function assertStep(repo, line, message) {
  assert.deepEqual(step(repo), { status: 0, lines: [line] }, message);
}

// The lines of the `## <name>` section of a Markdown file; the heading may go on with ` (...)`.
function section(path, name) {
  const all = lines(path);
  const start = all.findIndex((line) => line === `## ${name}` || line.startsWith(`## ${name} (`));
  assert.ok(start >= 0, `${path} has the section ## ${name}`);
  const next = all.findIndex((line, index) => index > start && line.startsWith('## '));
  return all.slice(start + 1, next < 0 ? all.length : next);
}

function onlyLine(list, start) {
  const hits = list.filter((line) => line.startsWith(start));
  assert.equal(hits.length, 1, `one line starts "${start}"`);
  return hits[0];
}

const settleLine = () => onlyLine(section(SKILL, 'Mutation Fix Rounds'), '- Settle:');

test('[R204-07] after a completed Claim fix Card the next step is the full suite', () => {
  for (const record of [true, false]) {
    withBase({ record }, (repo) => {
      changeTotal(repo, 'Math.max(rows.length, 0)');
      commitCards(repo, [BUILD_CARD, NEGATIVE], 'fix(calc): reject a negative length');
      const message = record ? 'record ended at the review commit' : 'record gone, mutation round commit before S09';
      assertStep(repo, 'Step: suite', message);
    });
  }
});

test('[R204-08] an open Claim fix Card or regression Card is still the cards step', () => {
  const cases = [
    { name: 'S09 planned', cards: [{ ...NEGATIVE, status: 'planned' }] },
    { name: 'S09 ready', cards: [{ ...NEGATIVE, status: 'ready' }] },
    {
      name: 'regression Card S08 planned',
      cards: [
        { ...REGRESSION_CARD, status: 'planned' },
        { ...NEGATIVE, status: 'planned' },
      ],
    },
  ];
  for (const { name, cards } of cases) {
    withBase({}, (repo) => {
      commitCards(repo, [BUILD_CARD, ...cards], 'docs(calc): plan P04 claim fixes');
      assertStep(repo, 'Step: cards', name);
    });
  }
});

test('[Q-no-round-for-a-rejected-claim] claim fixes bring no review and no mutation step; a build Card does', () => {
  withBase({}, (repo) => {
    const cards = [REGRESSION_CARD, NEGATIVE, UNSORTED].map((card) => ({ ...card, status: 'planned' }));
    const all = () => [BUILD_CARD, ...cards];
    const outputs = [];
    const record = (name) => outputs.push({ name, ...step(repo) });
    const complete = (index, subject) => {
      cards[index] = { ...cards[index], status: 'completed' };
      commitCards(repo, all(), subject);
      record(subject);
    };

    commitCards(repo, all(), 'docs(calc): plan P04 claim fixes');
    record('planned');
    repo.tests('tests/calc/claim.test.mjs', [{ title: 'negative length is rejected' }]);
    complete(0, 'test(calc): add regression cases for S09');
    changeTotal(repo, 'Math.max(rows.length, 0)');
    complete(1, 'fix(calc): reject a negative length');
    changeTotal(repo, 'Math.max([...rows].sort().length, 0)');
    complete(2, 'fix(calc): sort the input');

    for (const { name, status, lines: printed } of outputs) {
      assert.equal(status, 0, name);
      assert.doesNotMatch(printed.join('\n'), /review|mutation/, name);
    }
    assert.deepEqual(outputs.at(-1).lines, ['Step: suite'], 'after the last claim fix Card');

    changeTotal(repo, 'Math.round(rows.length)');
    const build = { id: 'S11', title: 'rounding', kind: 'build', files: 'edit `src/total.mjs`' };
    commitCards(repo, [...all(), build], 'feat(calc): add rounding');
    const after = step(repo);
    assert.equal(after.status, 0, 'with a completed build Card');
    assert.equal(after.lines.length, 1, 'with a completed build Card');
    assert.ok(after.lines[0].startsWith('Step: review refix '), `with a completed build Card: ${after.lines[0]}`);
  });
});

test('[R146-09] a Claim fix Card counts as no Review round and Settle opens none', () => {
  const repo = tempRepo();
  try {
    const preFix = '1234567';
    const card = (cardId, title) =>
      [`## ${cardId} - ${title}`, '', '- **Kind:** fix', `- **Pre-fix:** ${preFix}`, ''].join('\n');
    repo.write(
      PHASE,
      ['# P04 - work', '', card('S08', 'Review round 5 fix: a'), card('S09', 'Claim fix: b')].join('\n'),
    );
    assert.deepEqual(run(repo.dir, REVIEW_ROUND, ['status', 'calc', 'P04']), {
      status: 0,
      lines: [`Review: refix ${preFix}`, 'Review round: 5 of 5'],
    });
  } finally {
    repo.cleanup();
  }
  assert.ok(!settleLine().includes('review-round.mjs open'), '- Settle: line still holds: review-round.mjs open');
});

test('[R204-09] the Settle line names the Claim fix Card, its commit, the lock, and the next step', () => {
  const line = settleLine();
  const markers = [
    '## SNN - Claim fix: <defect class>',
    'Restores: review - ',
    '- **Pre-fix:**',
    'docs(<slug>): plan PNN claim fixes',
    'no `Review` round',
    'no second mutation run',
    '- Lock first:',
    'Next: gate PNN',
  ];
  for (const marker of markers) {
    assert.ok(line.includes(marker), `- Settle: line lacks: ${marker}`);
  }
});

test('[R204-10] phase-lead keeps open for what the spec does not answer and gives one Card per defect class', () => {
  const claims = section(PHASE_LEAD, 'Rejected claims');
  const open = onlyLine(claims, '- `open`');
  assert.ok(open.includes('the spec does not answer'), '`open` bullet lacks: the spec does not answer');
  assert.ok(claims.join('\n').includes('one Card per defect class'), 'section lacks: one Card per defect class');
});
