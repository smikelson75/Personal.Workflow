import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retireLand } from '../../core/skills/retire-product/scripts/retire-land-command-core.mjs';
import { BranchStop } from '../../core/skills/pull-work/scripts/branch-core.mjs';

const USAGE =
  'usage: node retire-land.mjs <verify <slug> [into <t1>[, <t2>...]] | land <slug> [into <t1>[, <t2>...]] [--subject "<text>"] [--resynced]>';
const BRANCH = 'workflow/retire-calc';
const plan = (slug) => `.workflow/plans/${slug}/plan.md`;
const harness = (slug) => `- harness: \`run ${slug}\`\n`;
const passed = { status: 0, stdout: '' };
const failed = (stdout = '', status = 1) => ({ status, stdout });
const notOk = (title, ...details) =>
  [`not ok 1 - ${title}`, '  ---', ...details.map((d) => `  ${d}`), '  ...', ''].join('\n');

// A port of a ready branch; `calls` keeps the switches, harness starts, and squashes.
function fakePort({ files = {}, refs = {}, runs = {}, ...members } = {}) {
  const calls = [];
  let branch = BRANCH;
  return {
    calls,
    head: () => BRANCH,
    changed: () => [],
    ahead: () => 1,
    mainMoved: () => false,
    syncMain: () => calls.push('sync'),
    read: (path) => files[path] ?? null,
    textAt: (ref, path) => refs[`${ref}:${path}`] ?? null,
    reconciled: () => true,
    workflowCheck: () => ({ ok: true, output: [] }),
    planSlugs: () => [],
    testFilesAt: () => [],
    runHarness: (command) => {
      calls.push(`${branch}: ${command}`);
      return runs[`${branch === 'main' ? 'main ' : ''}${command}`] ?? passed;
    },
    runTests: () => [passed],
    repoPath: (location) => location.replace(/^\/repo\/?/, ''),
    switchTo: (name) => {
      branch = name;
      calls.push(`switch ${name}`);
    },
    tagged: () => [],
    branchPaths: () => [],
    subjects: () => [],
    mergeBase: () => 'base',
    addedPaths: () => [],
    shaOf: (ref) => (ref === 'main' ? '1111111aaa' : '2222222bbb'),
    squash: (name, subject) => {
      calls.push(`squash ${subject}`);
      return passed;
    },
    shortOf: () => '2222222',
    deleteBranch: () => {},
    pathsBetween: () => [],
    ...members,
  };
}

const verify = (port, ...words) => retireLand(['verify', 'calc', ...words], port);
const stop = (kind, ...lines) => ({
  code: 3,
  stdout: [`Landing stopped (${kind}): ${BRANCH} stays open.`, ...lines, ''].join('\n'),
  stderr: '',
});
const targetStop = (...lines) => stop('target-not-green', ...lines);
const withTarget = (text, parts) => fakePort({ files: { [plan('sum')]: text }, ...parts });

test('each usage error gives the usage on stderr', () => {
  for (const args of [
    [],
    ['verify'],
    ['apply', 'calc'],
    ['verify', 'Calc'],
    ['verify', 'calc', 'into'],
    ['verify', 'calc', 'onto', 'sum'],
    ['verify', 'calc', 'into', 'Sum'],
    ['verify', 'calc', '--resynced'],
    ['land', 'calc', '--force'],
    ['land', 'calc', '--subject'],
    ['land', 'calc', '--subject= '],
  ]) {
    assert.deepEqual(retireLand(args, {}), { code: 2, stdout: '', stderr: `${USAGE}\n` }, args.join(' '));
  }
});

test('both --subject forms give the squash subject', () => {
  for (const words of [['--subject', 'feat: x'], ['--subject=feat: x']]) {
    const port = fakePort();
    assert.equal(retireLand(['land', 'calc', ...words], port).code, 0);
    assert.deepEqual(port.calls, ['squash feat: x']);
  }
});

test('a wrong branch, a dirty tree, and no commit ahead stop', () => {
  const stopped = (parts) => {
    const out = verify(fakePort(parts));
    assert.equal(out.code, 3);
    return out.stdout;
  };
  assert.equal(stopped({ head: () => 'main' }), `Expected branch ${BRANCH}, found main.\n`);
  assert.ok(stopped({ changed: () => ['a/b.mjs'] }).includes('- a/: b.mjs\n'));
  assert.equal(stopped({ ahead: () => 0 }), `Nothing to land: ${BRANCH} has no commits ahead of main.\n`);
});

test('a BranchStop of the port becomes its text, and another error passes through', () => {
  const throwing = (err) =>
    fakePort({
      head: () => {
        throw err;
      },
    });
  assert.deepEqual(verify(throwing(new BranchStop(['Detached.']))), { code: 3, stdout: 'Detached.\n', stderr: '' });
  assert.throws(() => verify(throwing(new Error('git failed'))), /git failed/);
});

test('each Landing stopped result of verify', () => {
  const check = fakePort({ workflowCheck: () => ({ ok: false, output: ['bad'] }) });
  assert.deepEqual(verify(check), stop('workflow-check-failed', 'bad'));

  const target = withTarget('', { reconciled: () => false });
  assert.deepEqual(verify(target, 'into', 'sum'), targetStop('- sum: spec unreconciled'));

  const sibling = fakePort({
    files: { [plan('tax')]: harness('tax') },
    planSlugs: () => ['tax'],
    runs: { 'run tax': failed(notOk('adds')) },
  });
  assert.deepEqual(verify(sibling), stop('new-sibling-failure', '- tax > adds'));
});

test('a harness line gives its command with and without backticks', () => {
  for (const line of ['- harness: `npm test` - all', '- harness: npm test - all']) {
    const port = withTarget(`${line}\n`);
    verify(port, 'into', 'sum');
    assert.deepEqual(port.calls, [`${BRANCH}: npm test`]);
  }
});

test('an Oracle path loses the slash at its end, and its files run once', () => {
  const seen = [];
  const port = withTarget('- Oracle: `tests/sum/`, `tests/sum`\n', {
    testFilesAt: (path) => {
      seen.push(path);
      return [`${path}/a.test.mjs`];
    },
    runTests: (files) => {
      seen.push(files);
      return [passed];
    },
  });
  verify(port, 'into', 'sum');
  assert.deepEqual(seen, ['tests/sum', 'tests/sum', ['tests/sum/a.test.mjs']]);
});

test('a failure is named by its location, or by the slug without one', () => {
  const output =
    notOk('adds', "location: '/repo/tests/a.test.mjs:3:1'") + notOk('subtracts') + notOk('root', "location: '/repo'");
  const port = withTarget(harness('sum'), { runs: { 'run sum': failed(output) } });
  assert.deepEqual(
    verify(port, 'into', 'sum'),
    targetStop('- tests/a.test.mjs > adds', '- sum > subtracts', '- sum > root'),
  );
});

test('a nested failure is named once, without its parent', () => {
  const output = [
    '    not ok 1 - inner',
    '      ---',
    '      ...',
    'not ok 1 - group',
    '  ---',
    "  failureType: 'subtestsFailed'",
    '  ...',
  ].join('\n');
  const port = withTarget(harness('sum'), { runs: { 'run sum': failed(output) } });
  assert.deepEqual(verify(port, 'into', 'sum'), targetStop('- sum > inner'));
});

test('a start that fails and names no test gives its status, once for two such starts', () => {
  const one = withTarget(harness('sum'), { runs: { 'run sum': failed('', 7) } });
  assert.deepEqual(verify(one, 'into', 'sum'), targetStop('- sum > suite exited 7'));

  const two = withTarget('- Oracle: `tests`\n', {
    testFilesAt: () => ['tests/a.test.mjs'],
    runTests: () => [failed(), failed()],
  });
  assert.deepEqual(verify(two, 'into', 'sum'), targetStop('- sum > suite exited 1'));
});

test('a failure that main has too is a hold, and the branch is checked out again', () => {
  const port = fakePort({
    files: { [plan('tax')]: harness('tax') },
    planSlugs: () => ['tax', 'calc'],
    runs: { 'run tax': failed(notOk('old')), 'main run tax': failed(notOk('old')) },
  });
  const out = verify(port);
  assert.equal(out.code, 0);
  assert.ok(out.stdout.includes('- Pre-existing holds: tax > old\n'));
  assert.deepEqual(port.calls, [`${BRANCH}: run tax`, 'switch main', 'main: run tax', `switch ${BRANCH}`]);
});

test('a new failure of a sibling with a hold stops the landing', () => {
  const port = fakePort({
    files: { [plan('tax')]: harness('tax') },
    planSlugs: () => ['tax'],
    runs: { 'run tax': failed(notOk('old') + notOk('new')), 'main run tax': failed(notOk('old')) },
  });
  assert.deepEqual(verify(port), stop('new-sibling-failure', '- tax > new'));
});

test('the branch is checked out again when a start at main throws', () => {
  let starts = 0;
  const port = fakePort({
    files: { [plan('tax')]: harness('tax') },
    planSlugs: () => ['tax'],
    runHarness: () => {
      starts += 1;
      if (starts > 1) throw new Error('no start');
      return failed();
    },
  });
  assert.throws(() => verify(port), /no start/);
  assert.deepEqual(port.calls, ['switch main', `switch ${BRANCH}`]);
});

test('a ready branch lists the counts and an untested requirement', () => {
  const port = fakePort({
    files: { '.workflow/specs/sum-spec.md': '### R1 - kept\n' },
    refs: {
      'main:.workflow/specs/calc-spec.md': '### R1 - a\n### R2 - b\n',
      'HEAD:.workflow/specs/sum-spec.md': '### R1 - kept\n',
    },
  });
  const out = verify(port, 'into', 'sum');
  assert.equal(out.code, 0);
  assert.ok(out.stdout.includes('- Targets: sum (green)\n- Counts: Move 1, Keep 0, Drop 1\n'));
  assert.ok(out.stdout.includes('- Untested after fold: R1\n'));
});

test('a requirement that an added test under the Oracle covers is not listed', () => {
  const port = fakePort({
    refs: {
      [`HEAD:${plan('sum')}`]: '- Oracle: `tests/sum/`\n',
      'HEAD:.workflow/specs/sum-spec.md': '### R1 - a\n',
      'HEAD:tests/sum/a.test.mjs': 'R1-01',
    },
    addedPaths: () => ['tests/sum/a.test.mjs'],
  });
  assert.ok(verify(port, 'into', 'sum').stdout.includes('- Untested after fold: none\n'));
});

test('a moved main pauses the landing, and stops it after --resynced', () => {
  const port = fakePort({ mainMoved: () => true });
  const paused = retireLand(['land', 'calc'], port);
  assert.equal(paused.code, 4);
  assert.ok(paused.stdout.startsWith(`Landing paused (main-moved): main moved ahead of ${BRANCH}.\n`));
  const stopped = retireLand(['land', 'calc', '--resynced'], port);
  assert.equal(stopped.code, 3);
  assert.ok(stopped.stdout.startsWith('Landing stopped (main-moved-during-landing)'));
  assert.deepEqual(port.calls, []);
});

test('the default subject is the first commit subject, or names the retirement', () => {
  const subjectOf = (words, subjects = []) => {
    const port = fakePort({ subjects: () => subjects });
    retireLand(['land', 'calc', ...words], port);
    return port.calls[0];
  };
  assert.equal(subjectOf([], ['feat: one', 'feat: two']), 'squash feat: one');
  assert.equal(subjectOf([]), 'squash refactor: retire calc');
  assert.equal(subjectOf(['into', 'sum,', 'tax,', 'sum']), 'squash refactor: fold calc into sum, tax');
});

const usage = { code: 2, stdout: '', stderr: `${USAGE}\n` };
const spec = (slug) => `.workflow/specs/${slug}-spec.md`;
const at = (location, title = 'adds') => notOk(title, `location: '${location}'`);
// The failures that verify names for the target `sum`, whose harness start printed `output`.
const named = (output, parts = {}) => {
  const port = withTarget(harness('sum'), { runs: { 'run sum': failed(output) }, ...parts });
  return verify(port, 'into', 'sum')
    .stdout.split('\n')
    .filter((line) => line.startsWith('- '));
};
const commandOf = (planText) => {
  const port = withTarget(planText);
  verify(port, 'into', 'sum');
  return port.calls;
};

test('more wrong command lines give the usage', () => {
  for (const args of [
    undefined,
    ['land', '--resynced'],
    ['verify', 'calc_x'],
    ['verify', 'calc', '--subject', 'x'],
    ['verify', 'calc', '--subject=x'],
    ['verify', 'calc', 'into', 'sum', 'tax'],
    ['verify', 'calc', 'into', 'sum,Tax'],
  ]) {
    assert.deepEqual(retireLand(args, {}), usage, String(args));
  }
});

test('a slug with several hyphen parts is accepted', () => {
  const port = fakePort({ head: () => 'workflow/retire-a-bc-de' });
  assert.equal(retireLand(['verify', 'a-bc-de'], port).code, 0);
});

test('the dirty tree stop says how to go on', () => {
  const { stdout } = verify(fakePort({ changed: () => ['a/b'] }));
  assert.match(stdout, /Uncommitted changes stop \/retire-product on workflow\/retire-calc:/);
  assert.match(
    stdout,
    /Commit finished work with \/conventional-commit, or set experiments aside with git stash, then rerun \/retire-product calc\./,
  );
});

test('a moved main is synced before verify, and only then', () => {
  const moved = fakePort({ mainMoved: () => true });
  assert.equal(verify(moved).code, 0);
  assert.deepEqual(moved.calls, ['sync']);
  const still = fakePort();
  verify(still);
  assert.deepEqual(still.calls, []);
});

test('a Plan without a harness or an Oracle test file starts nothing', () => {
  for (const text of ['# Plan\n', '- Oracle: `tests/sum`\n']) {
    let starts = 0;
    const port = withTarget(text, {
      runTests: () => {
        starts += 1;
        return [passed];
      },
    });
    assert.equal(verify(port, 'into', 'sum').code, 0);
    assert.equal(starts, 0, text);
  }
});

test('only a line that starts with harness or Oracle names the suite', () => {
  const seen = [];
  const port = withTarget('see - harness: `no`\nsee - Oracle: `not/this`\n- Oracle: `tests/sum`\n', {
    testFilesAt: (path) => {
      seen.push(path);
      return [];
    },
  });
  verify(port, 'into', 'sum');
  assert.deepEqual(seen, ['tests/sum']);
  assert.deepEqual(port.calls, []);
});

test('the harness command is read with any spacing, without its note', () => {
  const cases = [
    ['- harness:  `npm test`\n', 'npm test'],
    ['- harness:npm test\n', 'npm test'],
    ['- harness: npm test   \n', 'npm test'],
    ['- harness: npm test - \r\r\n', 'npm test'],
    ['- harness: npm test - harness: `old`\n', 'npm test'],
  ];
  for (const [text, command] of cases) {
    assert.deepEqual(commandOf(text), [`${BRANCH}: ${command}`], JSON.stringify(text));
  }
});

test('a location loses its quotes, doubled backslashes, line and column', () => {
  const repoPath = (location) => location.replaceAll('\\', '/');
  const cases = [
    ['a.mjs:12:34', 'a.mjs'],
    ['b.mjs:12', 'b.mjs'],
    ['dir:1:2/c.mjs:3:4', 'dir:1:2/c.mjs'],
    ['dir:5/d.mjs:7', 'dir:5/d.mjs'],
    ["o'brien.mjs:1:2", "o'brien.mjs"],
    ['tests\\\\e.mjs:1:2', 'tests/e.mjs'],
  ];
  for (const [location, path] of cases) {
    assert.deepEqual(named(at(location), { repoPath }), [`- ${path} > adds`], location);
  }
  assert.deepEqual(named(notOk('adds', 'location:f.mjs'), { repoPath }), ['- f.mjs > adds']);
  assert.deepEqual(named(notOk('adds', 'location:   '), { repoPath }), ['- sum > adds']);
  assert.deepEqual(named(notOk('adds', "error: 'bad location: nowhere'")), ['- sum > adds']);
});

test('only the failureType line of a result marks it as a parent', () => {
  for (const line of ['failureType: subtestsFailed', "failureType:  'subtestsFailed'  "]) {
    assert.deepEqual(named(notOk('group', line) + notOk('inner')), ['- sum > inner'], line);
  }
  for (const line of ["error: 'x failureType: subtestsFailed'", "failureType: 'subtestsFailed' or not"]) {
    assert.deepEqual(named(notOk('group', line)), ['- sum > group'], line);
  }
});

test('details are read only inside the YAML block of a not ok line', () => {
  const parent = "  failureType: 'subtestsFailed'";
  const outputs = [
    ['not ok 1 - one', parent, 'not ok 2 - two'],
    ['not ok 1 - one', '  ---', '  ...', 'not ok 2 - two', parent],
    ['not ok 1 - one', '# section ---', parent, 'not ok 2 - two'],
    ['not ok 1 - one', '--- a/file', parent, 'not ok 2 - two'],
  ];
  for (const lines of outputs) {
    assert.deepEqual(named(lines.join('\n')), ['- sum > one', '- sum > two'], lines.join('|'));
  }
});

test('a YAML block opens and closes on its marker lines only', () => {
  const output = [
    'ok 1 - fine',
    '  ---',
    "  location: '/repo/passing.mjs:1:1'",
    '  ...',
    'not ok 12 - twelve',
    '  ---  ',
    "  error: 'loading...'",
    '  ...and more',
    "  location: '/repo/right.mjs:1:1'",
    '  ...  ',
    "  location: '/repo/wrong.mjs:1:1'",
    '# not ok 3 - a comment',
  ].join('\n');
  assert.deepEqual(named(output), ['- right.mjs > twelve']);
});

test('two starts that name the same failure give both lines', () => {
  const port = withTarget('- Oracle: `tests`\n', {
    testFilesAt: () => ['tests/a.test.mjs'],
    runTests: () => [failed(notOk('adds')), failed(notOk('adds'))],
  });
  assert.deepEqual(verify(port, 'into', 'sum'), targetStop('- sum > adds', '- sum > adds'));
});

test('a target without a Plan needs no reconcile', () => {
  assert.equal(verify(fakePort({ reconciled: () => false }), 'into', 'sum').code, 0);
});

test('without a target no merge base is needed', () => {
  const port = fakePort({
    mergeBase: () => {
      throw new Error('no merge base');
    },
  });
  assert.equal(verify(port).code, 0);
});

test('the ready report lists every count, hold and Tracked Doc', () => {
  const asked = [];
  const port = fakePort({
    files: {
      [plan('tax')]: harness('tax'),
      [spec('sum')]: 'has R1',
      [spec('tip')]: 'notes R12',
    },
    planSlugs: () => ['tax'],
    runs: {
      'run tax': failed(notOk('old') + notOk('older')),
      'main run tax': failed(notOk('old') + notOk('older')),
    },
    refs: {
      [`main:${spec('calc')}`]: '### R1 - a\n### R12 - b\n### R3 - c\nsee ### R9\n',
      [`HEAD:${plan('sum')}`]: 'see - Oracle: `not/this`\n- Oracle: `tests/sum//`, `tests/one.test.mjs`\n',
      [`base:${spec('sum')}`]: '### R1 - kept\n',
      [`HEAD:${spec('sum')}`]: '### R1 - kept\n### R2 - new\n### R4 - new\n### R5 - new\n### R6 - new\n',
      'HEAD:tests/sum/a.test.mjs': 'R2-01',
      'HEAD:tests/one.test.mjs': 'R4-01',
      'HEAD:tests/other/b.test.mjs': 'R5-01',
    },
    addedPaths: () => ['tests/sum/a.test.mjs', 'tests/one.test.mjs', 'tests/other/b.test.mjs', 'tests/sum/gone.mjs'],
    tagged: (slugs) => {
      asked.push(slugs);
      return ['docs/a.md', 'docs/b.md'];
    },
    branchPaths: () => ['docs/a.md'],
  });
  assert.deepEqual(verify(port, 'into', 'sum,', 'tip'), {
    code: 0,
    stdout: [
      `Branch Landing ready on ${BRANCH}:`,
      '- Outgoing: calc',
      '- Targets: sum (green), tip (green)',
      '- Counts: Move 2, Keep 0, Drop 1',
      '- Untested after fold: R5, R6',
      '- workflow-check: passed',
      '- Pre-existing holds: tax > old, tax > older',
      '- Tracked Docs: refreshed docs/a.md; unchanged docs/b.md',
      'Actions: approve (land on main) | hold (keep branch open)',
      '',
    ].join('\n'),
    stderr: '',
  });
  assert.deepEqual(asked, [['calc', 'sum', 'tip']]);
});

test('the ready report of a plain retirement says none', () => {
  assert.equal(
    verify(fakePort()).stdout,
    [
      `Branch Landing ready on ${BRANCH}:`,
      '- Outgoing: calc',
      '- Targets: none',
      '- Counts: Move 0, Keep 0, Drop 0',
      '- Untested after fold: none',
      '- workflow-check: passed',
      '- Pre-existing holds: none',
      '- Tracked Docs: none tagged for calc',
      'Actions: approve (land on main) | hold (keep branch open)',
      '',
    ].join('\n'),
  );
});

test('an outgoing spec without a requirement counts nothing', () => {
  const port = fakePort({ refs: { [`main:${spec('calc')}`]: '# calc\n' } });
  assert.ok(verify(port).stdout.includes('- Counts: Move 0, Keep 0, Drop 0\n'));
});

test('a moved main says what to do next', () => {
  const port = fakePort({ mainMoved: () => true });
  assert.match(retireLand(['land', 'calc'], port).stdout, /\nRe-sync main and re-verify before landing\.\n$/);
  assert.match(
    retireLand(['land', 'calc', '--resynced'], port).stdout,
    /\nRerun \/retire-product calc to re-sync main and re-verify\.\n$/,
  );
});
