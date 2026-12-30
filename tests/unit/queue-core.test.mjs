import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeSessions,
  assignSessions,
  completedPhases,
  featureStatus,
  isGreen,
  leadingBranch,
  mismatchLines,
  openBranchNext,
  parkedIncubations,
  reliefState,
  reliefStatus,
  renderStatus,
  sessionFacts,
} from '../../core/skills/queue/scripts/queue-core.mjs';

test('parkedIncubations keeps incubating and missing Status, sorted by name', () => {
  const files = {
    'b.md': 'Status: incubating\n',
    'a.md': 'x\nStatus: incubating - waits\n',
    'c.md': '# c\n',
    'd.md': 'Status: graduated\n',
    'e.md': 'Status: dropped\n',
    'notes.txt': 'Status: incubating',
  };
  assert.deepEqual(parkedIncubations(files), ['a', 'b', 'c (no Status)']);
});

test('renderStatus prints the empty queue lines', () => {
  assert.deepEqual(renderStatus({ branch: 'main', open: 0, parked: [] }), [
    'Feature Queue: main - empty',
    'Next: none - the Feature Queue is empty. Add work with /queue <idea>.',
  ]);
  assert.equal(renderStatus({ branch: 'main', open: 0, parked: ['a', 'b'] })[1], 'Parked Incubations: a, b');
});

const SESSION = (status, extra = '') =>
  `# Context\n\n- Status: ${status}\n${extra}\n## Requirements\n- R1 - \`calc\`: it works.\n- R2 - retired\n`;
const SPEC = (file) => `# spec\n\n## Sources\n- Sessions: \`${file}\`\n\n## Requirements\n`;

test('sessionFacts reads status, supersedes, and tags', () => {
  const facts = sessionFacts(SESSION('final', '- Supersedes: `context-2026-01-01-0900.md`\n'));
  assert.deepEqual(facts, { status: 'final', supersedes: ['context-2026-01-01-0900.md'], tags: ['calc'] });
});

// True when the spec text names the file: the tag `other` leaves the spec as the only way to count the Session.
const namesSession = (spec, file) =>
  assignSessions(['calc'], [{ file, status: 'final', supersedes: [], tags: ['other'] }], { calc: spec }).calc.length ===
  1;

test('assignSessions only reads the Sources section of a spec', () => {
  assert.equal(namesSession(SPEC('context-a.md'), 'context-a.md'), true);
  assert.equal(namesSession('## Other\ncontext-a.md\n', 'context-a.md'), false);
});

test('featureStatus picks the earliest stage and lists the queued Features', () => {
  const live = featureStatus({
    features: [
      { name: 'export', products: ['calc', 'report'], focus: 'faster export' },
      { name: 'dark', products: ['calc'], focus: 'dark' },
    ],
    sessions: { 'context-2026-01-01-0900.md': SESSION('final') },
    owned: ['context-2026-01-01-0900.md'],
    specs: { calc: SPEC('context-2026-01-01-0900.md') },
    plans: {},
  });
  assert.deepEqual(live.products, ['- calc: needs plan', '- report: needs session (new Product)']);
  assert.equal(live.next, '/brain-storm faster export - Feature export, Products: report');
  assert.deepEqual(live.queued, ['2. dark - calc']);
});

test('featureStatus ignores a Session that the first Feature does not own', () => {
  const live = featureStatus({
    features: [
      { name: 'a', products: ['calc'], focus: 'a' },
      { name: 'b', products: ['calc'], focus: 'b' },
    ],
    sessions: { 'context-2026-01-01-0900.md': SESSION('final') },
    specs: {},
    plans: {},
  });
  assert.equal(live.products[0], '- calc: needs session (new Product)');
});

test('featureStatus prints landed for a landed Product and asks for the other Product', () => {
  const live = featureStatus({
    features: [{ name: 'export', products: ['report', 'calc'], focus: 'x' }],
    sessions: { 'context-2026-01-01-0900.md': SESSION('final') },
    owned: ['context-2026-01-01-0900.md'],
    landed: ['report'],
    specs: { report: SPEC('context-2026-01-01-0900.md'), calc: SPEC('context-2026-01-01-0900.md') },
    plans: { report: { next: 'carry-forward', specChanged: false, kinds: {} } },
  });
  assert.deepEqual(live.products, ['- report: landed (Next: carry-forward)', '- calc: needs plan']);
  assert.equal(live.next, '/work-planner calc');
});

test('renderStatus says every Feature is done when the file only holds done Entries', () => {
  assert.deepEqual(renderStatus({ branch: 'main', open: 0, parked: [], allDone: true }), [
    'Feature Queue: main - empty',
    'Next: none - every Feature is done. Add work with /queue <idea>.',
  ]);
});

const PLAN = (next, status) =>
  `# plan\n\n- Next: ${next}\n\n## Phases\n\n| # | Phase | Status | Covers | Detail |\n|---|---|---|---|---|\n| P01 | work | ${status} | R1 | |\n`;

test('isGreen needs a finished Next, no open Phase row, and an unchanged spec', () => {
  assert.equal(isGreen(PLAN('plan P03', 'completed'), 'plan P03', false), true);
  assert.equal(isGreen(PLAN('done', 'gating'), 'done', false), false);
  assert.equal(isGreen(PLAN('P01 S02', 'completed'), 'P01 S02', false), false);
  assert.equal(isGreen(PLAN('done', 'completed'), 'done', true), false);
});

test('openBranchNext prefers a mid-Phase Product, then a Plan, then planning', () => {
  const green = { next: 'done', specChanged: false, kinds: {}, green: true };
  const mid = { next: 'P01 S02', specChanged: false, kinds: {}, green: false };
  const due = { next: 'phase review P01', specChanged: false, kinds: {}, green: false };
  assert.equal(openBranchNext(['a', 'b'], { a: green, b: mid }), '/pull-work b');
  assert.equal(openBranchNext(['a', 'b'], { a: green, b: green }), '/pull-work a');
  assert.equal(openBranchNext(['a'], { a: due }), '/work-planner a');
  assert.equal(openBranchNext(['a', 'b'], {}), '/work-planner a');
});

test('featureStatus shows ready to land for a green Product that the branch changes', () => {
  const plan = { next: 'plan P03', specChanged: false, kinds: {}, green: true, changed: true };
  const live = featureStatus({
    features: [{ name: 'export', products: ['calc'], focus: 'x' }],
    sessions: { 'context-2026-01-01-0900.md': SESSION('final') },
    owned: ['context-2026-01-01-0900.md'],
    specs: { calc: SPEC('context-2026-01-01-0900.md') },
    plans: { calc: plan },
  });
  assert.deepEqual(live.products, ['- calc: ready to land (Next: plan P03)']);
  assert.equal(live.next, '/pull-work calc');
});

test('renderStatus adds a Warning for 2 branches and lets blocked replace Next', () => {
  const lines = renderStatus({
    branch: 'main',
    open: 0,
    parked: [],
    warning: ['a', 'b'],
    blocked: 'HEAD is detached.',
  });
  assert.deepEqual(lines.slice(-2), ['Warning: open Working Branches: a, b', 'Next: none - HEAD is detached.']);
  assert.equal(
    renderStatus({ branch: 'b', open: 0, parked: [], warning: ['b'], next: '/pull-work x' }).at(-1),
    '/pull-work x'.replace(/^/, 'Next: '),
  );
});

test('mismatchLines names a tag the Entry does not list, and a listed Product no final Session covers', () => {
  const feature = { name: 'export', products: ['calc', 'report'], focus: 'x' };
  const sessions = {
    'context-2026-12-21-0900.md': SESSION('final'),
  };
  assert.deepEqual(mismatchLines({ feature, sessions, owned: ['context-2026-12-21-0900.md'], specs: {} }), [
    'Mismatch: export lists report, but context-2026-12-21-0900.md has no requirement for it.',
  ]);
});

test('mismatchLines skips superseded and no-tag Sessions and orders names by file then slug', () => {
  const feature = { name: 'export', products: ['calc'], focus: 'x' };
  const sessions = {
    'context-2026-12-20-0900.md': SESSION('final', '- Supersedes: `context-2026-12-19-0900.md`\n')
      .replace('`calc`', '`zeta`')
      .replace('R2 - retired', 'R2 - `beta`: x'),
    'context-2026-12-19-0900.md': SESSION('final').replace('`calc`', '`zeta`'),
    'context-2026-12-21-0900.md': SESSION('draft').replace('`calc`', '`calc`'),
  };
  const owned = Object.keys(sessions);
  assert.deepEqual(mismatchLines({ feature, sessions, owned, specs: {} }), [
    'Mismatch: context-2026-12-20-0900.md names beta, which export does not list.',
    'Mismatch: context-2026-12-20-0900.md names zeta, which export does not list.',
  ]);
});

test('mismatchLines reports a missing source after the other lines', () => {
  const feature = { name: 'export', products: ['calc'], source: '.workflow/incubations/export.md' };
  const sessions = { 'context-2026-12-21-0900.md': SESSION('final').replace('`calc`', '`report`') };
  assert.deepEqual(
    mismatchLines({ feature, sessions, owned: ['context-2026-12-21-0900.md'], specs: {}, sourceMissing: true }),
    [
      'Mismatch: context-2026-12-21-0900.md names report, which export does not list.',
      'Mismatch: export lists calc, but context-2026-12-21-0900.md has no requirement for it.',
      'Mismatch: export source .workflow/incubations/export.md is missing.',
    ],
  );
});

test('mismatchLines is empty when the Entry matches its Sessions', () => {
  const feature = { name: 'export', products: ['calc'], focus: 'x' };
  const sessions = { 'context-2026-12-21-0900.md': SESSION('final') };
  assert.deepEqual(mismatchLines({ feature, sessions, owned: ['context-2026-12-21-0900.md'] }), []);
});

test('renderStatus prints Mismatch lines before the Warning line', () => {
  const lines = renderStatus({ branch: 'main', open: 0, parked: [], warning: ['a', 'b'], mismatch: ['Mismatch: x.'] });
  assert.deepEqual(lines.slice(-3), ['Mismatch: x.', 'Warning: open Working Branches: a, b', lines.at(-1)]);
});

// Round 1 survivor tests.
const A = 'context-2026-01-01-0900.md';
const B = 'context-2026-01-02-0900.md';
const C = 'context-2026-01-03-0900.md';
const fact = (file, status, tags, supersedes = []) => ({ file, status, supersedes, tags });

test('parkedIncubations sorts many names and tolerates spacing after Status', () => {
  const names = Array.from({ length: 80 }, (_, i) => `n${String((i * 37) % 80).padStart(2, '0')}`);
  const files = Object.fromEntries(names.reverse().map((n) => [`${n}.md`, 'Status: incubating\n']));
  assert.deepEqual(parkedIncubations(files), [...names].sort());
  assert.deepEqual(
    parkedIncubations({
      'a.md': 'Status:  incubating\n',
      'b.md': 'Status:incubating\n',
      'c.md': 'x\r\nStatus: incubating\r\n',
    }),
    ['a', 'b', 'c'],
  );
});

test('isGreen needs a finished Next of the exact forms', () => {
  assert.equal(isGreen(PLAN('carry-forward', 'completed'), 'carry-forward', false), true);
  assert.equal(isGreen(PLAN('done', 'completed'), 'done', false), true);
  assert.equal(isGreen(PLAN('carry-forward P02', 'completed'), 'carry-forward P02', false), false);
  assert.equal(isGreen(PLAN('done now', 'completed'), 'done now', false), false);
  assert.equal(isGreen(PLAN('redone', 'completed'), 'redone', false), false);
  assert.equal(isGreen(PLAN('plan P03', 'completed'), null, false), false);
});

test('isGreen reads only the rows of the Phases section', () => {
  const row = (status, first = 'P01') => `| ${first} | work | ${status} | R1 |`;
  const doc = (before, heading, rows) => `# plan\n\n- Next: done\n${before}\n${heading}\n${rows}\n`;
  assert.equal(isGreen(doc(row('in progress'), '## Phases', row('completed')), 'done', false), true);
  assert.equal(isGreen(doc('', '## Phases', row('in progress')), 'done', false), false);
  assert.equal(isGreen(doc('', '## Phases', row('gating')), 'done', false), false);
  assert.equal(isGreen(doc('', '## Notes', row('in progress')), 'done', false), true);
  assert.equal(isGreen(doc('', '## Other ## Phases', row('in progress')), 'done', false), true);
  assert.equal(isGreen(doc('', '## Phases', `${row('in progress')}\n## Notes`), 'done', false), false);
  assert.equal(isGreen(doc('', '## Phases', '| P01 | work | in progress | see ## x |'), 'done', false), false);
  assert.equal(isGreen(doc('', '## Phases', 'x | P01 | work | in progress | y |'), 'done', false), true);
  assert.equal(isGreen(doc('', '## Phases', '| P01 | work | in progress |'), 'done', false), false);
  assert.equal(isGreen(doc('', '## Phases', '| P01 | in progress |'), 'done', false), true);
  assert.equal(isGreen(doc('', '## Phases', row('in progress', 'Phase')), 'done', false), true);
  assert.equal(isGreen(doc('', '## Phases', row('in progress', 'P01x')), 'done', false), true);
  assert.equal(isGreen(doc('', '## Phases', row('in progress', 'xP01')), 'done', false), true);
  assert.equal(isGreen(doc('', '## Phases', row('completed')), 'done', false), true);
});

test('openBranchNext sends a Product to planning when the spec changed or a setup Card is open', () => {
  const plan = (over) => ({ next: 'P01 S02', specChanged: false, kinds: {}, green: false, ...over });
  assert.equal(openBranchNext(['a'], { a: plan({ specChanged: true }) }), '/work-planner a');
  assert.equal(openBranchNext(['a'], { a: plan({ kinds: { '01/S02': 'setup' } }) }), '/work-planner a');
  assert.equal(openBranchNext(['a'], { a: plan({ kinds: { '01/S02': 'build' } }) }), '/pull-work a');
  assert.equal(openBranchNext(['a'], { a: plan({ kinds: {} }) }), '/pull-work a');
});

test('sessionFacts reads only the header of a Session', () => {
  assert.deepEqual(sessionFacts('# C\n\n## Requirements\n- Status: final\n- Supersedes: `context-a.md`\n'), {
    status: null,
    supersedes: [],
    tags: [],
  });
  assert.equal(sessionFacts('## Requirements\n- Status: final\n').status, null);
  assert.equal(sessionFacts('Status: final').status, 'final');
  assert.equal(sessionFacts('- Status: final ## note\n\n## Requirements\n').status, 'final');
  assert.equal(
    sessionFacts('# C\r\n\r\n- Status: draft\r\n\r\n## Requirements\r\n- Status: final\r\n').status,
    'draft',
  );
  assert.equal(sessionFacts('# C\n\n## Requirements\n').status, null);
});

test('sessionFacts reads the Status line with bullets and spacing only', () => {
  assert.equal(sessionFacts('- Status:final\n').status, 'final');
  assert.equal(sessionFacts('- Status:   draft\n').status, 'draft');
  assert.equal(sessionFacts('  * Status: final\n').status, 'final');
  assert.equal(sessionFacts('Previous Status: draft\n').status, null);
});

test('sessionFacts reads the names after Supersedes and the tags of R lines', () => {
  assert.deepEqual(sessionFacts(`- Source: ${A}; Supersedes: \`${B}\`\n`).supersedes, [B]);
  assert.deepEqual(sessionFacts('- Status: final\n').supersedes, []);
  assert.deepEqual(sessionFacts('- Supersedes: none\n').supersedes, []);
  assert.deepEqual(sessionFacts('# C\n\n## Req\n- R12 - `beta`: x\nnote - R1 - `zeta`: x\n- R3 - `alpha`: y\n').tags, [
    'beta',
    'alpha',
  ]);
});

test('assignSessions reads only the Sources section and ends it at a heading', () => {
  assert.equal(namesSession(`# spec\n${A}\n## Sources\n- x\n`, A), false);
  assert.equal(namesSession(`## Other ## Sources\n- ${A}\n`, A), false);
  assert.equal(namesSession(`## Sources\n- \`${A}\` (see ## x)\n`, A), true);
  assert.equal(namesSession(`## Sources\n- x\n## Requirements\n- ${A}\n`, A), false);
  assert.equal(namesSession(`## Sources\r\n- ${A}\r\n`, A), true);
});

test('activeSessions keeps final and draft Sessions that no final Session supersedes', () => {
  const list = [
    fact(A, 'final', ['calc']),
    fact(B, 'draft', ['calc'], [A]),
    fact(C, 'dropped', ['calc']),
    fact('context-2026-01-04-0900.md', 'superseded', ['calc']),
  ];
  assert.deepEqual(
    activeSessions(list).map((x) => x.file),
    [A, B],
  );
  const next = [fact(A, 'final', []), fact(B, 'final', [], [A]), fact(C, 'draft', [])];
  assert.deepEqual(
    activeSessions(next).map((x) => x.file),
    [B, C],
  );
});

test('assignSessions counts a Session for tagged Products, else the Products whose spec names it', () => {
  const products = ['calc', 'report'];
  const tagged = fact(A, 'final', ['calc']);
  const untagged = fact(B, 'final', []);
  const out = assignSessions(products, [tagged, untagged], { report: SPEC(B) });
  assert.deepEqual(
    out.calc.map((x) => x.file),
    [A],
  );
  assert.deepEqual(
    out.report.map((x) => x.file),
    [B],
  );
  const both = assignSessions(products, [tagged], { report: SPEC(A) });
  assert.deepEqual([both.calc.length, both.report.length], [1, 0]);
  const stray = assignSessions(products, [fact(A, 'final', ['zeta'])], {});
  assert.deepEqual([stray.calc.length, stray.report.length], [0, 0]);
});

test('assignSessions gives an untagged unnamed Session to the first Product without one, else the first Product', () => {
  const out = assignSessions(
    ['calc', 'report'],
    [fact(A, 'final', []), fact(B, 'final', []), fact(C, 'final', [])],
    {},
  );
  assert.deepEqual(
    out.calc.map((x) => x.file),
    [A, C],
  );
  assert.deepEqual(
    out.report.map((x) => x.file),
    [B],
  );
  const tagged = assignSessions(['calc', 'report'], [fact(A, 'final', ['calc']), fact(B, 'final', [])], {});
  assert.deepEqual(
    tagged.report.map((x) => x.file),
    [B],
  );
});

test('assignSessions lists each Product Sessions in file name order', () => {
  const out = assignSessions(
    ['calc'],
    [fact(C, 'final', ['calc']), fact(A, 'final', ['calc']), fact(B, 'final', ['calc'])],
    {},
  );
  assert.deepEqual(
    out.calc.map((x) => x.file),
    [A, B, C],
  );
});

const feat = (extra = {}) => ({ name: 'export', products: ['calc'], focus: 'x', ...extra });
const status = (over = {}) =>
  featureStatus({ features: [feat()], sessions: {}, owned: [], specs: {}, plans: {}, ...over });
const sess = (file, state = 'final') => ({ sessions: { [file]: SESSION(state) }, owned: [file] });
const planOf = (over) => ({ next: 'P01 S02', specChanged: false, kinds: {}, green: false, changed: false, ...over });

test('featureStatus is null with no Feature', () => {
  assert.equal(featureStatus({ features: [], sessions: {}, specs: {}, plans: {} }), null);
});

test('featureStatus asks to finish a draft Session or to start one', () => {
  const draft = status(sess(A, 'draft'));
  assert.deepEqual(draft.products, ['- calc: draft session (new Product)']);
  assert.equal(draft.next, `/brain-storm finish the draft .workflow/sessions/${A} - Feature export, Products: calc`);
  const newest = status({ sessions: { [A]: SESSION('final'), [B]: SESSION('draft') }, owned: [A, B] });
  assert.equal(newest.next, `/brain-storm finish the draft .workflow/sessions/${B} - Feature export, Products: calc`);
  const source = status({
    features: [feat({ focus: undefined, source: '.workflow/incubations/x.md', products: ['calc', 'report'] })],
  });
  assert.equal(source.next, '/brain-storm from .workflow/incubations/x.md - Feature export, Products: calc, report');
  assert.equal(
    status({ features: [feat({ products: ['calc', 'report'] })] }).next,
    '/brain-storm x - Feature export, Products: calc, report',
  );
});

test('featureStatus asks for a spec until one names every final Session', () => {
  const none = status(sess(A));
  assert.deepEqual(none.products, ['- calc: needs spec (new Product)']);
  assert.equal(none.next, '/behavior-spec calc');
  assert.deepEqual(status({ ...sess(A), specs: { calc: SPEC(B) } }).products, ['- calc: needs spec']);
  const two = { sessions: { [A]: SESSION('final'), [B]: SESSION('final') }, owned: [A, B] };
  assert.deepEqual(status({ ...two, specs: { calc: SPEC(A) } }).products, ['- calc: needs spec']);
  assert.deepEqual(status({ ...two, specs: { calc: SPEC(A).replace('`\n', `\`, \`${B}\`\n`) } }).products, [
    '- calc: needs plan',
  ]);
  const older = { sessions: { [A]: SESSION('draft'), [B]: SESSION('final') }, owned: [A, B] };
  assert.deepEqual(status({ ...older, specs: { calc: SPEC(B) } }).products, ['- calc: needs plan']);
});

test('featureStatus tells planning, building, and ready to land apart', () => {
  const base = { ...sess(A), specs: { calc: SPEC(A) } };
  const stage = (plan) => status({ ...base, plans: { calc: plan } });
  assert.equal(stage(undefined).products[0], '- calc: needs plan');
  assert.equal(stage(undefined).next, '/work-planner calc');
  assert.equal(stage(planOf({ specChanged: true })).products[0], '- calc: needs plan (Next: P01 S02)');
  const building = stage(planOf({}));
  assert.deepEqual([building.products[0], building.next], ['- calc: building (Next: P01 S02)', '/pull-work calc']);
  const planning = stage(planOf({ next: 'plan P03' }));
  assert.deepEqual([planning.products[0], planning.next], ['- calc: planning (Next: plan P03)', '/work-planner calc']);
  assert.equal(stage(planOf({ kinds: { '01/S02': 'setup' } })).products[0], '- calc: planning (Next: P01 S02)');
  assert.equal(stage(planOf({ green: true, changed: true })).products[0], '- calc: ready to land (Next: P01 S02)');
  assert.equal(stage(planOf({ green: true, changed: false })).products[0], '- calc: building (Next: P01 S02)');
  assert.equal(stage(planOf({ green: false, changed: true })).products[0], '- calc: building (Next: P01 S02)');
  assert.equal(
    stage(planOf({ green: true, changed: false, next: 'plan P03' })).products[0],
    '- calc: planning (Next: plan P03)',
  );
  assert.equal(
    stage(planOf({ green: false, changed: true, next: 'plan P03' })).products[0],
    '- calc: planning (Next: plan P03)',
  );
});

test('featureStatus ignores owned files without text and lists queued Features with all Products', () => {
  const live = status({
    features: [feat(), feat({ name: 'dark', products: ['a', 'b'] }), feat({ name: 'wide', products: ['c'] })],
    sessions: { [A]: SESSION('final') },
    owned: [C, A, B],
    specs: { calc: SPEC(A) },
  });
  assert.deepEqual(live.products, ['- calc: needs plan']);
  assert.deepEqual(live.queued, ['2. dark - a, b', '3. wide - c']);
  assert.equal(live.active, 'export');
});

test('featureStatus orders owned Sessions by file name', () => {
  const live = status({ sessions: { [A]: SESSION('final'), [B]: SESSION('draft') }, owned: [B, A] });
  assert.equal(live.products[0], '- calc: draft session (new Product)');
});

test('featureStatus asks for every stage in turn across Products', () => {
  const stages = (specs, plans, landed = []) =>
    status({
      features: [feat({ products: ['p', 'q'] })],
      sessions: { [A]: SESSION('final').replace('`calc`', '`p`').replace('R2 - retired', 'R2 - `q`: y') },
      owned: [A],
      specs,
      plans,
      landed,
    }).products;
  assert.deepEqual(stages({}, {}), ['- p: needs spec (new Product)', '- q: needs spec (new Product)']);
  assert.deepEqual(stages({ p: SPEC(A), q: SPEC(A) }, { p: planOf({ next: 'plan P01' }), q: planOf({}) }), [
    '- p: planning (Next: plan P01)',
    '- q: building (Next: P01 S02)',
  ]);
  assert.deepEqual(stages({ p: SPEC(A), q: SPEC(A) }, { p: planOf({}), q: planOf({}) }, ['p']), [
    '- p: landed (Next: P01 S02)',
    '- q: building (Next: P01 S02)',
  ]);
});

test('mismatchLines ignores a missing text and defaults', () => {
  const feature = { name: 'export', products: ['calc'], focus: 'x' };
  assert.deepEqual(mismatchLines({ feature, sessions: {}, owned: ['context-missing.md'] }), []);
  assert.deepEqual(mismatchLines({ feature, sessions: {} }), []);
  assert.deepEqual(
    mismatchLines({
      feature: { ...feature, products: ['calc', 'report'] },
      sessions: { [A]: SESSION('draft') },
      owned: [A],
    }),
    [],
  );
});

test('mismatchLines names the newest final Session that has tags, and sorts owned files', () => {
  const feature = { name: 'export', products: ['calc', 'report', 'extra'], focus: 'x' };
  const sessions = {
    [A]: SESSION('final'),
    [B]: SESSION('final'),
    [C]: SESSION('draft'),
    'context-2026-01-04-0900.md': '# Context\n\n- Status: final\n\n## Requirements\n- R1 - plain\n',
  };
  const owned = ['context-2026-01-04-0900.md', C, B, A];
  assert.deepEqual(mismatchLines({ feature, sessions, owned, specs: {} }), [
    `Mismatch: export lists extra, but ${B} has no requirement for it.`,
  ]);
  const tagged = {
    [B]: SESSION('final').replace('`calc`', '`zeta`'),
    [A]: SESSION('final').replace('`calc`', '`beta`'),
  };
  assert.deepEqual(mismatchLines({ feature, sessions: tagged, owned: [B, A], specs: {} }).slice(0, 2), [
    `Mismatch: ${A} names beta, which export does not list.`,
    `Mismatch: ${B} names zeta, which export does not list.`,
  ]);
});

test('renderStatus prints the active Feature, its Products, the queue, and Next', () => {
  const live = {
    active: 'export',
    products: ['- calc: needs plan'],
    queued: ['2. dark - calc'],
    next: '/work-planner calc',
  };
  assert.deepEqual(renderStatus({ branch: 'main', open: 2, parked: ['a'], live }), [
    'Feature Queue: main',
    'Active: export',
    '- calc: needs plan',
    'Queued:',
    '2. dark - calc',
    'Parked Incubations: a',
    'Next: /work-planner calc',
  ]);
  assert.deepEqual(renderStatus({ branch: 'main', open: 1, parked: [], live: { ...live, queued: [] } }), [
    'Feature Queue: main',
    'Active: export',
    '- calc: needs plan',
    'Next: /work-planner calc',
  ]);
  assert.deepEqual(renderStatus({ branch: 'main', open: 2, parked: [] }), [
    'Feature Queue: main',
    'Next: 2 open - pending.',
  ]);
});

test('renderStatus warns only for more than one open Working Branch', () => {
  assert.deepEqual(renderStatus({ branch: 'main', open: 2, parked: [], warning: ['a'] }), [
    'Feature Queue: main',
    'Next: 2 open - pending.',
  ]);
  assert.deepEqual(renderStatus({ branch: 'main', open: 2, parked: [], warning: ['a', 'b'], next: '/x' }).slice(-2), [
    'Warning: open Working Branches: a, b',
    'Next: /x',
  ]);
});

// Round 2 survivor tests.
test('parkedIncubations reads the Status value from the start of the line', () => {
  assert.deepEqual(
    parkedIncubations({ 'a.md': 'Status: graduated Status: incubating\n', 'b.md': 'Status: incubating\n' }),
    ['b'],
  );
});

test('parkedIncubations parks a Status that starts with incubating, followed by more text', () => {
  assert.deepEqual(parkedIncubations({ 'a.md': 'Status: incubating (waiting)\n', 'b.md': 'Status: graduated\n' }), [
    'a',
  ]);
});

// A Sessions map that holds a text for every file name, so a default file list would show up as a Session.
const everySession = () => new Proxy({}, { get: () => SESSION('final') });

test('featureStatus counts no Session when none is owned', () => {
  const live = featureStatus({ features: [feat()], sessions: everySession(), specs: {}, plans: {} });
  assert.deepEqual(live.products, ['- calc: needs session (new Product)']);
});

test('mismatchLines counts no Session when none is owned', () => {
  const feature = { name: 'export', products: ['report'], focus: 'x' };
  assert.deepEqual(mismatchLines({ feature, sessions: everySession() }), []);
});

test('featureStatus gives untagged Sessions to Products in file name order, whatever the owned order', () => {
  const plain = (state) => `# Context\n\n- Status: ${state}\n\n## Requirements\n- R1 - plain\n`;
  const live = featureStatus({
    features: [feat({ products: ['calc', 'report'] })],
    sessions: { [A]: plain('final'), [B]: plain('draft') },
    owned: [B, A],
    specs: {},
    plans: {},
  });
  assert.deepEqual(live.products, ['- calc: needs spec (new Product)', '- report: draft session (new Product)']);
});

test('parkedIncubations parks a Status whose first word starts with incubating', () => {
  assert.deepEqual(parkedIncubations({ 'a.md': 'Status: incubatingx\n', 'b.md': 'Status: incubating\n' }), ['a', 'b']);
});

test('the Product slug constructor has no spec and no Plan in the shared builders', () => {
  const calc = featureStatus({
    features: [{ name: 'x', products: ['calc'], focus: 'w' }],
    sessions: {},
    specs: {},
    plans: {},
  });
  const ctor = featureStatus({
    features: [{ name: 'x', products: ['constructor'], focus: 'w' }],
    sessions: {},
    specs: {},
    plans: {},
  });
  assert.deepEqual(
    ctor.products,
    calc.products.map((line) => line.replace('calc', 'constructor')),
  );
  assert.equal(ctor.next, calc.next.replace('calc', 'constructor'));
  assert.deepEqual(assignSessions(['constructor'], [], {}), { constructor: [] });
  assert.equal(openBranchNext(['constructor'], {}), openBranchNext(['calc'], {}).replace('calc', 'constructor'));
  assert.equal(openBranchNext(['constructor'], {}), '/work-planner constructor');
});

const FIX = { name: 'fix', product: 'calc', route: 'defect', focus: 'drops rows' };

test('reliefState is pending only when nothing holds the Relief for main', () => {
  assert.deepEqual(reliefState({ heldAt: null, branch: 'notes' }), { state: 'pending', until: 'notes' });
  assert.deepEqual(reliefState({ heldAt: 'abc', branch: 'main' }), { state: 'active' });
  assert.deepEqual(reliefState({ heldAt: 'tip', branch: 'main' }), { state: 'active' });
});

test('reliefStatus gives the needs session line with its suffixes and the bug command', () => {
  assert.deepEqual(reliefStatus({ relief: FIX, spec: null, plan: undefined }), {
    line: '- calc: needs session (new Product)',
    next: '/work-planner calc bug: drops rows',
  });
  assert.equal(
    reliefStatus({ relief: FIX, spec: '# spec', plan: { next: 'plan P03' } }).line,
    '- calc: needs session (Next: plan P03)',
  );
});

const shown = (state, over = {}) => ({
  ...FIX,
  state,
  until: 'notes',
  line: '- calc: needs session',
  next: '/work-planner calc bug: drops rows',
  ...over,
});
const LIVE = { active: 'export', products: ['- calc: needs plan'], queued: [], next: '/work-planner calc' };

test('renderStatus pauses the Feature for an active Relief and not for a pending one', () => {
  assert.deepEqual(renderStatus({ branch: 'main', open: 1, parked: [], live: LIVE, relief: shown('active') }), [
    'Feature Queue: main',
    'Relief: fix on calc (defect) - active',
    '- calc: needs session',
    'Paused: export',
    '- calc: needs plan',
    'Next: /work-planner calc bug: drops rows',
  ]);
  assert.deepEqual(renderStatus({ branch: 'notes', open: 1, parked: [], live: LIVE, relief: shown('pending') }), [
    'Feature Queue: notes',
    'Relief: fix on calc (defect) - pending until notes lands on main',
    'Active: export',
    '- calc: needs plan',
    'Next: /work-planner calc',
  ]);
});

test('renderStatus with only a Relief is not empty, and Next follows blocked, the branch, then the Relief', () => {
  assert.deepEqual(renderStatus({ branch: 'notes', open: 0, parked: [], relief: shown('pending') }), [
    'Feature Queue: notes',
    'Relief: fix on calc (defect) - pending until notes lands on main',
    'Next: none - Relief fix waits until notes lands on main.',
  ]);
  const active = { branch: 'main', open: 0, parked: [], relief: shown('active') };
  assert.equal(renderStatus(active).at(-1), 'Next: /work-planner calc bug: drops rows');
  assert.equal(renderStatus({ ...active, next: '/pull-work calc' }).at(-1), 'Next: /pull-work calc');
  assert.equal(renderStatus({ ...active, next: '/pull-work calc', blocked: 'x.' }).at(-1), 'Next: none - x.');
});

test('completedPhases lists the completed rows of the Phases table only', () => {
  const plan =
    '# p\n\n## Phases\n\n| # | Phase | Status |\n|---|---|---|\n| P01 | a | completed |\n| P02 | b | gating |\n| P03 | c | completed |\n\n## Other\n| P04 | d | completed |\n';
  assert.deepEqual(completedPhases(plan), ['P01', 'P03']);
  assert.deepEqual(completedPhases(plan.replace(/\n/g, '\r\n')), ['P01', 'P03']);
  assert.deepEqual(completedPhases('# p\n'), []);
  assert.deepEqual(completedPhases(null), []);
});

const MAIN_LINE = ['c3', 'c2', 'c1'];

test('reliefState waits for the first branch cut before main held the Relief', () => {
  const state = (cuts, heldAt = 'c2') => reliefState({ heldAt, branch: 'main', mainLine: MAIN_LINE, cuts });
  assert.deepEqual(
    state([
      { name: 'a', cut: 'c2' },
      { name: 'b', cut: 'c3' },
    ]),
    { state: 'active' },
  );
  assert.deepEqual(
    state([
      { name: 'a', cut: 'c3' },
      { name: 'b', cut: 'c1' },
      { name: 'c', cut: 'c1' },
    ]),
    { state: 'pending', until: 'b' },
  );
  assert.deepEqual(state([{ name: 'a', cut: null }]), { state: 'pending', until: 'a' });
  assert.deepEqual(state([{ name: 'a', cut: 'c1' }], 'tip'), { state: 'active' });
  assert.deepEqual(state([{ name: 'a', cut: 'c3' }], null), { state: 'pending', until: 'main' });
});

test('leadingBranch follows the active Relief, else the first open Feature, else the first name', () => {
  const branches = [
    { name: 'a', products: ['aaa'] },
    { name: 'b', products: ['calc'] },
    { name: 'c', products: ['report'] },
  ];
  const lead = (held, feature, cut = 'c3') =>
    leadingBranch({ branches, held, feature, mainLine: MAIN_LINE, cuts: [{ name: 'a', cut }] }).name;
  const held = { relief: FIX, heldAt: 'c2' };
  assert.equal(lead(held, { products: ['report'] }), 'b');
  assert.equal(lead(held, { products: ['report'] }, 'c1'), 'c');
  assert.equal(lead(null, { products: ['report'] }), 'c');
  assert.equal(lead(null, undefined), 'a');
  assert.equal(lead(null, { products: ['other'] }), 'a');
});

test('reliefStatus gives the command of the stage that the Relief Sessions reach', () => {
  const file = 'context-2026-12-21-0900.md';
  const run = (relief, sessionStatus, spec = null, landed = []) =>
    reliefStatus({ relief, sessions: { [file]: `- Status: ${sessionStatus}\n` }, owned: [file], landed, spec }).next;
  const change = { ...FIX, route: 'change' };
  const brain = '/brain-storm drops rows - Relief fix, Product: calc, one Phase only';
  assert.equal(reliefStatus({ relief: change }).next, brain);
  assert.equal(
    run(change, 'draft'),
    `/brain-storm finish the draft .workflow/sessions/${file} - Relief fix, Product: calc, one Phase only`,
  );
  assert.equal(run(FIX, 'final'), '/behavior-spec calc');
  assert.equal(run(change, 'final', `## Sources\n- ${file}\n`), '/work-planner calc');
  assert.equal(run(change, 'final', null, ['calc']), brain);
});

test('leadingBranch picks a branch that changes any Product of the current Entry, not only all of them', () => {
  const branches = [
    { name: 'a', products: ['other'] },
    { name: 'b', products: ['calc', 'extra'] },
  ];
  const picked = leadingBranch({ branches, held: null, feature: { products: ['calc'] }, mainLine: [], cuts: [] });
  assert.equal(picked.name, 'b');
});
