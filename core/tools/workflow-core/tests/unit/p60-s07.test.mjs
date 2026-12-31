// Locked unit suite for the cases of P49 S11 that prove only the text of the final-check lines, over an in-memory
// repository. A run of `landing-checks.mjs` is `landingCommand([], port)`.
import assert from 'node:assert/strict';
import test from 'node:test';

const landing = await import('../../../../skills/pull-work/scripts/landing-command-core.mjs').catch(() => ({}));
const phaseRecord = await import('../../../../skills/pull-work/scripts/phase-record-core.mjs').catch(() => ({}));

// Moved from acceptance/p49-s11.test.mjs.
const SUITE = 'node --test "tests/unit/*.test.mjs"';
const ENABLED = 'acme-mut (node-esm)';

const scoreOfValue = (value, verdict, limit = false) => ({ value, limit, verdict });
const MEETS = 'meets the 90% target';
const BELOW = 'below the 90% target';
const UNVERIFIED = '90% target not verified';

const ids = (count) => Array.from({ length: count }, (_, i) => `s-${i + 1}`);

function planText(slug, phase, lane) {
  const file = `phase-${phase.slice(1)}`;
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    `- Lane: ${lane}`,
    '- Next: done',
    lane === 'small' ? '- Tests locked: none (small lane)' : '- Tests locked: `1a2b3c4`',
    '- Oracle: `tests/acceptance`',
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    `| ${phase} | work | completed | R3 | [${file}](${file}.md) |`,
    '',
  ].join('\n');
}

function phaseText(slug, phase, mutation, lateCards) {
  const cards = lateCards.flatMap((card, i) => [
    `## ${card} - Repair a suite break in ${slug}`,
    '',
    '- **Kind:** fix',
    `- **Late Fix:** round ${i + 1}`,
    '- **Depends on:** none',
    '- **Tier:** junior - one guard',
    `- **Files:** edit \`src/${slug}.mjs\``,
    '',
  ]);
  return [
    `# ${phase} - work`,
    '',
    '- **Outcome:** work',
    '- **Gate:**',
    `  - suite: \`${SUITE}\``,
    `  - mutation: ${mutation}`,
    '',
    '## S01 - Build the total',
    '',
    '- **Kind:** build',
    '- **Depends on:** none',
    '- **Tier:** junior - one function',
    `- **Files:** edit \`src/${slug}.mjs\``,
    '',
    ...cards,
  ].join('\n');
}

// `products` is [{ slug, phase, lane?, mutation?, late? }], all of them completed on one Working Branch.
function branchRepo(products = [{ slug: 'calc', phase: 'P04' }]) {
  const texts = new Map();
  const records = new Map();
  // The first-parent commits of the branch, oldest first.
  const commits = [];
  const commit = () => {
    const sha = `c${commits.length + 1}`.padEnd(40, '0');
    commits.push(sha);
    return sha;
  };
  commit(); // docs: start main
  for (const { slug, phase, lane = 'standard', mutation = ENABLED, late = [] } of products) {
    texts.set(`.workflow/plans/${slug}/plan.md`, planText(slug, phase, lane));
    texts.set(`.workflow/plans/${slug}/phase-${phase.slice(1)}.md`, phaseText(slug, phase, mutation, late));
  }
  commit(); // docs: plan the work

  const phaseOf = (slug) => products.find((product) => product.slug === slug).phase;
  const port = {
    // Sorted by slug, as the Products of a branch are listed.
    products: () =>
      products.map(({ slug, phase }) => ({ slug, completed: [phase] })).sort((a, b) => (a.slug < b.slug ? -1 : 1)),
    chain: () => [...commits].reverse(),
    read: (path) => texts.get(path) ?? null,
    readRecord: (slug, phase) => {
      const text = records.get(`${slug}-${phase}`) ?? '';
      return phaseRecord.parseRecord(text);
    },
  };
  return {
    port,
    // Commits the Phase's product change and its review; returns HEAD, where the steps of the Phase end.
    build() {
      commit();
      return commit();
    },
    lateFix() {
      return commit();
    },
    save(slug, record) {
      records.set(
        `${slug}-${phaseOf(slug)}`,
        JSON.stringify({ version: 2, mutation: null, suite: null, late: null, ...record }),
      );
    },
  };
}

function assertLines(repo, expected) {
  const out = landing.landingCommand([], repo.port);
  const lines = out.stdout.split(/\r?\n/).filter((line) => line !== '');
  assert.deepEqual(lines, expected, out.stderr);
  assert.equal(out.code, 0, out.stderr);
}

// `record.mutation` of an ended step. `targets` and `closed` are counts, null when no fix round ran.
function step(head, { score, targets = null, closed = null, unproven = [], questions = [] }) {
  return {
    head,
    addon: 'acme-mut',
    state: 'ended',
    files: ['src/total.mjs'],
    killed: 41,
    score,
    targets,
    closed,
    unproven,
    claims: [],
    questions,
  };
}

const suite = (head, alone = []) => ({
  head,
  command: SUITE,
  files: ['tests/unit/total.test.mjs'],
  ended: true,
  breaks: [],
  alone,
  unnamed: false,
});

const passedAlone = (name) => ({ path: 'tests/unit/total.test.mjs', title: name, id: null });

const lateRecord = (sha, { survivors = [], notMeasured = [] } = {}) => ({
  measured: sha,
  survivors,
  notMeasured,
  rerun: sha,
  noList: false,
});

test('[R207-01] an upper limit with a fix round gives one Mutation line', () => {
  const repo = branchRepo();
  const head = repo.build('calc');
  repo.save('calc', {
    mutation: step(head, {
      score: scoreOfValue('97.8', UNVERIFIED, true),
      targets: 48,
      closed: 38,
      unproven: ids(10),
    }),
    suite: suite(head),
  });
  assertLines(repo, [
    'Mutation: score at most 97.8% on changed lines - 90% target not verified; fix round closed 38 of 48 survivors; 10 unproven',
  ]);
});

test('[Q-mutation-score-target] a score below the target is shown with the Late Fix survivors and exit 0', () => {
  const repo = branchRepo([{ slug: 'calc', phase: 'P04', late: ['S14'] }]);
  const head = repo.build('calc');
  const fix = repo.lateFix('calc', 'S14');
  repo.save('calc', {
    mutation: step(head, { score: scoreOfValue('84.2', BELOW), targets: 20, closed: 8, unproven: ids(12) }),
    suite: suite(head),
    late: lateRecord(fix, { survivors: ['late-1', 'late-2'] }),
  });
  assertLines(repo, [
    'Mutation: score 84.2% on changed lines - below the 90% target; fix round closed 8 of 20 survivors; 14 unproven, 2 of them from Late Fixes',
    'Late Fixes: 1 (S14)',
  ]);
});

test('[R207-02] a clean step shows 100.0%, and mutation none or a small lane shows nothing', () => {
  const clean = branchRepo();
  const none = branchRepo([{ slug: 'calc', phase: 'P04', mutation: 'none' }]);
  const small = branchRepo([{ slug: 'calc', phase: 'P04', lane: 'small' }]);

  let head = clean.build('calc');
  clean.save('calc', { mutation: step(head, { score: scoreOfValue('100.0', MEETS) }), suite: suite(head) });
  assertLines(clean, ['Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven']);

  head = none.build('calc');
  none.save('calc', { mutation: { head, state: 'ended', addon: null }, suite: suite(head) });
  assertLines(none, []);

  head = small.build('calc');
  small.save('calc', { suite: suite(head) });
  assertLines(small, []);
});

test('[R207-03] without a score the line holds the Late Fix survivor and the unmeasured Card', () => {
  const survivor = branchRepo([{ slug: 'calc', phase: 'P04', late: ['S14'] }]);
  const unmeasured = branchRepo([{ slug: 'calc', phase: 'P04', late: ['S13', 'S14'] }]);

  let head = survivor.build('calc');
  let fix = survivor.lateFix('calc', 'S14');
  survivor.save('calc', {
    mutation: step(head, { score: null }),
    suite: suite(head),
    late: lateRecord(fix, { survivors: ['late-1'] }),
  });
  assertLines(survivor, [
    'Mutation: no score on changed lines; 1 unproven, 1 of them from Late Fixes',
    'Late Fixes: 1 (S14)',
  ]);

  head = unmeasured.build('calc');
  unmeasured.lateFix('calc', 'S13');
  fix = unmeasured.lateFix('calc', 'S14');
  unmeasured.save('calc', {
    mutation: step(head, { score: null }),
    suite: suite(head),
    late: lateRecord(fix, { survivors: ['late-1'], notMeasured: ['S14'] }),
  });
  assertLines(unmeasured, [
    'Mutation: no score on changed lines; 1 unproven, 1 of them from Late Fixes; S14 not measured',
    'Late Fixes: 2 (S13, S14)',
  ]);
});

test('[R207-04] a test that passed by itself and an open question follow the Mutation line', () => {
  const repo = branchRepo();
  const head = repo.build('calc');
  const question = { id: 's-1', path: 'src/tax.mjs', line: 7, input: '""', code: 'throws', mutant: 'returns 0' };
  repo.save('calc', {
    mutation: step(head, {
      score: scoreOfValue('93.5', MEETS),
      targets: 5,
      closed: 4,
      unproven: ['s-1'],
      questions: [question],
    }),
    suite: suite(head, [passedAlone('total adds')]),
  });
  assertLines(repo, [
    'Mutation: score 93.5% on changed lines - meets the 90% target; fix round closed 4 of 5 survivors; 1 unproven',
    'Tests that passed only by themselves: 1',
    'Open spec questions: 1',
    '- src/tax.mjs:7 - input: "" - code: throws; mutant: returns 0',
  ]);
});

test('[R207-06] a lost record and a record that is not valid are shown as not available', () => {
  const lost = branchRepo();
  const invalid = branchRepo();

  let head = lost.build('calc');
  lost.save('calc', { suite: suite(head) });
  assertLines(lost, ['Mutation: not available - no saved result']);

  head = invalid.build('calc');
  invalid.save('calc', { mutation: 7, suite: suite(head, [passedAlone('total adds')]) });
  assertLines(invalid, ['Final checks: not available - mutation record is not valid']);
});

test('[R207-09] of two steps that ended on one commit, the one with a score gives the Mutation line', () => {
  const repo = branchRepo([
    { slug: 'calc', phase: 'P04', mutation: 'none' },
    { slug: 'ledger', phase: 'P02' },
  ]);
  repo.build('calc');
  const head = repo.build('ledger');
  // The port lists `calc` before `ledger`, so the skipped step is the first-listed record.
  repo.save('calc', { mutation: { head, state: 'ended', addon: null }, suite: suite(head) });
  repo.save('ledger', { mutation: step(head, { score: scoreOfValue('84.2', BELOW) }), suite: suite(head) });
  assertLines(repo, ['Mutation: score 84.2% on changed lines - below the 90% target; 0 unproven']);
});

// A completed `standard`-lane Phase whose record has no mutation step and nothing else to count.
function assertNoMutationLine(gateLine) {
  const repo = branchRepo([{ slug: 'calc', phase: 'P04', mutation: gateLine }]);
  const head = repo.build('calc');
  repo.save('calc', { suite: suite(head) });
  assertLines(repo, []);
}

test('[R207-10] a Gate mutation line that was skipped gives no Mutation line', () => {
  assertNoMutationLine('skipped - no Mutation Config at mutation.workflow.json');
});

test('[R207-11] a legacy unsupported Gate mutation line gives no Mutation line', () => {
  assertNoMutationLine('unsupported for rust');
});

test('[R207-12] a Gate mutation line with none in backticks gives no Mutation line', () => {
  assertNoMutationLine('`none`');
});
