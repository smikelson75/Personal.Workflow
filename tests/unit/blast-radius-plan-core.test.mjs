import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOverrides,
  buildPlan,
  checkPreconditions,
  planRetirement,
} from '../../core/skills/retire-product/scripts/blast-radius-plan-core.mjs';
import { USAGE } from '../../core/skills/retire-product/scripts/blast-radius-core.mjs';
import { BranchStop } from '../../core/skills/pull-work/scripts/branch-core.mjs';

const plan = (slug) => `.workflow/plans/${slug}/plan.md`;
const spec = (slug) => `.workflow/specs/${slug}-spec.md`;
const oracle = (...paths) => `# Plan\n\n- Oracle: ${paths.map((p) => `\`${p}\``).join(', ')}\n`;

// A port of a clean `main` with the Products `old` and `new`; `files` is the tree, `rows` what grep finds.
function fakePort({ files = {}, rows = [], ...members } = {}) {
  return {
    head: () => 'main',
    changed: () => [],
    specSlugs: () => ['new', 'old', 'other'],
    planSlugs: () =>
      Object.keys(files)
        .map((path) => /^\.workflow\/plans\/([^/]+)\/plan\.md$/.exec(path)?.[1])
        .filter(Boolean),
    read: (path) => files[path] ?? null,
    reconciled: () => true,
    trackedFiles: () => Object.keys(files),
    branches: () => [],
    grep: () => rows,
    tagged: () => [],
    productMap: () => ({ missing: true }),
    slowTests: () => ({ missing: true }),
    workflowSource: () => false,
    ignoresCase: () => false,
    ...members,
  };
}

const run = (port, ...words) => planRetirement(['plan', 'old', ...words], port);
const into = (port, targets = ['new']) => buildPlan({ slug: 'old', targets }, port);

const stopped = (port, start, ...words) => {
  const out = run(port, ...words);
  assert.equal(out.code, 3);
  assert.equal(out.stderr, '');
  assert.ok(out.stdout.startsWith(start), out.stdout);
};

const headStop = (line) => () => {
  throw new BranchStop([line, 'next']);
};

test('a HEAD that cannot be used stops with its code name', () => {
  const cases = [
    ['Detached HEAD stops it', 'detached-head'],
    ["Branch 'main' not found: x", 'missing-main'],
    ['Merge in progress stops it', 'merge-in-progress'],
    ['Something else', 'branch-stop'],
  ];
  for (const [line, code] of cases) {
    stopped(fakePort({ head: headStop(line) }), `${code}: ${line}\nnext\n`);
  }
});

test('each precondition stops with its code name', () => {
  stopped(fakePort({ head: () => 'feature' }), "not-on-main: On branch 'feature'");
  stopped(fakePort({ changed: () => ['a/b'] }), 'dirty-tree: ');
  stopped(fakePort(), 'self-target: ', 'into', 'old');
  stopped(fakePort(), "unknown-product: Unknown Product 'nope'. Existing Products: new, old, other.", 'into', 'nope');
  stopped(fakePort({ specSlugs: () => [] }), "unknown-product: Unknown Product 'old'. Existing Products: (none).");
  const active = `## Phases\n\n| # | Phase | Status |\n| --- | --- | --- |\n| P01 | a | gating |\n`;
  stopped(
    fakePort({ files: { [plan('new')]: active } }),
    "target-mid-phase: Target 'new' has Phase P01 (gating) \u2014 Next: (none).",
    'into',
    'new',
  );
  stopped(fakePort({ reconciled: () => false }), "target-unreconciled: Target 'new'", 'into', 'new');
});

test('checkPreconditions returns the branch and the Products, also on the retire branch', () => {
  const port = fakePort({ head: () => 'workflow/retire-old' });
  assert.deepEqual(checkPreconditions({ slug: 'old', targets: [] }, port), {
    branch: 'workflow/retire-old',
    existing: ['new', 'old', 'other'],
  });
});

test('a Product Map or a Slow Test List that is not valid stops the plan', () => {
  stopped(fakePort({ productMap: () => ({ detail: 'bad' }) }), 'Product Map not valid - bad\n');
  stopped(fakePort({ slowTests: () => ({ detail: 'worse' }) }), 'Slow Test List not valid - worse\n');
});

test('a wrong command line is a usage error, and another error passes through', () => {
  const usage = { code: 2, stdout: '', stderr: `${USAGE}\n` };
  assert.deepEqual(planRetirement([], fakePort()), usage);
  assert.deepEqual(run(fakePort(), '--override', 'R9 -> drop'), usage);
  assert.deepEqual(run(fakePort(), '--override', 'no/such -> drop'), usage);
  const broken = fakePort({
    trackedFiles: () => {
      throw new Error('git ls-files failed: x');
    },
  });
  assert.throws(() => run(broken), /git ls-files failed: x/);
});

test('a keep override on one support file is a usage error', () => {
  const files = { ...suiteFiles, 'tests/old/helper.mjs': 'export const x = 1;\n' };
  const out = run(fakePort({ files }), 'into', 'new', '--override', 'tests/old/helper.mjs -> keep');
  assert.deepEqual(out, { code: 2, stdout: '', stderr: `${USAGE}\n` });
});

test('requirements move by shared tokens, drop as human prose, and a tie goes to the first target', () => {
  const files = {
    [spec('old')]: '### R1 - Code\nUses `a.mjs`.\n### R2 - Doc\nSee `docs/x.md`.\n### R3 - Tie\nUses `z`.\n',
    [spec('other')]: 'has `a.mjs`',
  };
  const actions = (targets) =>
    into(fakePort({ files }), targets).requirements.map(({ id, action, target }) => [id, action, target]);
  assert.deepEqual(actions(['new', 'other']), [
    ['R1', 'move', 'other'],
    ['R2', 'drop', null],
    ['R3', 'move', 'new'],
  ]);
  assert.deepEqual(actions([]), [
    ['R1', 'drop', null],
    ['R2', 'drop', null],
    ['R3', 'drop', null],
  ]);
});

const suiteFiles = {
  [spec('old')]: '### R1 - Code\nUses `a.mjs`.\n',
  [spec('new')]: '### R2 - Other\nx\n',
  [plan('old')]: oracle('tests/old/'),
  [plan('new')]: oracle('tests/new'),
  'tests/old/a.test.mjs': '// R1-1\n',
  'tests/old/unit/b.test.mjs': '// R1-2\n',
};
const dests = (port) => into(port).suites.map((s) => s.destPath);

test('a suite goes to the target folder, to its acceptance folder when there is one, or to its unit folder', () => {
  assert.deepEqual(dests(fakePort({ files: suiteFiles })), [
    'tests/new/old-a.test.mjs',
    'tests/new/unit/old-b.test.mjs',
  ]);
  const withAcceptance = { ...suiteFiles, 'tests/new/acceptance/c.test.mjs': '' };
  assert.deepEqual(dests(fakePort({ files: withAcceptance })), [
    'tests/new/acceptance/old-a.test.mjs',
    'tests/new/unit/old-b.test.mjs',
  ]);
});

test('an Oracle that another Plan shares is locked and kept', () => {
  const files = { ...suiteFiles, [plan('other')]: oracle('tests/old') };
  const built = into(fakePort({ files }));
  assert.deepEqual(built.lockedOracles, [{ path: 'tests/old', lockedBy: 'other' }]);
  assert.deepEqual(built.suites, []);
  assert.match(run(fakePort({ files })).stdout, /^- tests\/old: locked by other$/m);
});

test('a kept doc gets its new tag, or loses the tag without a target', () => {
  const port = fakePort({ tagged: () => [{ path: 'docs/a.md', slugs: 'old' }] });
  assert.match(run(port, 'into', 'new').stdout, /^- docs\/a\.md: tag old -> new$/m);
  assert.match(run(port).stdout, /^- docs\/a\.md: tag removed$/m);
});

test('unfinished work lists the next step, active phases, carry-forwards, and unlanded branches', () => {
  const text = [
    '- Next: build P01',
    '## Phases',
    '| # | Phase | Status |',
    '| P01 | a | in progress |',
    '## Carry-forward',
    '- one',
    '',
  ].join('\n');
  const port = fakePort({
    files: { [plan('old')]: text },
    branches: () => ['workflow/old-p01', 'workflow/retire-old'],
  });
  assert.deepEqual(into(port, []).unfinishedWork, [
    'Next: build P01',
    'Active phase: P01 (in progress)',
    'Carry-forward: 1 hold',
    'Unlanded branches: workflow/old-p01',
  ]);
});

test('leftover rows are sweep or report, and the paths that the retirement handles are left out', () => {
  const row = (path, text, line = 1) => ({ path, line, text });
  const port = fakePort({
    files: { [plan('old')]: oracle('tests/legacy'), [plan('new')]: oracle('tests/new') },
    tagged: () => [{ path: 'docs/a.md', slugs: 'old' }],
    rows: [
      row('src/a.js', 'old here', 2),
      row('src/a.js', 'run tests/legacy', 5),
      row('.workflow/adr/1.md', 'old', 3),
      row('tests/new/x.mjs', 'old', 4),
      row('.workflow/sessions/s.md', 'old'),
      row(plan('old'), 'old'),
      row(spec('old'), 'old'),
      row('.workflow/product-map.json', 'old'),
      row('.workflow/slow-tests.json', 'old'),
      row('docs/a.md', '<!-- tracked-doc: old -->'),
    ],
  });
  assert.deepEqual(into(port, []).leftoverReferences, [
    { path: '.workflow/adr/1.md', lines: [3], kind: 'report' },
    { path: 'src/a.js', lines: [2], kind: 'sweep' },
    { path: 'src/a.js', lines: [5], kind: 'report' },
    { path: 'tests/new/x.mjs', lines: [4], kind: 'report' },
  ]);
});

test('a file move that breaks the target rules is refused and left out', () => {
  const files = { ...suiteFiles, 'tests/old/c.test.mjs': "// R1-3\nread('docs/x.md');\n" };
  const out = run(fakePort({ files }), 'into', 'new', '--override', 'tests/old/c.test.mjs -> move new');
  assert.equal(out.code, 3);
  assert.ok(
    out.stdout.startsWith('tests/old/c.test.mjs breaks new rules: R139 docs/x.md line 2\nRetire old into new\n'),
  );
});

test('--approve refuses a plan whose Move rows break the rules, and accepts a clean one', () => {
  const files = { ...suiteFiles, 'tests/old/a.test.mjs': "// R1-1\nread('docs/x.md');\n" };
  const refused = run(fakePort({ files }), 'into', 'new', '--approve');
  assert.equal(refused.code, 3);
  assert.ok(refused.stdout.startsWith('Approval refused: 1 Move rows'));
  assert.equal(run(fakePort({ files: suiteFiles }), 'into', 'new', '--approve').code, 0);
});

test('--json prints the plan without the private state', () => {
  const out = run(fakePort({ files: suiteFiles }), 'into', 'new', '--json');
  assert.equal(out.code, 0);
  const printed = JSON.parse(out.stdout);
  assert.equal(printed.branch, 'workflow/retire-old');
  assert.deepEqual(printed._targetTestDirs, { new: 'tests/new' });
});

test('applyOverrides sets a requirement and re-sorts the suites', () => {
  const port = fakePort({ files: suiteFiles });
  const changed = applyOverrides(into(port), [{ item: 'R1', action: 'drop', target: null }], port);
  assert.deepEqual(
    changed.suites.map((s) => s.action),
    ['drop', 'drop'],
  );
});

const json = (port, ...words) => JSON.parse(run(port, ...words, '--json').stdout);
const entriesOf = (built) => built.suites.map((s) => [s.path, s.action, s.target, s.destPath]);
// The rows of one section of the printed plan.
const section = (stdout, name) => {
  const lines = stdout.split('\n');
  const start = lines.indexOf(`${name}:`) + 1;
  return lines.slice(start, lines.indexOf('', start));
};
// The plan of `old` whose suites and support files are the given files.
const oldTree = (tree, more = {}) => ({
  [spec('old')]: '### R1 - Code\nUses `a.mjs`.\n',
  [spec('new')]: '',
  [plan('old')]: oracle('tests/old'),
  ...tree,
  ...more,
});

test('a dirty tree stop lists the files and says how to go on', () => {
  const out = run(fakePort({ changed: () => ['a/b'] }));
  assert.ok(out.stdout.includes('- a/: b\n'), out.stdout);
  assert.match(out.stdout, /Commit or stash changes, then rerun \/retire-product\./);
});

test('an error of the head read that is no stop passes through unchanged', () => {
  const port = fakePort({
    head: () => {
      throw new Error('git failed: y');
    },
  });
  assert.throws(() => run(port), /git failed: y/);
});

test('only an in progress or gating row of the Phases table makes a target or a Product active', () => {
  const text = [
    '- see - Next: not this line',
    '- Next: done',
    '| P90 | before the section | gating |',
    '### Phases',
    '| P91 | deeper heading | gating |',
    '## Phases history',
    '| P92 | other section | gating |',
    '## Phases  ',
    '| # | Phase | Status |',
    '| --- | --- | --- |',
    'x | P93 | no leading bar | gating |',
    '| P94 | too few cells | gating',
    '|  | empty id | gating |',
    '| # | header id | gating |',
    '| --- | separator id | gating |',
    '| P95 | not at the start | not gating |',
    '| P96 | not at the end | gating done |',
    '### Notes',
    '  | P01 | indented | gating |',
    '| P02 | no closing bar | in progress',
    ' | x',
    '| -P3- | dashes around | Gating |',
    '## Later',
    '| P97 | after the section | gating |',
    '',
  ].join('\n');
  const rows = text.replace('| P02 | no closing bar | in progress', '| P02 | no closing bar | in progress | c');
  const built = into(fakePort({ files: { [plan('old')]: rows } }), []);
  assert.deepEqual(built.unfinishedWork, [
    'Active phase: P01 (gating)',
    'Active phase: P02 (in progress)',
    'Active phase: -P3- (Gating)',
  ]);

  const resting = '## Phases\n| P95 | a | not gating |\n| P96 | b | gating done |\n';
  assert.equal(run(fakePort({ files: { [plan('new')]: resting } }), 'into', 'new').code, 0);
});

test('a Plan with nothing open has no unfinished work', () => {
  const port = fakePort({ files: { [plan('old')]: '# Plan\n' }, branches: () => ['workflow/retire-old'] });
  assert.deepEqual(into(port, []).unfinishedWork, []);
});

test('the next step, the carry-forward holds and every unlanded branch are read from their own places', () => {
  const text = [
    'see - Next: wrong',
    '- Next: build P02  ',
    '- before the section',
    '### Carry-forward',
    '- deeper heading',
    '## Carry-forward notes',
    '- other section',
    '## Carry-forward  ',
    '- one',
    '  - nested',
    'text - not a hold',
    '### Detail',
    '- two',
    '## After',
    '- not a hold',
    '',
  ].join('\n');
  const port = fakePort({ files: { [plan('old')]: text }, branches: () => ['workflow/old-p01', 'workflow/old-p02'] });
  assert.deepEqual(into(port, []).unfinishedWork, [
    'Next: build P02',
    'Carry-forward: 2 holds',
    'Unlanded branches: workflow/old-p01, workflow/old-p02',
  ]);
});

test('a requirement is dropped only when it governs human prose and nothing a machine reads', () => {
  const doc = '`docs/x.md`';
  const cases = [
    [`${doc} \`.github/x\``, 'move'],
    [`${doc} \`.workflow/x\``, 'move'],
    [`${doc} \`language-addons/x\``, 'move'],
    [`${doc} \`a/.github/\``, 'drop'],
    [`${doc} \`a/.workflow/\``, 'drop'],
    [`${doc} \`a/language-addons/\``, 'drop'],
    [`${doc} \`x.ps1\``, 'move'],
    [`${doc} \`x.json.bak\``, 'drop'],
    [`${doc} \`/run\``, 'move'],
    [`${doc} \`see/also\``, 'drop'],
    [`${doc} \`/usr/bin\``, 'drop'],
    [`${doc} \`plain\``, 'drop'],
    [`/go starts it. ${doc}`, 'move'],
    [`Run /build then. ${doc}`, 'move'],
    [`Type /x. ${doc}`, 'move'],
    ['Plain words only.', 'move'],
    ['`docs/x.png`', 'move'],
    ['`notes.md`', 'move'],
    ['`README.md`', 'drop'],
    ['`a/README.md`', 'drop'],
  ];
  const text = cases.map(([body], i) => `### R${i + 1} - T\n${body}\n`).join('');
  const built = into(fakePort({ files: { [spec('old')]: text } }));
  assert.deepEqual(
    built.requirements.map((r, i) => [cases[i][0], r.action]),
    cases,
  );
});

test('only Oracle lines name Oracles, and a folder without a Plan file has none', () => {
  const text = 'Uses `src/a`.\nsee - Oracle: `not/this`\n- Oracle: `/`, `tests/old/`\n';
  const port = fakePort({ files: { [plan('old')]: text }, planSlugs: () => ['ghost', 'old'] });
  assert.deepEqual(into(port, []).outgoingOracles, ['tests/old']);
  assert.deepEqual(into(fakePort(), []).outgoingOracles, []);
  assert.deepEqual(buildPlan({ slug: 'old' }, fakePort()).targets, []);
});

test('a unit suite stays a unit suite, and every other file goes to the acceptance folder of the target', () => {
  const files = oldTree({
    [plan('old')]: oracle('tests/old', 'tests/old2'),
    [plan('new')]: oracle('spec/n'),
    'spec/n/acceptance/z.test.mjs': '',
    'tests/old/unit/cases.mjs': "// R1-1\nimport './helper.mjs';\nimport './h.test.mjs';\n",
    'tests/old/unit/helper.mjs': '',
    'tests/old/unit/h.test.mjs': '',
    'tests/old2/a.test.mjs': '// R1-2\n',
  });
  assert.deepEqual(
    new Map(into(fakePort({ files })).suites.map((s) => [s.path, s.destPath])),
    new Map([
      ['tests/old/unit/cases.mjs', 'spec/n/unit/old-cases.mjs'],
      ['tests/old2/a.test.mjs', 'spec/n/acceptance/old-a.test.mjs'],
      ['tests/old/unit/h.test.mjs', 'spec/n/unit/old-h.test.mjs'],
      ['tests/old/unit/helper.mjs', 'spec/n/acceptance/old-helper.mjs'],
    ]),
  );
});

test('a target without a Plan gets the tests folder of its slug', () => {
  const files = oldTree({ 'tests/old/a.test.mjs': '// R1-1\n', 'tests/old/unit/b.test.mjs': '// R1-2\n' });
  const built = into(fakePort({ files }));
  assert.deepEqual(built._targetTestDirs, { new: 'tests/new' });
  assert.deepEqual(
    built.suites.map((s) => s.destPath),
    ['tests/new/old-a.test.mjs', 'tests/new/unit/old-b.test.mjs'],
  );
});

test('support files follow the imports of JavaScript files only', () => {
  const files = oldTree({
    'tests/old/a.test.js': "// R1-1\nimport './h.js';\n",
    'tests/old/h.js': "import './data.json';\n",
    'tests/old/data.json': "import './deep.mjs';\n",
    'tests/old/deep.mjs': '',
    'tests/old/b.test.mjs': "// R1-2\nimport './m.mjs';\n",
    'tests/old/m.mjs': '',
    'tests/old/drop.test.mjs': '// R9-1\n',
  });
  const built = into(fakePort({ files }));
  assert.deepEqual(
    new Map(built.suites.map((s) => [s.path, s.action])),
    new Map([
      ['tests/old/a.test.js', 'move'],
      ['tests/old/b.test.mjs', 'move'],
      ['tests/old/drop.test.mjs', 'drop'],
      ['tests/old/data.json', 'move'],
      ['tests/old/deep.mjs', 'drop'],
      ['tests/old/h.js', 'move'],
      ['tests/old/m.mjs', 'move'],
    ]),
  );
  assert.equal(built.suites.find((s) => s.path === 'tests/old/drop.test.mjs').destPath, null);
});

test('a Tracked Doc names each slug once after the outgoing one is replaced', () => {
  const tagged = () => [
    { path: 'docs/a.md', slugs: 'old, new' },
    { path: 'docs/b.md', slugs: 'new, old' },
    { path: 'docs/c.md', slugs: 'x, x, old' },
  ];
  const built = into(fakePort({ tagged }));
  assert.deepEqual(
    built.keepDocs.map((d) => d.newSlugs),
    [['new'], ['new'], ['x', 'new']],
  );
});

test('the search names the slug, the spec, the Plan folder and each outgoing Oracle', () => {
  let needles;
  const port = fakePort({
    files: { [plan('old')]: oracle('tests/legacy') },
    grep: (given) => {
      needles = given;
      return [];
    },
  });
  into(port, []);
  assert.deepEqual([...needles].sort(), ['.workflow/plans/old', 'old', 'old-spec.md', 'tests/legacy']);
});

test('a leftover row that names one of two outgoing Oracles is reported', () => {
  const port = fakePort({
    files: { [plan('old')]: oracle('tests/one', 'tests/two') },
    rows: [{ path: 'src/a.js', line: 1, text: 'run tests/two' }],
  });
  assert.deepEqual(into(port, []).leftoverReferences, [{ path: 'src/a.js', lines: [1], kind: 'report' }]);
});

test('the Product Map row counts the other Products with a spec', () => {
  const rowFor = (map, slugs) => into(fakePort({ productMap: () => ({ map, slugs }) })).productMap;
  const path = '.workflow/product-map.json';
  assert.deepEqual(rowFor({ old: ['src'] }, ['old', 'new', 'other']), {
    path,
    slug: 'old',
    targets: ['new'],
    deleted: false,
  });
  assert.equal(rowFor({}, ['old', 'new', 'other']), null);
  assert.deepEqual(rowFor({}, ['old', 'new']), { path, slug: 'old', targets: ['new'], deleted: true });
});

test('the Slow Test List row counts the entries that name only outgoing files', () => {
  const slow = (entries) =>
    into(
      fakePort({
        files: { [plan('old')]: oracle('tests/old') },
        slowTests: () => ({
          entries,
          ignoreCase: true,
          oracles: [
            { slug: 'old', paths: ['tests/old/'] },
            { slug: 'new', paths: ['tests/old/shared/'] },
          ],
        }),
      }),
    ).slowTests;
  const entries = [
    { path: 'tests/old/a' },
    { path: 'tests/old/shared/b' },
    { path: 'TESTS/OLD/c' },
    { path: 'src/z', to: ['tests/old/d'] },
  ];
  assert.deepEqual(slow(entries), { path: '.workflow/slow-tests.json', count: 3 });
  assert.equal(slow([{ path: 'src/z' }]), null);
});

test('a requirement override changes only the named requirement', () => {
  const files = { [spec('old')]: '### R1 - One\nUses `a.mjs`.\n### R2 - Two\nUses `b.mjs`.\n' };
  const actions = (...overrides) => {
    const port = fakePort({ files });
    return applyOverrides(into(port), overrides, port).requirements.map((r) => [r.action, r.target]);
  };
  assert.deepEqual(actions({ item: 'R2', action: 'drop', target: 'new' }), [
    ['move', 'new'],
    ['drop', null],
  ]);
  assert.deepEqual(
    actions({ item: 'R1', action: 'drop', target: null }, { item: 'R1', action: 'move', target: 'new' }),
    [
      ['move', 'new'],
      ['move', 'new'],
    ],
  );
});

const pairFiles = oldTree({
  [plan('old')]: oracle('tests/old', 'tests/two'),
  'tests/old/a.test.mjs': "// R1-1\nimport './helper.mjs';\n",
  'tests/old/helper.mjs': '',
  'tests/two/b.test.mjs': '// R1-2\n',
});
const actionsAfter = (files, override, more = {}) =>
  entriesOf(json(fakePort({ files, ...more }), 'into', 'new', '--override', override)).map(([p, a]) => `${p} ${a}`);
const pairRows = (a, helper, b) => [
  `tests/old/a.test.mjs ${a}`,
  `tests/two/b.test.mjs ${b}`,
  `tests/old/helper.mjs ${helper}`,
];
const sameRows = (actual, expected) => assert.deepEqual([...actual].sort(), [...expected].sort());

test('an override on an Oracle folder changes only the files under it', () => {
  sameRows(actionsAfter(pairFiles, 'tests/old/ -> drop'), pairRows('drop', 'drop', 'move'));
  sameRows(actionsAfter(pairFiles, 'tests/old -> keep'), pairRows('keep', 'drop', 'move'));
  const port = fakePort({ files: pairFiles });
  assert.equal(run(port, 'into', 'new', '--override', 'tests -> drop').code, 2);
  const nested = oldTree({ 'tests/old/sub/a.test.mjs': '// R1-1\n' });
  assert.equal(run(fakePort({ files: nested }), 'into', 'new', '--override', 'tests/old/sub -> drop').code, 2);
});

test('a folder that holds only a support file can be kept', () => {
  const files = oldTree({
    [plan('old')]: oracle('tests/old', 'tests/lib'),
    'tests/old/a.test.mjs': "// R1-1\nimport '../lib/helper.mjs';\n",
    'tests/lib/helper.mjs': '',
  });
  sameRows(actionsAfter(files, 'tests/lib -> keep'), ['tests/old/a.test.mjs move', 'tests/lib/helper.mjs move']);
});

test('a drop override on a suite or a support file leaves it without a destination', () => {
  const dropped = (item) =>
    entriesOf(json(fakePort({ files: pairFiles }), 'into', 'new', '--override', `${item} -> drop`)).find(
      ([p]) => p === item,
    );
  assert.deepEqual(dropped('tests/two/b.test.mjs'), ['tests/two/b.test.mjs', 'drop', null, null]);
  assert.deepEqual(dropped('tests/old/helper.mjs'), ['tests/old/helper.mjs', 'drop', null, null]);
});

test('move overrides on a support file add one copy per target', () => {
  const files = oldTree({ 'tests/old/a.test.mjs': '// R1-1\n', 'tests/old/helper.mjs': '' }, { [spec('other')]: '' });
  const words = ['new', 'other'].flatMap((t) => ['--override', `tests/old/helper.mjs -> move ${t}`]);
  const copies = entriesOf(json(fakePort({ files }), 'into', 'new,', 'other', ...words))
    .filter(([p]) => p === 'tests/old/helper.mjs')
    .map(([, action, target]) => `${action} ${target}`);
  assert.deepEqual(copies, ['move new', 'move other']);
});

test('keep is accepted for the Product Map, the Slow Test List and a Tracked Doc, drop is not', () => {
  const port = fakePort({ files: suiteFiles, tagged: () => [{ path: 'docs/a.md', slugs: 'old' }] });
  for (const item of ['.workflow/product-map.json', '.workflow/slow-tests.json', 'docs/a.md']) {
    assert.equal(run(port, 'into', 'new', '--override', `${item} -> keep`).code, 0, item);
    assert.equal(run(port, 'into', 'new', '--override', `${item} -> drop`).code, 2, item);
  }
  const kept = json(port, 'into', 'new', '--override', 'tests/old/a.test.mjs -> keep');
  assert.equal(kept.suites.find((s) => s.path === 'tests/old/a.test.mjs').action, 'keep');
});

test('an override on a path that looks like a requirement ID is a path override', () => {
  for (const folder of ['R1x', 'tests/R2']) {
    const files = oldTree({ [plan('old')]: oracle(folder), [`${folder}/a.test.mjs`]: "// R1-1\nread('docs/x');\n" });
    const out = run(fakePort({ files }), 'into', 'new', '--override', `${folder} -> move new`);
    assert.equal(out.code, 3, folder);
    assert.ok(out.stdout.startsWith(`${folder} breaks new rules: R139 docs/x line 2\n`), out.stdout);
    assert.equal(run(fakePort({ files }), 'into', 'new', '--override', `${folder} -> drop`).code, 0, folder);
  }
});

test('a move of a requirement is never checked as a file move, even when a folder has its name', () => {
  const files = {
    [spec('old')]: '### R10 - Code\nUses `a.mjs`.\n',
    [plan('old')]: oracle('R10'),
    'R10/a.test.mjs': "// R10-1\nread('docs/x');\n",
  };
  const out = run(fakePort({ files }), 'into', 'new', '--override', 'R10 -> move new');
  assert.equal(out.code, 0, out.stdout);
});

test('a refused file move names every finding, and each refusal has its own line', () => {
  const files = oldTree({
    'tests/old/a.test.mjs': "// R9-1\nread('docs/x.md');\n",
    'tests/old/b.test.mjs': "// R9-2\nread('docs/y.md');\n",
  });
  const words = ['a', 'b'].flatMap((n) => ['--override', `tests/old/${n}.test.mjs -> move new`]);
  const out = run(fakePort({ files }), 'into', 'new', ...words);
  assert.equal(out.code, 3);
  assert.deepEqual(out.stdout.split('\n').slice(0, 3), [
    'tests/old/a.test.mjs breaks new rules: scenario R9-1 (unknown) line 1; R139 docs/x.md line 2',
    'tests/old/b.test.mjs breaks new rules: scenario R9-2 (unknown) line 1; R139 docs/y.md line 2',
    'Retire old into new',
  ]);
});

test('a file move is not refused only because a support file that it imports breaks a rule', () => {
  const files = oldTree({
    'tests/old/a.test.mjs': "// R1-1\nimport './helper.mjs';\n",
    'tests/old/helper.mjs': "read('docs/x.md');\n",
  });
  const out = run(fakePort({ files }), 'into', 'new', '--override', 'tests/old/a.test.mjs -> move new');
  assert.equal(out.code, 0, out.stdout);
});

test('a file move of a support file is checked against its own target copy only', () => {
  const tool = ['Stry', 'ker'].join('');
  const files = oldTree(
    {
      'tests/old/a.test.mjs': "// R1-1\nimport './helper.mjs';\n",
      'tests/old/b.test.mjs': "// R2-1\nimport './helper.mjs';\n",
      'tests/old/helper.mjs': `// ${tool}\n`,
    },
    {
      [spec('old')]: '### R1 - One\nUses `a.mjs`.\n### R2 - Two\nUses `b.mjs`.\n',
      [spec('new')]: '`a.mjs`',
      [spec('other')]: '`b.mjs`',
      [plan('other')]: oracle('.github/t'),
    },
  );
  const moveTo = (target) =>
    run(fakePort({ files }), 'into', 'new,', 'other', '--override', `tests/old/helper.mjs -> move ${target}`).stdout;
  assert.ok(moveTo('new').startsWith('Retire old into new, other\n'), moveTo('new'));
  assert.ok(moveTo('other').startsWith(`tests/old/helper.mjs breaks other rules: R126 ${tool} line 1\n`));
});

test('a drop of one suite has no target, whatever the override holds', () => {
  const port = fakePort({ files: pairFiles });
  const changed = applyOverrides(into(port), [{ item: 'tests/two/b.test.mjs', action: 'drop', target: 'new' }], port);
  assert.equal(changed.suites.find((s) => s.path === 'tests/two/b.test.mjs').target, null);
});

test('a file move that the default sort drops is still checked', () => {
  const files = oldTree({ 'tests/old/a.test.mjs': "// R9-1\nread('docs/x.md');\n" });
  assert.equal(run(fakePort({ files }), 'into', 'new', '--override', 'tests/old/a.test.mjs -> move new').code, 3);
});

test('the printed plan lists every row of every section', () => {
  const files = {
    [spec('old')]: [
      '### R1 - Moves',
      'Uses `a.mjs`.',
      '### R2 - Kept',
      'Uses `b.mjs`.',
      '### R3 - Docs',
      'See `docs/x.md`.',
      '### R4 - Untested',
      'Uses `c.mjs`.',
      '',
    ].join('\n'),
    [spec('new')]: '',
    [spec('other')]: '',
    [plan('old')]: `- Next: build\n${oracle('tests/old', 'tests/shared')}`,
    [plan('third')]: oracle('tests/shared'),
    'tests/old/a.test.mjs': '// R1-1\n',
    'tests/old/bad.test.mjs': "// R1-2 R3-1\nread('docs/x.md');\n",
    'tests/old/drop.test.mjs': '// R3-2\n',
    'tests/old/keep.test.mjs': '// R1-3\n',
    'tests/shared/s.test.mjs': '// R1-4\n',
  };
  const port = fakePort({
    files,
    tagged: () => [{ path: 'docs/a.md', slugs: 'x, old' }],
    productMap: () => ({ map: { old: ['src'] }, slugs: ['old', 'new', 'other'] }),
    slowTests: () => ({
      entries: [{ path: 'tests/old/a.test.mjs' }],
      oracles: [],
      ignoreCase: false,
    }),
    rows: [
      { path: 'src/a.js', line: 2, text: 'old' },
      { path: 'src/a.js', line: 4, text: 'old' },
    ],
  });
  const words = ['into', 'new,', 'other', '--override', 'R2 -> keep', '--override', 'tests/old/keep.test.mjs -> keep'];
  const out = run(port, ...words);
  assert.equal(out.code, 0);
  assert.equal(out.stderr, '');
  assert.equal(
    out.stdout,
    [
      'Retire old into new, other',
      'Working Branch: workflow/retire-old',
      '',
      'Move:',
      '- R1 - Moves -> new',
      '- R4 - Untested -> new',
      '- tests/old/a.test.mjs -> new tests/new/old-a.test.mjs',
      '- tests/old/bad.test.mjs -> new tests/new/old-bad.test.mjs - breaks: scenario R3-1 (drop) line 1; R139 docs/x.md line 2',
      '',
      'Keep:',
      '- R2 - Kept',
      '- tests/old/keep.test.mjs',
      '- docs/a.md: tag x, old -> x, new, other',
      '- .workflow/product-map.json: old -> new, other',
      '- .workflow/slow-tests.json: 1 entries',
      '- tests/shared: locked by third',
      '',
      'Drop:',
      '- .workflow/specs/old-spec.md',
      '- .workflow/plans/old/ (1 file)',
      '- R3 - Docs',
      '- tests/old/drop.test.mjs',
      '',
      'Untested after fold:',
      '- R4 - Untested -> new',
      '',
      'Unfinished work:',
      '- Next: build',
      '',
      'Leftover references:',
      '- src/a.js (2): lines 2, 4 - sweep',
      '',
    ].join('\n'),
  );
});

test('an empty plan says none in each optional section', () => {
  const out = run(fakePort());
  assert.equal(
    out.stdout,
    [
      'Retire old (no resting target)',
      'Working Branch: workflow/retire-old',
      '',
      'Move:',
      '- none',
      '',
      'Keep:',
      '- none',
      '',
      'Drop:',
      '- .workflow/specs/old-spec.md',
      '- .workflow/plans/old/ (0 files)',
      '',
      'Untested after fold:',
      '- none',
      '',
      'Unfinished work:',
      '- none',
      '',
      'Leftover references:',
      '- none',
      '',
    ].join('\n'),
  );
});

test('a Product Map row without a target reads removed', () => {
  const port = fakePort({ productMap: () => ({ map: { old: [] }, slugs: ['old', 'new', 'other'] }) });
  assert.deepEqual(section(run(port).stdout, 'Keep'), ['- .workflow/product-map.json: old removed']);
});

test('without a target a folder is dropped whole only when every file under it is dropped and none is locked', () => {
  const files = {
    [plan('old')]: oracle('tests/a', 'tests/b', 'tests/c', 'tests/d', 'tests/e'),
    [plan('other')]: oracle('tests/c/x.test.mjs', 'tests/e'),
    'tests/a/x.test.mjs': '// R1-1\n',
    'tests/a/y.test.mjs': '// R1-2\n',
    'tests/b/x.test.mjs': '// R1-3\n',
    'tests/b/y.test.mjs': '// R1-4\n',
    'tests/c/x.test.mjs': '// R1-5\n',
    'tests/c/y.test.mjs': '// R1-6\n',
    'tests/e/x.test.mjs': '// R1-7\n',
  };
  const out = run(fakePort({ files }), '--override', 'tests/b/x.test.mjs -> keep');
  assert.deepEqual(section(out.stdout, 'Drop').slice(2), ['- tests/a', '- tests/b/y.test.mjs', '- tests/c/y.test.mjs']);
});

test('with a target each dropped file is named', () => {
  const files = oldTree({ 'tests/old/a.test.mjs': '// R1-1\n', 'tests/old/drop.test.mjs': '// R9-1\n' });
  const out = run(fakePort({ files }), 'into', 'new');
  assert.deepEqual(section(out.stdout, 'Drop').slice(2), ['- tests/old/drop.test.mjs']);
});
