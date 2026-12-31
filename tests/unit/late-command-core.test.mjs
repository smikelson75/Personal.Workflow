import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lateChanges, lateCommand } from '../../core/skills/pull-work/scripts/late-command-core.mjs';

const PHASE = '.workflow/plans/calc/phase-04.md';
const USAGE = 'usage: node late-fix.mjs open <slug> <PNN> [--finding]\n';

const card = (id, round) => [
  `## ${id} - fix`,
  '',
  '- **Kind:** fix',
  ...(round === undefined ? [] : [`- **Late Fix:** round ${round}`]),
  '',
];
const phaseText = (...cards) => ['# P04 - work', '', ...cards.flat()].join('\n');
const broken = { breaks: [{ path: 'tests/calc/sum.test.mjs', id: 'R3-01' }], unnamed: false };

function fakePort({ phase = phaseText(), suite = broken, merged = '', head = 'abc123' } = {}) {
  return {
    read: (path) => (path === PHASE ? phase : null),
    readRecord: () => ({ suite }),
    mergedPhase: () => merged,
    head: () => head,
  };
}

const open = (port, ...more) => lateCommand(['open', 'calc', 'P04', ...more], port);
const stopped = (reason) => ({ code: 3, stdout: `Late Fix stopped: ${reason}\n`, stderr: '' });
const three = phaseText(card('S01', 1), card('S02', 2), card('S03', 3));

test('a wrong argument list gives the usage', () => {
  const wrong = [
    [],
    ['open'],
    ['open', 'calc!', 'P04'],
    ['open', 'calc', 'P04x'],
    ['open', 'calc', 'xP04'],
    ['close', 'calc', 'P04'],
    ['open', 'Calc', 'P04'],
    ['open', 'calc', 'P4'],
    ['open', 'calc'],
    ['open', 'calc', 'P04', '--other'],
    ['open', 'calc', 'P04', '--finding', 'more'],
  ];
  for (const args of wrong) assert.deepEqual(lateCommand(args, {}), { code: 2, stdout: '', stderr: USAGE });
});

test('a missing phase file stops', () => {
  assert.deepEqual(open(fakePort({ phase: null })), stopped(`missing ${PHASE}`));
});

test('a round opens with the breaks and HEAD', () => {
  const result = open(fakePort());
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const lines = result.stdout.split('\n');
  assert.deepEqual(lines.slice(0, 2), ['Late Fix round: 1 of 3', 'Pre-fix: abc123']);
  assert.ok(result.stdout.includes('tests/calc/sum.test.mjs'));
});

test('without an open break a round stops, unless it is for a finding', () => {
  for (const suite of [null, { breaks: [], unnamed: false }]) {
    assert.deepEqual(open(fakePort({ suite })), stopped('no open break'));
    assert.deepEqual(open(fakePort({ suite }), '--finding'), {
      code: 0,
      stdout: 'Late Fix round: 1 of 3\nPre-fix: abc123\n',
      stderr: '',
    });
  }
});

test('the fourth round is a Stall', () => {
  assert.deepEqual(open(fakePort({ phase: three, suite: null }), '--finding'), {
    code: 5,
    stdout: 'Stall: late fixes did not converge after 3 rounds - 0 breaks remain\n',
    stderr: '',
  });
});

test('rounds merged to main do not count', () => {
  const result = open(fakePort({ phase: three, merged: phaseText(card('S01', 1)) }));
  assert.ok(result.stdout.startsWith('Late Fix round: 3 of 3\n'));
});

test('a missing HEAD stops', () => {
  assert.deepEqual(open(fakePort({ head: null })), stopped('cannot read HEAD from git'));
});

test('an error that is no stop passes through', () => {
  const port = {
    ...fakePort(),
    readRecord: () => {
      throw new Error('no record');
    },
  };
  assert.throws(() => open(port), /no record/);
});

test('lateChanges keeps the Late Fix commits and the Cards completed since the start', () => {
  const phase = phaseText(card('S01', 1), card('S02', 1), card('S03'));
  const plan = (first, second) =>
    ['## P04 slices', '', `| S01 | a | ${first} |`, `| S02 | b | ${second} |`, '| S03 | c | completed |', ''].join(
      '\n',
    );
  const commits = [
    { sha: 'a', subject: 'fix(calc): a', trailers: ['P04 S02'] },
    { sha: 'b', subject: 'feat(calc): b', trailers: [''] },
  ];
  const changes = lateChanges({
    slug: 'calc',
    phase: 'P04',
    commits,
    before: { planText: plan('completed', 'ready'), phaseText: phase },
    now: { planText: plan('completed', 'completed'), phaseText: phase },
  });
  assert.deepEqual(changes.completed, ['S02']);
  assert.deepEqual(
    changes.commits.map(({ sha, card: found }) => [sha, found.id, found.slug]),
    [['a', 'S02', 'calc']],
  );
});

test('with missing texts at the start every completed Card is new', () => {
  const changes = lateChanges({
    slug: 'calc',
    phase: 'P04',
    commits: [],
    before: { planText: '', phaseText: '' },
    now: { planText: '## Phases\n\n| P04 | work | completed | R3 |\n', phaseText: phaseText(card('S01', 1)) },
  });
  assert.deepEqual(changes, { commits: [], completed: ['S01'] });
});
test('without a slice table an unfinished Phase has completed no Late Fix Card', () => {
  const now = { planText: '## Phases\n\n| P04 | work | in progress | R3 |\n', phaseText: phaseText(card('S01', 1)) };
  const changes = lateChanges({
    slug: 'calc',
    phase: 'P04',
    commits: [],
    before: { planText: '', phaseText: '' },
    now,
  });
  assert.deepEqual(changes, { commits: [], completed: [] });
});
