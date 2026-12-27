// P49 S08: `phase-step.mjs` names the next end-of-Phase step, and `gate-suites.mjs landing` names each Phase that no
// standing suite results cover. Both are driven as child processes in a temporary repository.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id, SCRIPT, SUITE } from '../../support/gate-repo.mjs';
import { repoRoot } from '../../support/harness.mjs';

const PHASE_STEP = 'core/skills/pull-work/scripts/phase-step.mjs';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';
const REVIEW_SUBJECT = 'docs(calc): complete P04 review';
const TAG_LINE = '<!-- tracked-doc: calc -->';

const BUILD_CARD = { id: 'S01', title: 'total', kind: 'build', files: 'edit `src/total.mjs`' };

function cardText({ id: card, title, kind, files }) {
  return [`## ${card} - ${title}`, '', `- **Kind:** ${kind}`, `- **Goal:** ${title}`, `- **Files:** ${files}`, ''].join(
    '\n',
  );
}

function phaseFile({ slug = 'calc', phase = 'P04', suite = SUITE, marker = null, cards = [BUILD_CARD] } = {}) {
  return [
    `# ${phase} - work`,
    '',
    '- **Outcome:** work',
    '- **Harness:**',
    '  - run: `node --test`; select `--test-name-pattern="<ids>"`; exclude with `--test-skip-pattern="<regex>"`',
    '- **Gate:**',
    `  - suite: \`${suite}\``,
    ...(marker === null ? [] : [`    - deferral: off - ${marker}`]),
    `  - traceability: \`node ${SCRIPT} trace ${slug} ${phase}\` ${id('R3', '01')}`,
    '  - mutation: acme-mut (node-esm)',
    '',
    ...cards.map(cardText),
  ].join('\n');
}

// The `calc` Plan. A `completed` Phase has no slice table.
function calcPlan({ lane = 'standard', next = 'gate P04', status = 'gating', cards = [BUILD_CARD] } = {}) {
  return [
    '# calc plan',
    '',
    `- Lane: ${lane}`,
    `- Next: ${next}`,
    lane === 'small' ? '- Tests locked: none (small lane)' : '- Tests locked: `1234567`',
    '- Oracle: `tests/calc`',
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    `| P04 | work | ${status} | R3 | [phase-04](phase-04.md) |`,
    '',
    ...(status === 'completed'
      ? []
      : [
          '## P04 slices',
          '',
          '| # | Slice | Status |',
          '|---|-------|--------|',
          ...cards.map((card) => `| ${card.id} | ${card.title} | ${card.status ?? 'completed'} |`),
          '',
        ]),
  ].join('\n');
}

// `calc` P04 on `workflow/calc-p04` with every Card completed and no review commit. `failing` adds an `Oracle` test
// that always fails; `marker` and `suite` shape the P04 Gate line.
function baseRepo({ lane = 'standard', suite = SUITE, marker = null, failing = false } = {}) {
  const repo = gateRepo();
  repo.write(PHASE, phaseFile({ suite, marker }));
  repo.write(PLAN, calcPlan({ lane, next: 'review P04' }));
  repo.write('.workflow/specs/calc-spec.md', '# calc spec\n');
  repo.write('README.md', `# calc\n\nTotals.\n\n${TAG_LINE}\n`);
  repo.write('src/total.mjs', 'export const total = (rows) => rows.length;\n');
  repo.tests('tests/unit/total.test.mjs', [{ title: 'total of none' }]);
  if (failing) repo.tests('tests/calc/guard.test.mjs', [{ title: `[${id('R1', '04')}] guard`, fail: true }]);
  repo.commit('feat(calc): add total');
  return repo;
}

// Commits the completion of `Review` and returns its sha.
function review(repo, { lane = 'standard', cards = [BUILD_CARD] } = {}) {
  repo.write(PLAN, calcPlan({ lane, cards }));
  return repo.commit(REVIEW_SUBJECT);
}

function writeState(repo, record, phase = 'P04') {
  const folder = repo.results(phase);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'state.json'), `${JSON.stringify(record)}\n`);
}

// A record whose mutation step ended at HEAD with no run, as a skipped or `none` line records it.
function mutationEnded(repo) {
  const head = repo.git('rev-parse', 'HEAD');
  writeState(repo, { version: 2, mutation: { head, state: 'ended', addon: null }, suite: null, late: null });
}

// The full suite run of a Phase, which records its results.
function fullRun(repo, expected = 0, slug = 'calc', phase = 'P04') {
  const res = repo.run('run', slug, phase);
  assert.equal(res.status, expected, `gate-suites.mjs run ${slug} ${phase}: ${res.stdout}${res.stderr}`);
}

function completePhase(repo, { lane = 'standard' } = {}) {
  repo.write(PLAN, calcPlan({ lane, next: 'plan P05', status: 'completed' }));
  repo.commit('docs(calc): complete P04');
}

function step(repo) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [join(repoRoot, PHASE_STEP), 'calc', 'P04'], {
    cwd: repo.dir,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
}

function assertStep(repo, line, message) {
  assert.deepEqual(step(repo), { status: 0, lines: [line] }, message);
}

function assertLanding(repo, lines, message) {
  const res = repo.run('landing');
  assert.deepEqual({ status: res.status, lines: res.lines }, { status: 0, lines }, message);
}

function withRepo(options, body) {
  const repo = baseRepo(options);
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R170-56] a branch with no review commit starts at Review, whatever Next and an old record say', () => {
  withRepo({}, (repo) => {
    assertStep(repo, 'Step: review', 'Next: review P04, no record');

    repo.write(PLAN, calcPlan({ next: 'gate P04' }));
    repo.commit('docs(calc): gate P04');
    const head = repo.git('rev-parse', 'HEAD');
    const base = repo.git('merge-base', 'main', 'HEAD');
    writeState(repo, {
      version: 1,
      full: { head, base, passed: true },
      last: { mode: 'full', head, whole: false },
      siblings: null,
    });
    assertStep(repo, 'Step: review', 'Next: gate P04, version 1 record with a full pass');
  });
});

test('[R170-57] after Review the steps are mutation, suite, trace, and late-fix for an open break', () => {
  withRepo({}, (repo) => {
    review(repo);
    writeState(repo, { version: 2, mutation: null, suite: null, late: null });
    assertStep(repo, 'Step: mutation', 'empty record');
    mutationEnded(repo);
    assertStep(repo, 'Step: suite', 'mutation ended');
    fullRun(repo);
    assertStep(repo, 'Step: trace', 'standing results without a break');
  });
  withRepo({ failing: true }, (repo) => {
    review(repo);
    mutationEnded(repo);
    fullRun(repo, 1);
    assertStep(repo, 'Step: late-fix', 'open break and no Late Fix Card');
  });
});

test('[R170-64] an unfinished mutation Card names its round, also when the record is gone', () => {
  withRepo({}, (repo) => {
    review(repo);
    const card = {
      id: 'S10',
      title: 'Kill P04 mutation survivors, round 1',
      kind: 'test-fix',
      files: 'edit `tests/unit/total.test.mjs`',
      status: 'in progress',
    };
    const cards = [BUILD_CARD, card];
    repo.write(PHASE, phaseFile({ cards }));
    repo.write(PLAN, calcPlan({ cards }));
    assertStep(repo, 'Step: mutation round S10');
  });
});

test('[R170-65] a run with a failure that no test names is an open break for the next step and for landing', () => {
  withRepo({}, (repo) => {
    review(repo);
    mutationEnded(repo);
    fullRun(repo);
    assertStep(repo, 'Step: trace', 'the same run before it is unnamed');
    const record = JSON.parse(readFileSync(join(repo.results(), 'state.json'), 'utf8'));
    assert.deepEqual(record.suite.breaks, []);
    writeState(repo, { ...record, suite: { ...record.suite, unnamed: true } });
    assertStep(repo, 'Step: late-fix', 'no break entry and unnamed true');
    completePhase(repo);
    assertLanding(repo, ['Re-verify: calc P04'], 'no break entry and unnamed true');
  });
});

test('[R170-58] a small-lane Phase goes from Review to the suite and then to completion', () => {
  withRepo({ lane: 'small' }, (repo) => {
    review(repo, { lane: 'small' });
    assertStep(repo, 'Step: suite', 'review commit exists');
    fullRun(repo);
    assertStep(repo, 'Step: complete', 'standing results and no break');
  });
});

test('[R170-59] a Card added after Review brings a re-review, and a new mutation round only when it changed code', () => {
  const added = (kind, files) => ({ id: 'S09', title: 'rounding', kind, files });
  const addCard = (repo, card) => {
    const cards = [BUILD_CARD, card];
    repo.write(PHASE, phaseFile({ cards }));
    repo.write(PLAN, calcPlan({ next: 'review P04', cards }));
    if (card.kind === 'build') repo.write('src/total.mjs', 'export const total = (rows) => Math.round(rows.length);\n');
    repo.commit('feat(calc): add rounding');
  };
  withRepo({}, (repo) => {
    const card = added('build', 'edit `src/total.mjs`');
    const reviewed = review(repo);
    mutationEnded(repo);
    addCard(repo, card);
    assertStep(repo, `Step: review refix ${reviewed}`);
    review(repo, { cards: [BUILD_CARD, card] });
    assertStep(repo, 'Step: mutation --again', 'build Card that changed code, after the second review commit');
  });
  withRepo({}, (repo) => {
    const card = added('verify', 'none');
    const reviewed = review(repo);
    mutationEnded(repo);
    addCard(repo, card);
    assertStep(repo, `Step: review refix ${reviewed}`);
    review(repo, { cards: [BUILD_CARD, card] });
    assertStep(repo, 'Step: suite', 'verify Card with Files: none, after the second review commit');
  });
});

test('[R170-60] with the record gone, a mutation commit after Review shows that the step ended', () => {
  withRepo({}, (repo) => {
    review(repo);
    const card = {
      id: 'S03',
      title: 'Kill P04 mutation survivors, round 1',
      kind: 'test-fix',
      files: 'edit `tests/unit/total.test.mjs`',
    };
    const cards = [BUILD_CARD, card];
    repo.write(PHASE, phaseFile({ cards }));
    repo.write(PLAN, calcPlan({ cards }));
    repo.tests('tests/unit/total.test.mjs', [{ title: 'total of none' }, { title: 'total of one' }]);
    repo.commit('test(calc): kill P04 mutation survivors');
    assertStep(repo, 'Step: suite');

    const added = { id: 'S09', title: 'rounding', kind: 'build', files: 'edit `src/total.mjs`' };
    const withAdded = [...cards, added];
    repo.write(PHASE, phaseFile({ cards: withAdded }));
    repo.write(PLAN, calcPlan({ next: 'review P04', cards: withAdded }));
    repo.write('src/total.mjs', 'export const total = (rows) => Math.round(rows.length);\n');
    repo.commit('feat(calc): add rounding');
    review(repo, { cards: withAdded });
    assertStep(repo, 'Step: mutation --again', 'code Card completed after the mutation commit');
  });
});

test('[R170-61] results stand through a .workflow commit and are cancelled by a document commit or a main merge', () => {
  const afterFullPass = (body) =>
    withRepo({}, (repo) => {
      review(repo);
      mutationEnded(repo);
      fullRun(repo);
      body(repo);
    });
  afterFullPass((repo) => {
    repo.write('.workflow/sessions/x.md', '# session\n');
    repo.commit('docs(calc): add session');
    assertStep(repo, 'Step: trace', 'after a commit under .workflow/');
    completePhase(repo);
    assertLanding(repo, ['Re-verify: none'], 'after a commit under .workflow/');
  });
  afterFullPass((repo) => {
    repo.write('docs/notes.md', 'notes\n');
    repo.commit('docs: add notes');
    assertStep(repo, 'Step: suite', 'after a document commit');
    completePhase(repo);
    assertLanding(repo, ['Re-verify: calc P04'], 'after a document commit');
  });
  afterFullPass((repo) => {
    const merge = repo.mergeMain();
    assertStep(repo, 'Step: suite', 'after a merge of main');
    completePhase(repo);
    assertLanding(repo, ['Re-verify: calc P04', `Merge: ${merge}`], 'after a merge of main');
  });
});

test('[R140-11] a docs commit of only matched Tracked Docs keeps the results, and one with code cancels them', () => {
  const refresh = (repo, subject, withCode) => {
    repo.write('README.md', `# calc\n\nTotals of rows.\n\n${TAG_LINE}\n`);
    if (withCode) repo.write('src/total.mjs', 'export const total = (rows) => rows.length + 0;\n');
    repo.commit(subject);
  };
  const usual = 'docs(calc): refresh tracked docs';
  const kept = { withCode: false, stepLine: 'Step: trace', landing: 'Re-verify: none' };
  const cases = [
    { subject: usual, ...kept },
    { subject: 'docs(calc): update the usage notes', ...kept },
    { subject: usual, withCode: true, stepLine: 'Step: suite', landing: 'Re-verify: calc P04' },
  ];
  for (const { subject, withCode, stepLine, landing } of cases) {
    withRepo({}, (repo) => {
      review(repo);
      mutationEnded(repo);
      fullRun(repo);
      refresh(repo, subject, withCode);
      const message = `${subject}${withCode ? ', with src/total.mjs' : ', matched doc only'}`;
      assertStep(repo, stepLine, message);
      completePhase(repo);
      assertLanding(repo, [landing], message);
    });
  }
});

test('[R135-26] a later full pass of another Product covers a Phase only when it ran every file of its line', () => {
  const every = 'node --test "tests/ledger/*.test.mjs" "tests/calc/*.test.mjs" "tests/unit/*.test.mjs"';
  const oneLeftOut = 'node --test "tests/ledger/*.test.mjs" "tests/unit/*.test.mjs"';
  const unsplittable = `cd . && ${every}`;
  const markedLine = { suite: unsplittable, marker: 'cd step before the runner step' };
  const split = { suite: every };
  const cases = [
    { name: 'P02 selects every file of the P04 line', calc: {}, ledger: split, expected: 'Re-verify: none' },
    { name: 'P02 leaves a file out', calc: {}, ledger: { suite: oneLeftOut }, expected: 'Re-verify: calc P04' },
    { name: 'P04 marked, P02 has another text', calc: markedLine, ledger: split, expected: 'Re-verify: calc P04' },
    { name: 'P04 marked, P02 has the same text', calc: markedLine, ledger: markedLine, expected: 'Re-verify: none' },
  ];
  for (const { name, calc, ledger, expected } of cases) {
    withRepo(calc, (repo) => {
      review(repo);
      mutationEnded(repo);
      fullRun(repo);
      completePhase(repo);
      repo.write(
        '.workflow/plans/ledger/plan.md',
        [
          '# ledger plan',
          '',
          '- Lane: standard',
          '- Next: done',
          '- Tests locked: `1234567`',
          '- Oracle: `tests/ledger`',
          '',
          '## Phases',
          '',
          '| # | Phase | Status | Covers | Detail |',
          '|---|-------|--------|--------|--------|',
          '| P01 | work | completed | R2 | |',
          '| P02 | more | completed | R2 | [phase-02](phase-02.md) |',
          '',
        ].join('\n'),
      );
      repo.write('.workflow/plans/ledger/phase-02.md', phaseFile({ slug: 'ledger', phase: 'P02', ...ledger }));
      repo.write('src/ledger.mjs', 'export const entries = [];\n');
      repo.commit('feat(ledger): add entries');
      fullRun(repo, 0, 'ledger', 'P02');
      assertLanding(repo, [expected], name);
    });
  }
});

test('[R170-62] a main merge after completion asks for a re-verify and never for a mutation round', () => {
  withRepo({}, (repo) => {
    review(repo);
    mutationEnded(repo);
    fullRun(repo);
    completePhase(repo);
    const merge = repo.mergeMain();
    assertLanding(repo, ['Re-verify: calc P04', `Merge: ${merge}`]);
    assertStep(repo, 'Step: suite');
  });
});

test('[R140-12] a docs commit of only a matched Tracked Doc with a non-ASCII name keeps the results', () => {
  const doc = 'docs/café.md';
  withRepo({}, (repo) => {
    repo.write(doc, `# usage\n\nTotals.\n\n${TAG_LINE}\n`);
    repo.commit('docs(calc): add the usage notes');
    review(repo);
    mutationEnded(repo);
    fullRun(repo);
    repo.write(doc, `# usage\n\nTotals of rows.\n\n${TAG_LINE}\n`);
    repo.commit('docs(calc): refresh tracked docs');
    assertStep(repo, 'Step: trace', 'after the refresh commit');
    completePhase(repo);
    assertLanding(repo, ['Re-verify: none'], 'after the refresh commit');
  });
});
