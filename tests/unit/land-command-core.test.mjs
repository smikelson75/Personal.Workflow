import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changedProducts,
  isLandingReady,
  landCommand,
  productFacts,
} from '../../core/skills/pull-work/scripts/land-command-core.mjs';

const USAGE = 'usage: node land.mjs <status|sync <slug>|land <slug> [--subject <text>]>\n';
const planPath = (slug) => `.workflow/plans/${slug}/plan.md`;

const planText = ({ next = 'done', rows = [['P01', 'completed']] } = {}) =>
  [
    '# plan',
    '',
    ...(next === null ? [] : [`- Next: ${next}`]),
    '',
    '## Phases',
    '',
    ...rows.map(([id, status]) => `| ${id} | work | ${status} |`),
    '',
  ].join('\n');

// A port over plain objects for a branch `workflow/calc` with one green Product.
function fakePort(overrides = {}) {
  const files = overrides.files ?? { [planPath('calc')]: planText() };
  return {
    head: () => 'workflow/calc',
    branchName: () => 'workflow/calc',
    ahead: () => 1,
    changed: () => [],
    mainMoved: () => false,
    syncMain: () => 'abcdef0123456789',
    branchPaths: () => Object.keys(files),
    read: (path) => files[path] ?? null,
    write: () => {},
    textAt: () => null,
    reconciled: () => true,
    isAncestor: () => true,
    shaOf: (ref) => (ref === 'main' ? '1111111aaaa' : '2222222bbbb'),
    shortOf: (ref) => ref.slice(0, 7),
    squash: () => ({ status: 0, stdout: '', stderr: '' }),
    commitPlans: () => ({ status: 0, stdout: '', stderr: '' }),
    undoSquash: () => {},
    deleteBranch: () => {},
    pathsBetween: () => [],
    ...overrides,
  };
}

const printed = (code, ...lines) => ({ code, stdout: `${lines.join('\n')}\n`, stderr: '' });
const readyLines = (product, subject, moved = 'no') => [
  'Branch Landing ready on workflow/calc:',
  product,
  `main moved ahead: ${moved}`,
  `On approve: squash-merge onto main as "${subject}", delete workflow/calc, then commit plan ref updates when a Plan needs them.`,
];
const DIRTY = (slug) => [
  'Uncommitted changes stop Branch Landing on workflow/calc:',
  '- ./: a.txt',
  `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /pull-work ${slug}.`,
];

test('a wrong argument list gives the usage', () => {
  for (const args of [
    [],
    ['other'],
    ['status', 'calc'],
    ['sync'],
    ['sync', 'Calc'],
    ['sync', 'calc', 'x'],
    ['land'],
    ['land', 'Calc'],
    ['land', 'calc', '--subject'],
    ['land', 'calc', '--subject', ''],
    ['land', 'calc', '--other', 'text'],
    ['land', 'calc', '--subject', 'text', 'x'],
  ]) {
    assert.deepEqual(landCommand(args, {}), { code: 2, stdout: '', stderr: USAGE }, args.join(' '));
  }
});

test('each verb reports main and a branch with no commit ahead', () => {
  for (const args of [['status'], ['sync', 'calc'], ['land', 'calc']]) {
    assert.deepEqual(
      landCommand(args, fakePort({ head: () => 'main' })),
      printed(4, 'Nothing to land: HEAD is on main.'),
    );
    assert.deepEqual(
      landCommand(args, fakePort({ ahead: () => 0 })),
      printed(4, 'Nothing to land: workflow/calc has no commits ahead of main.'),
    );
  }
});

test('status reports a ready Product', () => {
  assert.deepEqual(
    landCommand(['status'], fakePort({ mainMoved: () => true })),
    printed(0, ...readyLines('- calc: completed P01; green; Next: done', 'feat(calc): land P01', 'yes')),
  );
});

test('status reports a held sibling and no Product', () => {
  const files = { [planPath('calc')]: planText({ next: 'P02 S01' }) };
  assert.deepEqual(
    landCommand(['status'], fakePort({ files })),
    printed(3, 'Landing held (sibling-mid-phase): workflow/calc stays open.', '- calc: Next: P02 S01'),
  );
  assert.deepEqual(
    landCommand(['status'], fakePort({ branchPaths: () => ['src/a.mjs'] })),
    printed(3, 'Landing held (no-product): workflow/calc stays open.'),
  );
});

test('status reports a spec only Product', () => {
  const port = fakePort({ files: {}, branchPaths: () => ['.workflow/specs/calc-spec.md'] });
  assert.deepEqual(
    landCommand(['status'], port),
    printed(0, ...readyLines('- calc: spec only; no Plan', 'feat: land workflow/calc')),
  );
});

test('the subject names a Phase range, several Products, or only the branch when too long', () => {
  const rows = [
    ['P10', 'completed'],
    ['P02', 'completed'],
  ];
  const subjectOf = (files) => /as "(.*)", delete/.exec(landCommand(['status'], fakePort({ files })).stdout)[1];
  assert.equal(subjectOf({ [planPath('calc')]: planText({ rows }) }), 'feat(calc): land P02-P10');
  assert.equal(
    subjectOf({ [planPath('calc')]: planText({ rows }), [planPath('add')]: planText() }),
    'feat: land add P01, calc P02-P10',
  );
  assert.equal(subjectOf({ [planPath('a'.repeat(90))]: planText() }), 'feat: land workflow/calc');
});

test('productFacts leaves out Phases completed on main and needs every green fact', () => {
  const onMain = planText();
  assert.deepEqual(productFacts('calc', fakePort({ textAt: () => onMain })).completed, []);
  assert.equal(productFacts('calc', fakePort({ reconciled: () => false })).green, false);
  for (const options of [{ next: null }, { rows: [['P01', 'gating']] }, { rows: [['P01', 'in progress']] }]) {
    const port = fakePort({ files: { [planPath('calc')]: planText(options) } });
    assert.equal(productFacts('calc', port).green, false);
  }
});

test('changedProducts sorts the Products of Plan and spec paths once each', () => {
  const branchPaths = () => ['.workflow/specs/b-spec.md', planPath('a'), '.workflow/plans/b/plan.md', 'README.md'];
  assert.deepEqual(changedProducts(fakePort({ branchPaths })), ['a', 'b']);
});

test('isLandingReady needs a branch off main, a commit ahead, and green Products', () => {
  assert.equal(isLandingReady(fakePort()), true);
  assert.equal(isLandingReady(fakePort({ branchName: () => null })), false);
  assert.equal(isLandingReady(fakePort({ branchName: () => 'main' })), false);
  assert.equal(isLandingReady(fakePort({ ahead: () => 0 })), false);
  assert.equal(isLandingReady(fakePort({ branchPaths: () => [] })), false);
  assert.equal(isLandingReady(fakePort({ reconciled: () => false })), false);
});

test('sync stops when dirty, skips an unmoved main, and merges a moved one', () => {
  const dirty = fakePort({ changed: () => ['a.txt'] });
  assert.deepEqual(landCommand(['sync', 'calc'], dirty), printed(3, ...DIRTY('calc')));
  assert.deepEqual(landCommand(['sync', 'calc'], fakePort()), printed(0, 'main not moved: no merge needed.'));
  const moved = fakePort({ mainMoved: () => true });
  assert.deepEqual(landCommand(['sync', 'calc'], moved), printed(0, 'Merged main into workflow/calc (abcdef0).'));
  const skipped = fakePort({ mainMoved: () => true, syncMain: () => null });
  assert.deepEqual(landCommand(['sync', 'calc'], skipped), printed(0, 'Merged main into workflow/calc (no commit).'));
});

test('land stops when dirty, when main moved, and when held', () => {
  const dirty = fakePort({ changed: () => ['a.txt'] });
  assert.deepEqual(landCommand(['land', 'calc'], dirty), printed(3, ...DIRTY('calc')));
  assert.deepEqual(
    landCommand(['land', 'calc'], fakePort({ mainMoved: () => true })),
    printed(
      3,
      'Landing stopped (main-moved-during-landing): main moved ahead of workflow/calc.',
      'Rerun /pull-work calc to re-sync main and re-offer Branch Landing.',
    ),
  );
  assert.deepEqual(
    landCommand(['land', 'calc'], fakePort({ branchPaths: () => [] })),
    printed(3, 'Landing held (no-product): workflow/calc stays open.'),
  );
});

test('land squashes with the default or the given subject', () => {
  const landed = (subject) =>
    printed(0, `Landed: 2222222 ${subject}`, 'Ref sync: none', 'Deleted branch: workflow/calc');
  assert.deepEqual(landCommand(['land', 'calc'], fakePort()), landed('feat(calc): land P01'));
  assert.deepEqual(landCommand(['land', 'calc', '--subject', 'feat: x'], fakePort()), landed('feat: x'));
});

test('any other error passes through', () => {
  const port = fakePort({
    ahead: () => {
      throw new Error('git rev-list failed: x');
    },
  });
  assert.throws(() => landCommand(['status'], port), /git rev-list failed: x/);
});

const factsOf = (text) => productFacts('calc', fakePort({ files: { [planPath('calc')]: text } }));

test('only a whole done, plan P<n> or carry-forward Next is green', () => {
  for (const next of ['done', 'plan P12', 'carry-forward']) assert.equal(factsOf(planText({ next })).green, true, next);
  for (const next of ['all done', 'done later', 'P02 S01'])
    assert.equal(factsOf(planText({ next })).green, false, next);
});

test('the Next line is the one that starts with it, and one open Phase among others is not green', () => {
  assert.equal(factsOf(`see - Next: P09\n${planText()}`).next, 'done');
  const mixed = planText({
    rows: [
      ['P01', 'completed'],
      ['P02', 'gating'],
    ],
  });
  assert.equal(factsOf(mixed).green, false);
});

test('only completed Phases are landed, and a Product without one reads none', () => {
  const text = planText({ rows: [['P01', 'pending']] });
  assert.deepEqual(factsOf(text).completed, []);
  const out = landCommand(['status'], fakePort({ files: { [planPath('calc')]: text } }));
  assert.ok(out.stdout.includes('- calc: completed none; green; Next: done\n'), out.stdout);
});

test('a Product is named only by a path from the root, with the whole spec file name', () => {
  const branchPaths = () => [
    'x/.workflow/plans/a/plan.md',
    'x/.workflow/specs/b-spec.md',
    '.workflow/specs/c-spec.md.bak',
  ];
  assert.deepEqual(changedProducts(fakePort({ branchPaths })), []);
});

test('a branch is not ready to land while one of its Products is not green', () => {
  const files = { [planPath('add')]: planText(), [planPath('calc')]: planText({ next: 'P02 S01' }) };
  assert.equal(isLandingReady(fakePort({ files })), false);
});

test('a slug with another character gives the usage', () => {
  assert.equal(landCommand(['land', 'calc_x'], {}).code, 2);
});
