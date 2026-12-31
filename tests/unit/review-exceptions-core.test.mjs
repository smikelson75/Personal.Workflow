import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewExceptions } from '../../core/skills/pull-work/scripts/review-exceptions-core.mjs';

const USAGE = 'usage: node review-exceptions.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>\n';
const entry = (parts = {}) => ({
  file: './src/a.mjs',
  line: 10,
  scope: 'line',
  rules: ['r1', 'r2'],
  reason: 'why  it\nstays',
  planned: false,
  ...parts,
});
const LINE = 'Lint Exception: src/a.mjs:10 - r1,r2 - why it stays\n';
const printed = (stdout = '') => ({ code: 0, stdout, stderr: '' });
const commit = (sha, subject, line) => ({ sha, subject, body: `${subject}\n\n${line}\n` });

function fakePort(parts = {}) {
  return {
    hasConfig: () => true,
    scope: () => ({ status: 0, stdout: 'base: x\nfile: src/a.mjs\n', stderr: '' }),
    branchExceptions: () => ({ entries: [entry()] }),
    mergeBase: () => 'base',
    commitOf: (ref) => `sha-${ref}`,
    commits: () => [],
    holdsConfig: () => true,
    subjectOf: () => 'docs(calc): review',
    textAt: () => null,
    diff: () => '',
    ...parts,
  };
}

const sweep = (parts) => reviewExceptions(['sweep', 'calc', 'P04'], fakePort(parts));
const refix = (parts) => reviewExceptions(['refix', 'calc', 'abc'], fakePort(parts));

test('each wrong argument list gives the usage', () => {
  const wrong = [
    [],
    ['sweep', 'calc'],
    ['sweep', 'calc', 'P04', 'more'],
    ['sweep', 'Calc', 'P04'],
    ['sweep', 'calc', 'P4'],
    ['refix', 'calc', ''],
    ['merge', 'calc'],
    ['other', 'calc', 'abc'],
  ];
  for (const args of wrong)
    assert.deepEqual(reviewExceptions(args, fakePort()), { code: 2, stdout: '', stderr: USAGE }, args.join(' '));
});

test('without a Lint Config it exits 0 before the argument check', () => {
  assert.deepEqual(reviewExceptions([], { hasConfig: () => false }), printed());
});

test('a stop of the scope is passed on', () => {
  const stop = { status: 3, stdout: 'out\n', stderr: 'err\n' };
  assert.deepEqual(sweep({ scope: () => stop }), { code: 3, stdout: 'out\n', stderr: 'err\n' });
  assert.equal(sweep({ scope: () => ({ ...stop, status: null }) }).code, 1);
});

test('the file lines of the scope and the merge base reach the exception read', () => {
  const seen = [];
  sweep({ branchExceptions: (...args) => (seen.push(args), null) });
  assert.deepEqual(seen, [['base', ['src/a.mjs']]]);
});

test('no lint outcome prints nothing', () => {
  assert.deepEqual(sweep({ branchExceptions: () => null }), printed());
});

test('a stopped exception read exits 3 with the stop lines', () => {
  const branchExceptions = () => ({ stopped: 'no engine', addon: null });
  assert.deepEqual(sweep({ branchExceptions }), {
    code: 3,
    stdout: 'Lint stopped: no engine\nCorrect or delete lint.workflow.json, then rerun /pull-work calc.\n',
    stderr: '',
  });
});

test('a planned entry is not printed', () => {
  assert.deepEqual(sweep({ branchExceptions: () => ({ entries: [entry({ planned: true })] }) }), printed());
});

test('an entry with no rule or no reason says so', () => {
  const branchExceptions = () => ({ entries: [entry({ rules: [], reason: null })] });
  assert.deepEqual(sweep({ branchExceptions }), printed('Lint Exception: src/a.mjs:10 - (no rule) - (no reason)\n'));
});

test('each verb with no judged commit prints every entry and reads no diff', () => {
  const diff = () => assert.fail('diff was read');
  assert.deepEqual(sweep({ diff }), printed(LINE));
  for (const verb of ['refix', 'merge']) {
    const port = fakePort({ diff, holdsConfig: () => false });
    assert.deepEqual(reviewExceptions([verb, 'calc', 'abc'], port), printed(LINE), verb);
  }
});

test('refix judges from the pre-fix and merge from the first parent', () => {
  for (const [verb, sha] of [
    ['refix', 'sha-abc'],
    ['merge', 'sha-abc^1'],
  ]) {
    const seen = [];
    const port = fakePort({ diff: (...args) => (seen.push(args), '') });
    assert.deepEqual(reviewExceptions([verb, 'calc', 'abc'], port), printed());
    assert.deepEqual(seen, [[sha, 'src/a.mjs']]);
  }
});

test('a judged commit without a Lint Config prints every entry', () => {
  assert.deepEqual(refix({ holdsConfig: () => false }), printed(LINE));
});

test('a hunk that touches an entry prints it, another hunk does not', () => {
  assert.deepEqual(refix({ diff: () => '@@ -12 +12 @@\n' }), printed(LINE));
  assert.deepEqual(refix({ diff: () => '@@ -40 +40 @@\n' }), printed());
});

const trailer = (phase) => `Audit-Review: ${phase} sweep contract=0 trust=0 sibling=0 fix=0 dropped=0`;
const round = (subject, line) => ({ commits: () => [commit('c1', subject, line)], diff: () => '' });

test('a Review trailer of the Phase under the slug is the judged commit', () => {
  assert.deepEqual(sweep(round('docs(calc): review', trailer('P04'))), printed());
});

test('a trailer of another Phase or another scope is not a round', () => {
  assert.deepEqual(sweep(round('docs(calc): review', trailer('P05'))), printed(LINE));
  assert.deepEqual(sweep(round('docs(other): review', trailer('P04'))), printed(LINE));
});

test('a blocked Card prints the entry only when it names its old line', () => {
  const blocked = (text) => ({
    ...round('docs(calc): review', trailer('P04')),
    subjectOf: () => 'docs(calc): block S02',
    textAt: (sha, path) => (path === '.workflow/plans/calc/phase-04.md' ? text : null),
  });
  assert.deepEqual(sweep(blocked('## S02 - fix\n\nsrc/a.mjs:10\n')), printed(LINE));
  assert.deepEqual(sweep(blocked('## S02 - fix\n\nsrc/a.mjs:100\n')), printed());
  assert.deepEqual(sweep(blocked('## S03 - fix\n\nsrc/a.mjs:10\n')), printed());
  assert.deepEqual(sweep(blocked(null)), printed());
});

test('an error of the port passes through', () => {
  const mergeBase = () => {
    throw new Error('git failed');
  };
  assert.throws(() => sweep({ mergeBase }), /git failed/);
});

test('a slug or Phase that is only partly right gives the usage', () => {
  const wrong = [
    ['sweep', 'calc!', 'P04'],
    ['sweep', 'calc', 'XP04'],
    ['sweep', 'calc', 'P04x'],
  ];
  for (const args of wrong) assert.equal(reviewExceptions(args, fakePort()).code, 2, args.join(' '));
});

test('a commit subject without a scope is no round', () => {
  assert.deepEqual(sweep(round('Merge branch main', trailer('P04'))), printed(LINE));
});

test('without a round no commit is asked for the Lint Config', () => {
  const holdsConfig = () => assert.fail('a commit was asked');
  assert.deepEqual(sweep({ holdsConfig }), printed(LINE));
});

test('a judged commit that blocked no Card reads no phase file', () => {
  const textAt = () => assert.fail('a phase file was read');
  assert.deepEqual(sweep({ ...round('docs(calc): review', trailer('P04')), textAt }), printed());
});

test('refix takes no name from a blocked Card', () => {
  const blocked = { subjectOf: () => 'docs(calc): block S02', textAt: () => '## S02 - fix\n\nsrc/a.mjs:10\n' };
  assert.deepEqual(refix(blocked), printed());
});

test('the reason is printed without the space around it', () => {
  const entries = (reason) => ({ branchExceptions: () => ({ entries: [entry({ reason })] }) });
  const line = 'Lint Exception: src/a.mjs:10 - r1,r2 -';
  assert.deepEqual(sweep(entries('  kept\n')), printed(`${line} kept\n`));
  assert.deepEqual(sweep(entries(' \n ')), printed(`${line} (no reason)\n`));
});
