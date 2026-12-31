// Locked unit suite for the next-step, Branch Landing, and Late Fix cases of P49 S08 and S09 that prove only logic, over
// in-memory repositories. A run of `phase-step.mjs` is `phaseStepCommand`, one of `late-fix.mjs` is `lateCommand`, one
// of `gate-suites.mjs` is `suiteCommand`, and one of `mutation-round.mjs` is `mutationStep`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryStep } from '../support/mutation-memory.mjs';
import { SCRIPT, SUITE, id, memorySuites, phaseText } from '../support/suite-memory.mjs';

const SCRIPTS = '../../../../skills/pull-work/scripts';
const stepCore = await import(`${SCRIPTS}/phase-step-command-core.mjs`).catch(() => ({}));
const lateCore = await import(`${SCRIPTS}/late-command-core.mjs`).catch(() => ({}));
const suiteCore = await import(`${SCRIPTS}/suite-command-core.mjs`).catch(() => ({}));
const mutationCore = await import(`${SCRIPTS}/mutation-step-core.mjs`).catch(() => ({}));

const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';

const nonEmpty = (text) => text.split(/\r?\n/).filter((line) => line !== '');

// One run of a command over `port`: { status, stdout, stderr, lines }.
function outcome(res) {
  return { status: res.code, stdout: res.stdout, stderr: res.stderr, lines: nonEmpty(res.stdout) };
}

function gateRun(suites, ...args) {
  const res = suiteCore.suiteCommand(args, suites.port);
  return outcome(res);
}

// The full suite run of a Phase, which records its results.
function fullRun(suites, expected = 0, slug = 'calc', phase = 'P04') {
  const res = gateRun(suites, 'run', slug, phase);
  assert.equal(res.status, expected, `gate-suites.mjs run ${slug} ${phase}: ${res.stdout}${res.stderr}`);
}

function step(suites) {
  const res = stepCore.phaseStepCommand(['calc', 'P04'], suites.port);
  return outcome(res);
}

function assertStep(suites, line, message) {
  const res = step(suites);
  assert.deepEqual({ status: res.status, lines: res.lines }, { status: 0, lines: [line] }, message);
}

// Moved from acceptance/p49-s08.test.mjs.
{
  const REVIEW_SUBJECT = 'docs(calc): complete P04 review';
  const TAG_LINE = '<!-- tracked-doc: calc -->';

  const BUILD_CARD = { id: 'S01', title: 'total', kind: 'build', files: 'edit `src/total.mjs`' };

  const cardText = ({ id: card, title, kind, files }) =>
    [`## ${card} - ${title}`, '', `- **Kind:** ${kind}`, `- **Goal:** ${title}`, `- **Files:** ${files}`, ''].join(
      '\n',
    );

  const phaseFile = ({ slug = 'calc', phase = 'P04', suite = SUITE, marker = null, cards = [BUILD_CARD] } = {}) =>
    [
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

  // The `calc` Plan. A `completed` Phase has no slice table.
  const calcPlan = ({ lane = 'standard', next = 'gate P04', status = 'gating', cards = [BUILD_CARD] } = {}) =>
    [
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

  // `calc` P04 on `workflow/calc-p04` with every Card completed and no review commit. `marker` and `suite` shape the
  // P04 Gate line.
  function baseRepo({ lane = 'standard', suite = SUITE, marker = null } = {}) {
    const suites = memorySuites();
    suites.write(PHASE, phaseFile({ suite, marker }));
    suites.write(PLAN, calcPlan({ lane, next: 'review P04' }));
    suites.write('.workflow/specs/calc-spec.md', '# calc spec\n');
    suites.write('README.md', `# calc\n\nTotals.\n\n${TAG_LINE}\n`);
    suites.write('src/total.mjs', 'export const total = (rows) => rows.length;\n');
    suites.tests('tests/unit/total.test.mjs', [{ title: 'total of none' }]);
    suites.commit('feat(calc): add total');
    return suites;
  }

  // Commits the completion of `Review` and returns its sha.
  function review(suites, { lane = 'standard', cards = [BUILD_CARD] } = {}) {
    suites.write(PLAN, calcPlan({ lane, cards }));
    return suites.commit(REVIEW_SUBJECT);
  }

  const writeState = (suites, record, phase = 'P04') =>
    suites.writeRecordText('calc', phase, `${JSON.stringify(record)}\n`);

  // A record whose mutation step ended at HEAD with no run, as a skipped or `none` line records it.
  function mutationEnded(suites) {
    const head = suites.rev('HEAD');
    writeState(suites, { version: 2, mutation: { head, state: 'ended', addon: null }, suite: null, late: null });
  }

  function completePhase(suites, { lane = 'standard' } = {}) {
    suites.write(PLAN, calcPlan({ lane, next: 'plan P05', status: 'completed' }));
    suites.commit('docs(calc): complete P04');
  }

  function assertLanding(suites, lines, message) {
    const res = gateRun(suites, 'landing');
    assert.deepEqual({ status: res.status, lines: res.lines }, { status: 0, lines }, message);
  }

  test('[R170-56] a branch with no review commit starts at Review, whatever Next and an old record say', () => {
    const suites = baseRepo();
    assertStep(suites, 'Step: review', 'Next: review P04, no record');

    suites.write(PLAN, calcPlan({ next: 'gate P04' }));
    suites.commit('docs(calc): gate P04');
    const head = suites.rev('HEAD');
    const base = suites.rev('main');
    writeState(suites, {
      version: 1,
      full: { head, base, passed: true },
      last: { mode: 'full', head, whole: false },
      siblings: null,
    });
    assertStep(suites, 'Step: review', 'Next: gate P04, version 1 record with a full pass');
  });

  test('[R170-64] an unfinished mutation Card names its round, also when the record is gone', () => {
    const suites = baseRepo();
    review(suites);
    const card = {
      id: 'S10',
      title: 'Kill P04 mutation survivors, round 1',
      kind: 'test-fix',
      files: 'edit `tests/unit/total.test.mjs`',
      status: 'in progress',
    };
    const cards = [BUILD_CARD, card];
    suites.write(PHASE, phaseFile({ cards }));
    suites.write(PLAN, calcPlan({ cards }));
    assertStep(suites, 'Step: mutation round S10');
  });

  test('[R170-65] a run with a failure that no test names is an open break for the next step and for landing', () => {
    const suites = baseRepo();
    review(suites);
    mutationEnded(suites);
    fullRun(suites);
    assertStep(suites, 'Step: trace', 'the same run before it is unnamed');
    const record = suites.readRecord('calc', 'P04');
    assert.deepEqual(record.suite.breaks, []);
    writeState(suites, { ...record, suite: { ...record.suite, unnamed: true } });
    assertStep(suites, 'Step: late-fix', 'no break entry and unnamed true');
    completePhase(suites);
    assertLanding(suites, ['Re-verify: calc P04'], 'no break entry and unnamed true');
  });

  test('[R170-58] a small-lane Phase goes from Review to the suite and then to completion', () => {
    const suites = baseRepo({ lane: 'small' });
    review(suites, { lane: 'small' });
    assertStep(suites, 'Step: suite', 'review commit exists');
    fullRun(suites);
    assertStep(suites, 'Step: complete', 'standing results and no break');
  });

  test('[R170-59] a Card added after Review brings a re-review, and a new mutation round only when it changed code', () => {
    const added = (kind, files) => ({ id: 'S09', title: 'rounding', kind, files });
    const addCard = (suites, card) => {
      const cards = [BUILD_CARD, card];
      suites.write(PHASE, phaseFile({ cards }));
      suites.write(PLAN, calcPlan({ next: 'review P04', cards }));
      if (card.kind === 'build') {
        suites.write('src/total.mjs', 'export const total = (rows) => Math.round(rows.length);\n');
      }
      suites.commit('feat(calc): add rounding');
    };
    {
      const suites = baseRepo();
      const card = added('build', 'edit `src/total.mjs`');
      const reviewed = review(suites);
      mutationEnded(suites);
      addCard(suites, card);
      assertStep(suites, `Step: review refix ${reviewed}`);
      review(suites, { cards: [BUILD_CARD, card] });
      assertStep(suites, 'Step: mutation --again', 'build Card that changed code, after the second review commit');
    }
    {
      const suites = baseRepo();
      const card = added('verify', 'none');
      const reviewed = review(suites);
      mutationEnded(suites);
      addCard(suites, card);
      assertStep(suites, `Step: review refix ${reviewed}`);
      review(suites, { cards: [BUILD_CARD, card] });
      assertStep(suites, 'Step: suite', 'verify Card with Files: none, after the second review commit');
    }
  });

  test('[R170-60] with the record gone, a mutation commit after Review shows that the step ended', () => {
    const suites = baseRepo();
    review(suites);
    const card = {
      id: 'S03',
      title: 'Kill P04 mutation survivors, round 1',
      kind: 'test-fix',
      files: 'edit `tests/unit/total.test.mjs`',
    };
    const cards = [BUILD_CARD, card];
    suites.write(PHASE, phaseFile({ cards }));
    suites.write(PLAN, calcPlan({ cards }));
    suites.tests('tests/unit/total.test.mjs', [{ title: 'total of none' }, { title: 'total of one' }]);
    suites.commit('test(calc): kill P04 mutation survivors');
    assertStep(suites, 'Step: suite');

    const added = { id: 'S09', title: 'rounding', kind: 'build', files: 'edit `src/total.mjs`' };
    const withAdded = [...cards, added];
    suites.write(PHASE, phaseFile({ cards: withAdded }));
    suites.write(PLAN, calcPlan({ next: 'review P04', cards: withAdded }));
    suites.write('src/total.mjs', 'export const total = (rows) => Math.round(rows.length);\n');
    suites.commit('feat(calc): add rounding');
    review(suites, { cards: withAdded });
    assertStep(suites, 'Step: mutation --again', 'code Card completed after the mutation commit');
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
      const suites = baseRepo(calc);
      review(suites);
      mutationEnded(suites);
      fullRun(suites);
      completePhase(suites);
      suites.write(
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
      suites.write('.workflow/plans/ledger/phase-02.md', phaseFile({ slug: 'ledger', phase: 'P02', ...ledger }));
      suites.write('src/ledger.mjs', 'export const entries = [];\n');
      suites.commit('feat(ledger): add entries');
      fullRun(suites, 0, 'ledger', 'P02');
      assertLanding(suites, [expected], name);
    }
  });
}

// Moved from acceptance/p49-s09.test.mjs.
{
  const SUM = 'tests/calc/sum.test.mjs';
  const GUARD = 'tests/calc/guard.test.mjs';
  const PARSER = 'tests/unit/parser.test.mjs';
  const TOTAL = 'tests/unit/total.test.mjs';
  const LEDGER = 'tests/ledger/total.test.mjs';
  const ALL_FILES = [GUARD, LEDGER, PARSER, SUM, TOTAL].sort();

  const GUARD_TITLE = `[${id('R1', '04')}] guard`;
  const TOTAL_TITLE = 'total adds';
  const KNOWN_TITLE = 'total rounds';
  const UNNAMED_BREAK = 'Break: the full suite failed and named no failing test';
  const FIX_SUBJECT = 'fix(calc): guard empty total';
  const SHARED = 'tests/support/harness.mjs';
  const CAUSE = 'timeouts 3 of 20 attempted mutants (15.0%) exceed the 10% limit';

  const source = ({ guard = false, broken = false } = {}) =>
    [
      'export function total(a, b) {',
      `  const left = a;${guard ? ' // guard' : ''}${broken ? ' // BROKEN' : ''}`,
      '  const right = b;',
      '  return left + right;',
      '}',
      '',
    ].join('\n');

  const planText = (rows) =>
    [
      '# plan',
      '',
      '- Lane: standard',
      '- Next: gate P04',
      '- Oracle: `tests/calc`',
      '',
      '## Phases',
      '',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P04 | work | gating | R3 | |',
      '',
      '## P04 slices',
      '',
      '| ID | Title | Status |',
      '|----|-------|--------|',
      ...rows.map(([card, title, status]) => `| ${card} | ${title} | ${status} |`),
      '',
    ].join('\n');

  const firstCard = [
    '## S01 - Add total',
    '',
    '- **Kind:** build',
    '- **Goal:** total adds two numbers',
    '- **Depends on:** none',
    '- **Files:** edit `src/total.mjs`',
    '',
  ].join('\n');

  const fixCard = ({ card, round, preFix, files }) =>
    [
      `## ${card} - Late Fix round ${round}: guard empty total`,
      '',
      '- **Kind:** fix',
      `- **Late Fix:** round ${round}`,
      `- **Pre-fix:** ${preFix}`,
      '- **Goal:** total guards an empty value',
      '- **Depends on:** none',
      '- **Tier:** senior',
      '- **Review:** none',
      `- **Restores:** ${id('R1', '04')} in \`${GUARD}\``,
      `- **Files:** ${files.map((file) => `edit \`${file}\``).join('; ')}`,
      `- **Done when:** \`node --test "${TOTAL}"\` exits 0`,
      '',
    ].join('\n');

  // `calc` P04 with every Card completed, its review commit H, and a saved full run on H that left the guard break.
  // `list` is the text of `suite.workflow.json`, or null for none. `unnamed` saves a run that named no failing test
  // instead. `known` adds a failing `Known failures` test of P05 to the total file.
  function lateRepo({ list = '{"shared": []}\n', unnamed = false, known = false } = {}) {
    const suites = memorySuites();
    const src = () => suites.text('src/total.mjs');
    suites.tests(SUM, [{ title: `[${id('R3', '01')}] sum adds` }]);
    suites.tests(PARSER, [{ title: 'parser reads a row' }]);
    suites.tests(LEDGER, [{ title: `[${id('R2', '01')}] ledger total` }]);
    suites.tests(GUARD, [
      { title: GUARD_TITLE, fail: () => !src().includes('guard') },
      { title: `[${id('R1', '05')}] other` },
    ]);
    suites.tests(TOTAL, [
      { title: TOTAL_TITLE, fail: () => src().includes('BROKEN') },
      ...(known ? [{ title: KNOWN_TITLE, fail: true }] : []),
    ]);

    suites.write('src/total.mjs', source());
    suites.write('src/tax.mjs', 'export const tax = (value) => value * 2;\n');
    suites.write(SHARED, 'export const helper = 1;\n');
    if (list !== null) suites.write('suite.workflow.json', list);
    const header = phaseText({ known: known ? [[KNOWN_TITLE, 'P05']] : [] });

    const cards = [firstCard];
    const rows = [['S01', 'Add total', 'completed']];
    const savePlan = () => {
      suites.write(PHASE, `${header}\n${cards.join('\n')}`);
      suites.write(PLAN, planText(rows));
    };
    savePlan();
    suites.ignoreCase(true);
    suites.commit('feat(calc): add total');
    const head = suites.commit('docs(calc): complete P04 review');

    suites.writeRecordText(
      'calc',
      'P04',
      `${JSON.stringify({
        version: 2,
        mutation: {
          head,
          addon: null,
          state: 'ended',
          files: ['src/total.mjs'],
          killed: 3,
          score: null,
          targets: null,
          closed: null,
          unproven: [],
          claims: [],
          questions: [],
        },
        suite: {
          head,
          command: SUITE,
          files: ALL_FILES,
          ended: true,
          breaks: unnamed ? [] : [{ path: GUARD, title: GUARD_TITLE, id: id('R1', '04') }],
          alone: [],
          unnamed,
        },
        late: null,
      })}\n`,
    );

    return {
      suites,
      // The files that ran since the last call, sorted with repeats.
      ran: () => suites.ran(),
      record: () => suites.readRecord('calc', 'P04'),
      // Commits the Card of one `Late Fix` round as completed, then its commit with the trailer. Returns that sha.
      lateFix({ card = 'S14', round = 1, src: text = source({ guard: true }) } = {}) {
        const preFix = suites.rev('HEAD');
        const files = ['src/total.mjs', TOTAL];
        cards.push(fixCard({ card, round, preFix, files }));
        rows.push([card, `Late Fix round ${round}`, 'in progress']);
        savePlan();
        suites.commit(`docs(calc): plan P04 late fix round ${round}`);
        rows.at(-1)[2] = 'completed';
        savePlan();
        suites.write('src/total.mjs', `${text}// round ${round}\n`);
        suites.write(TOTAL, `${suites.text(TOTAL)}// round ${round}\n`);
        return suites.commit(`${FIX_SUBJECT}\n\nLate-Fix: P04 ${card}`);
      },
    };
  }

  function openRound(fx) {
    const res = lateCore.lateCommand(['open', 'calc', 'P04'], fx.suites.port);
    return outcome(res);
  }

  test('[R201-09] late-fix open starts a round for a run that named no failing test', () => {
    const fx = lateRepo({ unnamed: true });
    const res = openRound(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(res.lines, ['Late Fix round: 1 of 3', `Pre-fix: ${fx.suites.rev('HEAD')}`, UNNAMED_BREAK]);
  });

  test('[R201-10] a failing Known failures test of a later owner never becomes a break in rerun', () => {
    const fx = lateRepo({ known: true });
    fx.lateFix();
    const res = gateRun(fx.suites, 'rerun', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Break:')),
      [],
    );
    assert.deepEqual(fx.ran(), [GUARD, TOTAL]);
    assert.deepEqual(fx.record().suite.breaks, []);
  });

  test('[R206-02] an invalid list runs the full suite, and a missing list is named once', () => {
    {
      const fx = lateRepo({ list: '{"shared": ["tests/**"]}\n' });
      fx.lateFix();
      const res = gateRun(fx.suites, 'rerun', 'calc', 'P04');
      assert.equal(res.status, 0, res.stdout + res.stderr);
      assert.equal(
        res.lines[0],
        'Shared files: suite.workflow.json is not valid - tests/** is a glob; full suite runs again',
      );
      assert.deepEqual(fx.ran(), ALL_FILES);
    }
    {
      const fx = lateRepo({ list: null });
      fx.lateFix();
      const first = gateRun(fx.suites, 'rerun', 'calc', 'P04');
      assert.equal(first.status, 0, first.stdout + first.stderr);
      assert.equal(first.lines[0], 'Shared files: no list at suite.workflow.json');
      assert.deepEqual(fx.ran(), [GUARD, TOTAL]);
      const second = gateRun(fx.suites, 'rerun', 'calc', 'P04');
      assert.equal(second.status, 0, second.stdout + second.stderr);
      assert.ok(!second.stdout.includes('Shared files:'), second.stdout);
    }
  });

  // A repository with the add-on `fake-mut`, a full run on its head, and one `Late Fix` commit after that run. `port`
  // gives that commit as what the `Late Fix`es did.
  function mutationRepo() {
    const repo = memoryStep();
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write(PLAN, planText([['S01', 'Add total', 'completed']]));
    repo.write('src/total.mjs', source());
    const head = repo.commit();
    repo.port.writeRecord('calc', 'P04', {
      version: 2,
      mutation: { head, addon: 'fake-mut', state: 'ended' },
      suite: { head, command: SUITE, files: ALL_FILES, ended: true, breaks: [], alone: [], unnamed: false },
      late: null,
    });
    repo.write('src/total.mjs', `${source({ guard: true })}// round 1\n`);
    const sha = repo.commit();
    const commit = { sha, parents: [head], subject: FIX_SUBJECT, card: { id: 'S14' } };
    const port = { ...repo.port, lateCommits: () => ({ commits: [commit], completed: ['S14'] }) };
    const gateAnswers = (exit, result) =>
      repo.gate(exit, {
        files: ['src/total.mjs'],
        unitSuites: [TOTAL],
        counts: { killed: 3, timeout: 0, survived: result.survivors?.length ?? 0, noCoverage: 0 },
        survivors: [],
        cause: null,
        log: null,
        ...result,
      });
    return { port, gateAnswers };
  }

  function late(fx) {
    const res = mutationCore.mutationStep(['late', 'calc', 'P04'], fx.port);
    return outcome(res);
  }

  test('[R203-02] a failed Late Fix mutation run does not stop, and a contract breach does', () => {
    {
      const fx = mutationRepo();
      fx.gateAnswers(1, { counts: { killed: 17, timeout: 3, survived: 0, noCoverage: 0 }, cause: CAUSE });
      const res = late(fx);
      assert.equal(res.status, 0, res.stdout + res.stderr);
      assert.ok(res.lines.includes(`Mutation of Late Fix S14 failed: ${CAUSE}`), res.stdout);
    }
    {
      const fx = mutationRepo();
      fx.gateAnswers(3, {});
      const res = late(fx);
      assert.equal(res.status, 1, res.stdout + res.stderr);
      assert.ok(
        res.lines.includes('Mutation stopped: gate script broke the Mutation Contract - exit code 3'),
        res.stdout,
      );
      assert.ok(res.lines.includes('Continue: run /fake-mut in a fresh Conversation.'), res.stdout);
    }
  });
}
