import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id, phaseText, SUITE } from '../../support/gate-repo.mjs';
import { repoRoot } from '../../support/harness.mjs';

const SCRIPTS = 'core/skills/pull-work/scripts';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';

const SUM = 'tests/calc/sum.test.mjs';
const GUARD = 'tests/calc/guard.test.mjs';
const PARSER = 'tests/unit/parser.test.mjs';
const TOTAL = 'tests/unit/total.test.mjs';
const LEDGER = 'tests/ledger/total.test.mjs';
const ALL_FILES = [GUARD, LEDGER, PARSER, SUM, TOTAL].sort();

const GUARD_TITLE = `[${id('R1', '04')}] guard`;
const GUARD_BREAK = `Break: ${GUARD} - ${GUARD_TITLE}`;
const TOTAL_TITLE = 'total adds';
const KNOWN_TITLE = 'total rounds';
const UNNAMED_BREAK = 'Break: the full suite failed and named no failing test';
const FIX_SUBJECT = 'fix(calc): guard empty total';
const SHARED = 'tests/support/harness.mjs';
const SURVIVOR_CHANGED = 'src/total.mjs:2:9:Arith';
const SURVIVOR_UNCHANGED = 'src/total.mjs:4:9:Arith';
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

const outputLines = (text) => text.split(/\r?\n/).filter((line) => line !== '');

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

const fixtureCard = (preFix) =>
  [
    '## S14 - Repair fixtures for S01',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** fixture',
    '- **Late Fix:** round 1',
    `- **Pre-fix:** ${preFix}`,
    '- **Goal:** the guard fixture is complete',
    '- **Depends on:** none',
    `- **Restores:** ${id('R1', '04')}`,
    `- **Acceptance tests:** \`${GUARD}\``,
    '- **Files:** none',
    '',
  ].join('\n');

// `calc` P04 with every Card completed, its review commit H, and a saved full run on H that left the guard break.
// `list` is the text of `suite.workflow.json`, or null for none. `mutation` enables the add-on `fake-mut`. `unnamed`
// saves a run that named no failing test instead. `known` adds a failing `Known failures` test of P05 to the total file.
function lateRepo({
  list = '{"shared": []}\n',
  mutation = false,
  support = SHARED,
  unnamed = false,
  known = false,
} = {}) {
  const gate = gateRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfs09-'));
  const log = join(outside, 'tests.log');
  const gateLog = join(outside, 'gate-args.log');
  const gateState = join(outside, 'gate-state.json');

  const testFile = (path, cases) => {
    const note = (text) => `appendFileSync(${JSON.stringify(log)}, ${JSON.stringify(`${text}\n`)});`;
    gate.write(
      path,
      [
        "import { appendFileSync, readFileSync } from 'node:fs';",
        "import { test } from 'node:test';",
        note(`load ${path}`),
        ...cases.map(([title, failsOn]) => {
          const check = failsOn === undefined ? '' : `if (${failsOn}) throw new Error('broken');`;
          return `test(${JSON.stringify(title)}, () => { ${note(`test ${path} ${title}`)} ${check} });`;
        }),
        '',
      ].join('\n'),
    );
  };
  const src = "readFileSync('src/total.mjs', 'utf8')";
  testFile(SUM, [[`[${id('R3', '01')}] sum adds`]]);
  testFile(PARSER, [['parser reads a row']]);
  testFile(LEDGER, [[`[${id('R2', '01')}] ledger total`]]);
  testFile(GUARD, [[GUARD_TITLE, `!${src}.includes('guard')`], [`[${id('R1', '05')}] other`]]);
  testFile(TOTAL, [[TOTAL_TITLE, `${src}.includes('BROKEN')`], ...(known ? [[KNOWN_TITLE, 'true']] : [])]);

  gate.write('src/total.mjs', source());
  gate.write('src/tax.mjs', 'export const tax = (value) => value * 2;\n');
  gate.write(support, 'export const helper = 1;\n');
  if (list !== null) gate.write('suite.workflow.json', list);
  let header = phaseText({ known: known ? [[KNOWN_TITLE, 'P05']] : [] });
  if (mutation) {
    header = header.replace('  - mutation: none', '  - mutation: fake-mut (fake-stack)');
    gate.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    gate.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    gate.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { appendFileSync, readFileSync } from 'node:fs';",
        `appendFileSync(${JSON.stringify(gateLog)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
        `const state = JSON.parse(readFileSync(${JSON.stringify(gateState)}, 'utf8'));`,
        'console.log(JSON.stringify(state.result));',
        'process.exit(state.exit);',
        '',
      ].join('\n'),
    );
  }

  const cards = [firstCard];
  const rows = [['S01', 'Add total', 'completed']];
  const savePlan = () => {
    gate.write(PHASE, `${header}\n${cards.join('\n')}`);
    gate.write(PLAN, planText(rows));
  };
  savePlan();
  gate.git('config', 'core.ignorecase', 'true');
  gate.commit('feat(calc): add total');
  const head = gate.commit('docs(calc): complete P04 review');

  const recordFile = join(gate.results(), 'state.json');
  mkdirSync(gate.results(), { recursive: true });
  writeFileSync(
    recordFile,
    `${JSON.stringify({
      version: 2,
      mutation: {
        head,
        addon: mutation ? 'fake-mut' : null,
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

  const script = (name, ...args) => {
    const env = { ...process.env };
    delete env.WORKFLOW_HOME;
    delete env.NODE_OPTIONS;
    delete env.NODE_TEST_CONTEXT;
    const res = spawnSync(process.execPath, [join(repoRoot, SCRIPTS, name), ...args], {
      cwd: gate.dir,
      encoding: 'utf8',
      env,
    });
    return { status: res.status, stdout: res.stdout, stderr: res.stderr, lines: outputLines(res.stdout) };
  };
  const entries = () => {
    const text = existsSync(log) ? readFileSync(log, 'utf8') : '';
    rmSync(log, { force: true });
    return text.split('\n').filter((line) => line !== '');
  };

  return {
    gate,
    head,
    script,
    // What ran since the last call: the files loaded and the tests whose bodies started, each sorted with repeats.
    ran() {
      const all = entries();
      const of = (kind) =>
        all
          .filter((line) => line.startsWith(kind))
          .map((line) => line.slice(kind.length))
          .sort();
      return { files: of('load '), tests: of('test ') };
    },
    record: () => JSON.parse(readFileSync(recordFile, 'utf8')),
    // Commits the Card of one `Late Fix` round as completed, then its commit with the trailer. Returns that sha.
    lateFix({ card = 'S14', round = 1, src: text = source({ guard: true }), extra = [] } = {}) {
      const preFix = gate.git('rev-parse', 'HEAD');
      const files = ['src/total.mjs', TOTAL, ...extra];
      cards.push(fixCard({ card, round, preFix, files }));
      rows.push([card, `Late Fix round ${round}`, 'in progress']);
      savePlan();
      gate.commit(`docs(calc): plan P04 late fix round ${round}`);
      rows.at(-1)[2] = 'completed';
      savePlan();
      gate.write('src/total.mjs', `${text}// round ${round}\n`);
      gate.write(TOTAL, `${readFileSync(join(gate.dir, TOTAL), 'utf8')}// round ${round}\n`);
      for (const path of extra) gate.write(path, `export const helper = ${round + 1};\n`);
      return gate.commit(`${FIX_SUBJECT}\n\nLate-Fix: P04 ${card}`);
    },
    // A `Late Fix` round that changes only a path of `calc`'s Oracle.
    fixtureRound() {
      const preFix = gate.git('rev-parse', 'HEAD');
      cards.push(fixtureCard(preFix));
      rows.push(['S14', 'Repair fixtures for S01', 'completed']);
      savePlan();
      gate.write(GUARD, `${readFileSync(join(gate.dir, GUARD), 'utf8')}// repaired\n`);
      gate.commit('test(calc): repair P04 fixtures\n\nLate-Fix: P04 S14');
    },
    stopCard() {
      cards.push('## S17 - Late Fix stopped: spec-gap\n\n- **Kind:** fix\n- **Diagnosis:** the spec is silent\n');
      rows.push(['S17', 'Late Fix stopped: spec-gap', 'blocked']);
      savePlan();
      gate.commit('docs(calc): block S17');
    },
    gateAnswers(exit, result) {
      writeFileSync(
        gateState,
        JSON.stringify({
          exit,
          result: {
            files: ['src/total.mjs'],
            unitSuites: [TOTAL],
            counts: { killed: 3, timeout: 0, survived: result.survivors?.length ?? 0, noCoverage: 0 },
            survivors: [],
            cause: null,
            log: null,
            ...result,
          },
        }),
      );
    },
    gateRuns: () =>
      existsSync(gateLog) ? outputLines(readFileSync(gateLog, 'utf8')).map((line) => JSON.parse(line)) : [],
    cleanup() {
      gate.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

function withRepo(options, body) {
  const fx = lateRepo(options);
  try {
    body(fx);
  } finally {
    fx.cleanup();
  }
}

const rounds = (fx, count) => {
  for (let round = 1; round <= count; round += 1) {
    fx.lateFix({ card: `S${13 + round}`, round, src: source() });
  }
};

const openRound = (fx) => fx.script('late-fix.mjs', 'open', 'calc', 'P04');
const step = (fx) => fx.script('phase-step.mjs', 'calc', 'P04');
const late = (fx) => fx.script('mutation-round.mjs', 'late', 'calc', 'P04');

const assertStep = (fx, expected) => {
  const res = step(fx);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.deepEqual(res.lines, [expected]);
};

test('[Q-bounded-late-fixes] late-fix open counts 3 rounds and stalls after the third', () => {
  withRepo({}, (fx) => {
    rounds(fx, 2);
    const third = openRound(fx);
    assert.equal(third.status, 0, third.stdout + third.stderr);
    assert.deepEqual(third.lines, [
      'Late Fix round: 3 of 3',
      `Pre-fix: ${fx.gate.git('rev-parse', 'HEAD')}`,
      GUARD_BREAK,
    ]);
  });
  withRepo({}, (fx) => {
    rounds(fx, 3);
    const fourth = openRound(fx);
    assert.equal(fourth.status, 5, fourth.stdout + fourth.stderr);
    assert.ok(
      fourth.lines.includes('Stall: late fixes did not converge after 3 rounds - 1 breaks remain'),
      fourth.stdout,
    );
    assert.equal(fx.gate.git('status', '--porcelain'), '');
  });
});

test('[R201-09] late-fix open starts a round for a run that named no failing test', () => {
  withRepo({ unnamed: true }, (fx) => {
    const res = openRound(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(res.lines, [
      'Late Fix round: 1 of 3',
      `Pre-fix: ${fx.gate.git('rev-parse', 'HEAD')}`,
      UNNAMED_BREAK,
    ]);
  });
});

test('[R201-10] a failing Known failures test of a later owner never becomes a break in rerun', () => {
  withRepo({ known: true }, (fx) => {
    fx.lateFix();
    const res = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Break:')),
      [],
    );
    assert.deepEqual(fx.ran().files, [GUARD, TOTAL]);
    assert.deepEqual(fx.record().suite.breaks, []);
  });
});

test('[R201-02] a stop Card or a merge of main restarts the Late Fix round count', () => {
  withRepo({}, (fx) => {
    rounds(fx, 3);
    fx.stopCard();
    const res = openRound(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(res.lines[0], 'Late Fix round: 1 of 3');
  });
  withRepo({}, (fx) => {
    rounds(fx, 3);
    fx.gate.mergeMain();
    const res = openRound(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(res.lines[0], 'Late Fix round: 1 of 3');
  });
});

test('[R201-03] rerun runs only the broken test and the Late Fix own tests', () => {
  withRepo({}, (fx) => {
    fx.lateFix();
    const res = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(res.lines.includes('Late Fix rerun: pass - 2 tests'), res.stdout);
    assert.deepEqual(fx.ran(), {
      files: [GUARD, TOTAL],
      tests: [`${GUARD} ${GUARD_TITLE}`, `${TOTAL} ${TOTAL_TITLE}`],
    });
  });
});

test('[R201-04] a failing rerun names the Late Fix commit and each break, and runs nothing by itself', () => {
  withRepo({}, (fx) => {
    const sha = fx.lateFix({ src: source() });
    const res = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.ok(res.lines.includes('Late Fix rerun: fail - 1 of 2 tests'), res.stdout);
    assert.deepEqual(
      res.lines.filter((line) => /^(Fix commit|Break|Passed by itself):/.test(line)),
      [`Fix commit: ${sha.slice(0, 7)} ${FIX_SUBJECT}`, GUARD_BREAK],
    );
    assert.deepEqual(fx.ran().files, [GUARD, TOTAL]);
  });
  withRepo({}, (fx) => {
    fx.lateFix({ src: source({ guard: true, broken: true }) });
    fx.gate.commit('docs(calc): complete P04 review');
    const measured = late(fx);
    assert.equal(measured.status, 0, measured.stdout + measured.stderr);
    const res = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Break:')),
      [`Break: ${TOTAL} - ${TOTAL_TITLE}`],
    );
    assertStep(fx, 'Step: late-fix');
  });
});

test('[R206-01] a changed shared file, matched without case, starts one full suite run', () => {
  const tracked = 'tests/support/Harness.mjs';
  withRepo({ list: `{"shared": ["${SHARED}"]}\n`, support: tracked }, (fx) => {
    fx.lateFix({ extra: [tracked] });
    const res = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(res.lines[0], `Shared file changed: ${SHARED} - full suite runs again`);
    assert.ok(res.lines.includes('Gate suites: full'), res.stdout);
    assert.deepEqual(fx.ran().files, ALL_FILES);
  });
});

test('[R206-02] an invalid list runs the full suite, and a missing list is named once', () => {
  withRepo({ list: '{"shared": ["tests/**"]}\n' }, (fx) => {
    fx.lateFix();
    const res = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(
      res.lines[0],
      'Shared files: suite.workflow.json is not valid - tests/** is a glob; full suite runs again',
    );
    assert.deepEqual(fx.ran().files, ALL_FILES);
  });
  withRepo({ list: null }, (fx) => {
    fx.lateFix();
    const first = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.equal(first.lines[0], 'Shared files: no list at suite.workflow.json');
    assert.deepEqual(fx.ran().files, [GUARD, TOTAL]);
    const second = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.ok(!second.stdout.includes('Shared files:'), second.stdout);
  });
});

test('[R206-03] suite.workflow.json of this repository lists the 11 shared files', () => {
  const check = 'core/tools/workflow-check/tests/support';
  const expected = [
    'package.json',
    'package-lock.json',
    `${check}/cpu-time.mjs`,
    `${check}/fixtures.mjs`,
    `${check}/harness.mjs`,
    `${check}/retired-skeleton.mjs`,
    `${check}/skill-command.mjs`,
    'core/tools/workflow-core/support/gate-repo.mjs',
    'core/tools/workflow-core/support/harness.mjs',
    'core/tools/workflow-core/tests/support/queue-repo.mjs',
    'tests/skill-review/fixtures/block-network.mjs',
  ];
  const file = join(repoRoot, 'suite.workflow.json');
  assert.ok(existsSync(file), 'suite.workflow.json is missing at the repository root');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(data), ['shared']);
  assert.deepEqual([...data.shared].sort(), [...expected].sort());
  for (const path of expected) assert.ok(existsSync(join(repoRoot, path)), `${path} does not exist`);
});

test('[R203-01] late measures from before the Late Fix, records its survivor, and runs once', () => {
  withRepo({ mutation: true }, (fx) => {
    const sha = fx.lateFix();
    const survivor = (survivorId, line) => ({
      id: survivorId,
      file: 'src/total.mjs',
      line,
      mutator: 'Arith',
      status: 'survived',
      diff: 'left - right',
    });
    fx.gateAnswers(2, { survivors: [survivor(SURVIVOR_CHANGED, 2), survivor(SURVIVOR_UNCHANGED, 4)] });
    const head = fx.gate.git('rev-parse', 'HEAD');
    const before = readFileSync(join(fx.gate.dir, PHASE), 'utf8');

    const res = late(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const runs = fx.gateRuns();
    assert.equal(runs.length, 1);
    assert.equal(runs[0][runs[0].indexOf('--since') + 1], fx.gate.git('rev-parse', `${sha}^`));
    assert.deepEqual(fx.record().late.survivors, [SURVIVOR_CHANGED]);
    assert.equal(fx.record().late.measured, head);
    assert.equal(readFileSync(join(fx.gate.dir, PHASE), 'utf8'), before);
    assert.equal(fx.gate.git('status', '--porcelain'), '');

    const again = late(fx);
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.equal(fx.gateRuns().length, 1);
  });
});

test('[R203-02] a failed Late Fix mutation run does not stop, and a contract breach does', () => {
  withRepo({ mutation: true }, (fx) => {
    fx.lateFix();
    fx.gateAnswers(1, { counts: { killed: 17, timeout: 3, survived: 0, noCoverage: 0 }, cause: CAUSE });
    const res = late(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(res.lines.includes(`Mutation of Late Fix S14 failed: ${CAUSE}`), res.stdout);
  });
  withRepo({ mutation: true }, (fx) => {
    fx.lateFix();
    fx.gateAnswers(3, {});
    const res = late(fx);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.ok(
      res.lines.includes('Mutation stopped: gate script broke the Mutation Contract - exit code 3'),
      res.stdout,
    );
    assert.ok(res.lines.includes('Continue: run /fake-mut in a fresh Conversation.'), res.stdout);
  });
});

test('[R201-05] phase-step names the Late Fix steps in order', () => {
  const inOrder = (fx) => {
    assertStep(fx, `Step: review refix ${fx.head}`);
    fx.gate.commit('docs(calc): complete P04 review');
    assertStep(fx, 'Step: late mutation');
    const measured = late(fx);
    assert.equal(measured.status, 0, measured.stdout + measured.stderr);
    assertStep(fx, 'Step: rerun');
    const rerun = fx.gate.run('rerun', 'calc', 'P04');
    assert.equal(rerun.status, 0, rerun.stdout + rerun.stderr);
    assertStep(fx, 'Step: trace');
  };
  withRepo({ mutation: true }, (fx) => {
    fx.gateAnswers(0, {});
    fx.lateFix();
    inOrder(fx);
  });
  withRepo({}, (fx) => {
    fx.lateFix({ src: source() });
    const secondPreFix = fx.gate.git('rev-parse', 'HEAD');
    fx.lateFix({ card: 'S15', round: 2 });
    assertStep(fx, `Step: review refix ${secondPreFix}`);
  });
  withRepo({}, (fx) => {
    fx.fixtureRound();
    assertStep(fx, 'Step: rerun');
  });
  withRepo({ mutation: true, list: `{"shared": ["${SHARED}"]}\n` }, (fx) => {
    fx.gateAnswers(0, {});
    fx.lateFix({ extra: [SHARED] });
    inOrder(fx);
  });
});

test('[R203-03] late records its survivor under a diff.dstPrefix setting', () => {
  withRepo({ mutation: true }, (fx) => {
    fx.lateFix();
    fx.gate.git('config', 'diff.dstPrefix', 'new/');
    fx.gateAnswers(2, {
      survivors: [
        {
          id: SURVIVOR_CHANGED,
          file: 'src/total.mjs',
          line: 2,
          mutator: 'Arith',
          status: 'survived',
          diff: 'left - right',
        },
      ],
    });

    const res = late(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(fx.gateRuns().length, 1);
    assert.deepEqual(fx.record().late.survivors, [SURVIVOR_CHANGED]);
  });
});

test('[R203-04] late records its survivor when a 70 MB file is committed after the Late Fix', () => {
  withRepo({ mutation: true }, (fx) => {
    fx.lateFix();
    fx.gate.write('assets/clip.bin', Buffer.alloc(70 * 1024 * 1024));
    fx.gate.commit('feat(calc): add a clip');
    fx.gateAnswers(2, {
      survivors: [
        {
          id: SURVIVOR_CHANGED,
          file: 'src/total.mjs',
          line: 2,
          mutator: 'Arith',
          status: 'survived',
          diff: 'left - right',
        },
      ],
    });

    const res = late(fx);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(fx.gateRuns().length, 1);
    assert.deepEqual(fx.record().late.survivors, [SURVIVOR_CHANGED]);
  });
});
