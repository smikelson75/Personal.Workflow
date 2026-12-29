import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DROPPED,
  FOLLOW_UP,
  formatAudit,
  parseCards,
  REVIEW,
  SCOPE,
  SIBLING,
} from '../../core/skills/pull-work/scripts/landing-audit-core.mjs';

const card = (id, title, body = '') => ({ id, title, body });
const review = (order, counts = {}, kind = 'sweep') => ({
  type: 'review',
  kind,
  contract: 0,
  trust: 0,
  sibling: 0,
  fix: 0,
  dropped: 0,
  ...counts,
  order,
});
const phase = (id, records = [], cards = []) => ({ id, records, cards });
const product = (slug, phases, testsLocked = 'abc1234def') => ({ slug, testsLocked, phases });
const one = (phases, testsLocked) => formatAudit({ multi: false, products: [product('calc', phases, testsLocked)] });

test('a Card runs from its heading to the next second-level heading', () => {
  assert.deepEqual(parseCards('intro\r\n## S01 - Totals\r\nfirst\r\n### Sub\r\n## Notes\r\nlost\r\n## S02 - Sums'), [
    { id: 'S01', title: 'Totals', body: 'first\n### Sub\n' },
    { id: 'S02', title: 'Sums', body: '' },
  ]);
});

test('no audited Product gives no lines', () => {
  assert.deepEqual(formatAudit({ multi: false, products: [] }), []);
});

test('the Oracle ref is main without a Tests locked value', () => {
  assert.equal(one([phase('P01', [review(0)])], null).at(-1), 'Oracle: unchanged since main');
});

test('the Oracle ref lists every Product in multi form', () => {
  const lines = formatAudit({
    multi: true,
    products: [product('calc', [phase('P01')], '`abc1234def`'), product('ledger', [phase('P02')], null)],
  });
  assert.deepEqual(lines, [
    'Landing Audit:',
    'Review: calc P01: not recorded',
    'Review: ledger P02: not recorded',
    'Fixes: none',
    'Oracle: unchanged since calc abc1234, ledger main',
  ]);
});

const smallProduct = (slug, phases) => ({ ...product(slug, phases, null), smallLane: true });

test('a single small-lane Product names no lock ref', () => {
  const lines = formatAudit({ multi: false, products: [smallProduct('calc', [phase('P01', [review(0)])])] });
  assert.equal(lines.at(-1), 'Oracle: unchanged, no lock (small lane)');
});

test('a small-lane Product in a mixed multi list reads "no lock" beside a locked one', () => {
  const lines = formatAudit({
    multi: true,
    products: [product('calc', [phase('P04')]), smallProduct('ledger', [phase('P02')])],
  });
  assert.equal(lines.at(-1), 'Oracle: unchanged since calc abc1234, ledger no lock (small lane)');
});

test('several small-lane Products each read "no lock"', () => {
  const lines = formatAudit({
    multi: true,
    products: [smallProduct('calc', [phase('P01')]), smallProduct('ledger', [phase('P02')])],
  });
  assert.equal(lines.at(-1), 'Oracle: unchanged since calc no lock (small lane), ledger no lock (small lane)');
});

test('a small-lane Product with an Oracle edit Card keeps the edit form', () => {
  const cards = [card('S01', 'Repair fixtures for S03', '- **Verdict:** approve')];
  const lines = formatAudit({ multi: false, products: [smallProduct('calc', [phase('P01', [], cards)])] });
  assert.deepEqual(lines.slice(-2), [
    'Oracle: 1 autonomous edits, test-reviewer approve 1/1',
    '- S01: fixture repair - approve',
  ]);
});

test('a clean re-review round is counted, not reported as clean', () => {
  const lines = one([phase('P01', [review(0), review(1, {}, 'merge')])]);
  assert.equal(
    lines[1],
    'Review: P01: 0 findings (0 contract, 0 trust, 0 sibling) -> 0 fix Cards, 0 dropped, 1 re-review rounds',
  );
});

test('dropped findings keep commit order across Products and carry the slug', () => {
  const dropped = (order, text) => ({ type: 'dropped', text, order });
  const lines = formatAudit({
    multi: true,
    products: [
      product('calc', [phase('P01', [review(1, { dropped: 1 }), dropped(3, 'a.mjs:1 - late')])]),
      product('ledger', [phase('P02', [review(0, { dropped: 1 }), dropped(2, 'b.mjs:2 - early')])]),
    ],
  });
  assert.deepEqual(lines.slice(2, 4), ['- ledger dropped b.mjs:2 - early', '- calc dropped a.mjs:1 - late']);
});

test('a sibling sweep counts once per fix Card and only for fix Cards', () => {
  const sibling = (order, id) => ({ type: 'sibling', card: id, order });
  const lines = one([
    phase(
      'P01',
      [sibling(0, 'S02'), sibling(1, 'S02'), sibling(2, 'S01'), sibling(3, 'S09')],
      [
        card('S01', 'Totals'),
        card('S02', 'Review round 2 fix: off by one', '- **Files:** edit `a`; delete `b`; create `c`'),
      ],
    ),
  ]);
  assert.deepEqual(lines.slice(2, 4), [
    'Fixes: 1 fix Cards (S02), 1 sibling sweeps, 0 senior retries',
    '- S02: off by one (2 files)',
  ]);
});

test('an Oracle edit Card takes its last verdict, or none', () => {
  const lines = one([
    phase(
      'P01',
      [],
      [
        card('S01', 'Repair fixtures for S03', '- **Verdict:** reject\n- **Verdict:** approve'),
        card('S02', 'Regression cases for S03', '- **Verdict:** maybe'),
      ],
    ),
  ]);
  assert.deepEqual(lines.slice(-3), [
    'Oracle: 2 autonomous edits, test-reviewer approve 1/2',
    '- S01: fixture repair - approve',
    '- S02: regression case - none',
  ]);
});

const dropped = (order, text) => ({ type: 'dropped', text, order });
const swept = (order, id) => ({ type: 'sibling', card: id, order });

test('findings sum over every recorded Phase and only unrecorded Phases are listed as such', () => {
  const lines = one([
    phase('P01', [
      review(0, { contract: 3, trust: 2, sibling: 1, fix: 2, dropped: 1 }),
      dropped(1, 'a.mjs:1 - holds'),
      review(2, {}, 'merge'),
    ]),
    phase('P02', [review(3, {}, 'refix')]),
    phase('P03', [swept(4, 'S01')]),
  ]);
  assert.deepEqual(lines.slice(1, 4), [
    'Review: P01, P02: 6 findings (3 contract, 2 trust, 1 sibling) -> 2 fix Cards, 1 dropped, 2 re-review rounds',
    '- dropped a.mjs:1 - holds',
    'Review: P03: not recorded',
  ]);
});

test('clean sweeps of several Phases share one clean line', () => {
  const lines = one([phase('P01', [review(0)]), phase('P02', [review(1)])]);
  assert.deepEqual(lines, [
    'Landing Audit:',
    'Review: P01, P02: clean (3 lenses, 0 findings)',
    'Fixes: none',
    'Oracle: unchanged since abc1234',
  ]);
});

test('only Review fix Cards and Retry lines at the start of a line are counted as fixes', () => {
  const lines = one([
    phase(
      'P01',
      [swept(0, 'S02'), swept(1, 'S03')],
      [
        card('S01', 'Totals', '- **Retry 10:** flaky temp path\n> - **Retry 2:** quoted'),
        card(
          'S02',
          'Review round 12 fix: off by one',
          '> - **Files:** edit `quoted`\n- **Files:** edit `a`; create `b`; delete old edit notes',
        ),
        card('S03', 'Review round 1 fix: empty input'),
        card('S04', 'Undo Review round 1 fix: not a fix Card'),
      ],
    ),
  ]);
  assert.deepEqual(lines.slice(2), [
    'Fixes: 2 fix Cards (S02, S03), 2 sibling sweeps, 1 senior retries',
    '- S02: off by one (2 files)',
    '- S03: empty input (0 files)',
    '- S01: senior retry 10 - flaky temp path',
    'Oracle: unchanged since abc1234',
  ]);
});

test('a Late Fix round title is a fix Card and its name is the text after the colon', () => {
  const lines = one([
    phase(
      'P01',
      [],
      [
        card('S01', 'Late Fix round 2: guard dropped', '- **Files:** edit `a`; edit `b`'),
        card('S02', 'Late Fix round 2 guard dropped'),
        card('S03', 'Stop the Late Fix round 1: not a fix Card'),
      ],
    ),
  ]);
  assert.deepEqual(lines.slice(2), [
    'Fixes: 1 fix Cards (S01), 0 sibling sweeps, 0 senior retries',
    '- S01: guard dropped (2 files)',
    'Oracle: unchanged since abc1234',
  ]);
});

test('retries without a fix Card are reported without a Card list', () => {
  const lines = one([phase('P01', [], [card('S01', 'Totals', '- **Retry 1:** flaky temp path')])]);
  assert.deepEqual(lines.slice(2, 4), [
    'Fixes: 0 fix Cards, 0 sibling sweeps, 1 senior retries',
    '- S01: senior retry 1 - flaky temp path',
  ]);
});

test('a Files or Retry line broken by a line separator is not read', () => {
  const lines = one([
    phase(
      'P01',
      [],
      [card('S01', 'Review round 1 fix: a', '- **Files:** edit x y'), card('S02', 'Totals', '- **Retry 1:** a b')],
    ),
  ]);
  assert.deepEqual(lines.slice(2), [
    'Fixes: 1 fix Cards (S01), 0 sibling sweeps, 0 senior retries',
    '- S01: a (0 files)',
    'Oracle: unchanged since abc1234',
  ]);
});

test('a Review fix title broken by a line break is not a fix Card', () => {
  const lines = one([phase('P01', [], [card('S01', 'Review round 1 fix: a\nb')])]);
  assert.equal(lines[2], 'Fixes: none');
});

test('only an exact Verdict line counts, and approvals are counted', () => {
  const lines = one([
    phase(
      'P01',
      [],
      [
        card(
          'S01',
          'Repair fixtures for S04',
          '- **Verdict:** approve\n> - **Verdict:** reject\n- **Verdict:** reject pending',
        ),
        card('S02', 'Repair fixtures for S05', '- **Verdict:** approve'),
        card('S03', 'Regression cases for S05', '- **Verdict:** reject'),
        card('S04', 'Totals'),
      ],
    ),
  ]);
  assert.deepEqual(lines.slice(-4), [
    'Oracle: 3 autonomous edits, test-reviewer approve 2/3',
    '- S01: fixture repair - approve',
    '- S02: fixture repair - approve',
    '- S03: regression case - reject',
  ]);
});

test('parseCards reads LF text and only a heading that starts with its Card number', () => {
  assert.deepEqual(parseCards('## S01 - Totals\nfirst\n## Notes on ## S02 - quoted\nlost'), [
    { id: 'S01', title: 'Totals', body: 'first\n' },
  ]);
});

test('parseCards never returns part of a heading as a title', () => {
  for (const mark of ['\u2028', '\u2029', '\r']) {
    assert.ok(parseCards(`## S01 - head${mark}tail`).every((found) => found.title.includes('tail')));
  }
});

test('SCOPE reads the scope of a conventional commit subject only from its start', () => {
  assert.equal(SCOPE.exec('feat(calc-repl): add')[1], 'calc-repl');
  assert.equal(SCOPE.exec('fix(calc)!: drop')[1], 'calc');
  assert.equal(SCOPE.exec('Revert "feat(calc): add"'), null);
});

const REVIEW_LINE = 'Audit-Review: P12 refix contract=10 trust=11 sibling=12 fix=13 dropped=14';
const DROPPED_LINE = 'Audit-Dropped: P12 lib/a.mjs:34 - holds as written';
const SIBLING_LINE = 'Audit-Sibling: P12 S34';

test('the audit trailers read multi-digit numbers and whole texts', () => {
  assert.deepEqual(REVIEW.exec(REVIEW_LINE).slice(1), ['P12', 'refix', '10', '11', '12', '13', '14']);
  assert.deepEqual(DROPPED.exec(DROPPED_LINE).slice(1), ['P12', 'lib/a.mjs:34 - holds as written']);
  assert.deepEqual(SIBLING.exec(SIBLING_LINE).slice(1), ['P12', 'S34']);
});

test('an audit trailer must be the whole line', () => {
  for (const [pattern, text] of [
    [REVIEW, REVIEW_LINE],
    [DROPPED, DROPPED_LINE],
    [SIBLING, SIBLING_LINE],
  ]) {
    assert.equal(pattern.exec(`> ${text}`), null);
  }
  assert.equal(REVIEW.exec(`${REVIEW_LINE} more`), null);
  assert.equal(SIBLING.exec(`${SIBLING_LINE} more`), null);
});

test('a dropped trailer never yields part of its text', () => {
  for (const mark of ['\u2028', '\u2029', '\r']) {
    const found = DROPPED.exec(`${DROPPED_LINE}${mark}tail`);
    assert.ok(found === null || found[2].endsWith('tail'));
  }
});

test('a Late Fix of a two-digit round counts as a fix, and only a sibling record counts as a sweep', () => {
  const records = [{ type: 'dropped', card: 'S02', text: 'x', order: 0 }];
  const lines = one([phase('P01', records, [card('S02', 'Late Fix round 12: totals')])]);
  assert.ok(lines.includes('Fixes: 1 fix Cards (S02), 0 sibling sweeps, 0 senior retries'), lines.join('\n'));
});

const followUp = (order, path, line, defect, owner) => ({ type: 'follow-up', path, line, defect, owner, order });

test('a follow-up keeps the place of its first record and the line and owner of its last', () => {
  const lines = one([
    phase('P01', [followUp(0, 'a.mjs', '41', 'quoting', 'ledger'), followUp(1, 'b.mjs', '2', 'timeout', 'none')]),
    phase('P02', [followUp(2, 'a.mjs', '44', 'quoting', 'tax')]),
  ]);
  assert.deepEqual(lines.slice(-3), [
    'Follow-ups: 2',
    '- a.mjs:44 - quoting - owner: tax',
    '- b.mjs:2 - timeout - owner: none',
  ]);
});

test('follow-ups of several Products name their Product and count per Product', () => {
  const lines = formatAudit({
    multi: true,
    products: [
      product('calc', [phase('P01', [followUp(0, 'a.mjs', '1', 'quoting', 'ledger')])]),
      product('ledger', [phase('P02', [followUp(1, 'a.mjs', '1', 'quoting', 'calc')])]),
    ],
  });
  assert.deepEqual(lines.slice(-3), [
    'Follow-ups: 2',
    '- calc a.mjs:1 - quoting - owner: ledger',
    '- ledger a.mjs:1 - quoting - owner: calc',
  ]);
});

test('no follow-up records give no Follow-ups line', () => {
  assert.ok(!one([phase('P01', [review(0)])]).some((line) => line.includes('Follow-ups')));
});

test('FOLLOW_UP reads a spaced path and a dashed defect class up to the last owner', () => {
  const found = FOLLOW_UP.exec('Audit-Follow-up: P04 src/my file.mjs:7 - quoting - no escape - owner: ledger, tax');
  assert.deepEqual(found.slice(1), ['P04', 'src/my file.mjs', '7', 'quoting - no escape', 'ledger, tax']);
  assert.equal(FOLLOW_UP.exec('Audit-Follow-up: P04 a.mjs:9 - quoting - owner: '), null);
});

test('a follow-up trailer is the whole line, with a multi-digit line and any number of owners', () => {
  const trailer = 'Audit-Follow-up: P04 a.mjs:41 - quoting - owner: ';
  for (const owner of ['none', 'unknown', 'ledger', 'ledger, tax, calc']) {
    assert.deepEqual(FOLLOW_UP.exec(`${trailer}${owner}`)?.slice(3), ['41', 'quoting', owner], owner);
  }
  assert.equal(FOLLOW_UP.exec(`> ${trailer}ledger`), null);
  assert.equal(FOLLOW_UP.exec(`${trailer}ledger and more`), null);
});

test('follow-ups take commit order, and other records are not follow-ups', () => {
  const lines = one([
    phase('P01', [
      followUp(3, 'a.mjs', '44', 'quoting', 'tax'),
      review(2),
      followUp(1, 'b.mjs', '2', 'timeout', 'none'),
      followUp(0, 'a.mjs', '41', 'quoting', 'ledger'),
    ]),
  ]);
  assert.deepEqual(lines.slice(-3), [
    'Follow-ups: 2',
    '- a.mjs:44 - quoting - owner: tax',
    '- b.mjs:2 - timeout - owner: none',
  ]);
});

const callBody = (...entries) =>
  ['- **Changed calls:**', ...entries.map((entry) => `  - ${entry}`), '- **Verdict:** approve', ''].join('\n');

test('an approved call Card is an edit and its changed call lists before Follow-ups', () => {
  const body = callBody('src/total.mjs: total(items) -> total({ items })');
  const lines = one([phase('P01', [], [card('S01', 'Changed calls for S04', body)])]);
  assert.deepEqual(lines.slice(-4), [
    'Oracle: 1 autonomous edits, test-reviewer approve 1/1',
    '- S01: changed call - approve',
    'Changed calls: 1',
    '- S04: src/total.mjs: total(items) -> total({ items })',
  ]);
});

test('a rejected call Card lists no changed call', () => {
  const body = callBody('src/total.mjs: total(items) -> total({ items })').replace('approve', 'reject');
  const lines = one([phase('P01', [], [card('S01', 'Changed calls for S04', body)])]);
  assert.ok(!lines.some((line) => line.startsWith('Changed calls:')), lines.join('\n'));
});

test('a changed call that undoes an earlier change joins its line and keeps the served Card', () => {
  const first = callBody('src/total.mjs: total(items) -> total({ items })');
  const second = callBody('src/total.mjs: total({ items }) -> total({ items, currency })');
  const lines = one([
    phase('P01', [], [card('S01', 'Changed calls for S04', first), card('S02', 'Changed calls for S06', second)]),
  ]);
  assert.deepEqual(lines.slice(-2), [
    'Changed calls: 1',
    '- S04: src/total.mjs: total(items) -> total({ items, currency })',
  ]);
});

test('a Claim fix Card names no Review only on its own line', () => {
  const lines = one([
    phase(
      'P01',
      [],
      [
        card('S07', 'Review round 1 fix: unquoted path', '- **Files:** edit `a`'),
        card('S09', 'Claim fix: negative length', '- **Files:** edit `a`'),
      ],
    ),
  ]);
  assert.ok(lines.includes('Fixes: 2 fix Cards (S07, S09), 0 sibling sweeps, 0 senior retries'), lines.join('\n'));
  assert.ok(lines.includes('- S07: unquoted path (1 files)'), lines.join('\n'));
  assert.ok(lines.includes('- S09: negative length (1 files), no Review'), lines.join('\n'));
});

test('changed calls of several Products start with their Product', () => {
  const lines = formatAudit({
    multi: true,
    products: [
      product('calc', [
        phase('P01', [], [card('S01', 'Changed calls for S04', callBody('src/t.mjs: a(x) -> a(x, y)'))]),
      ]),
      product('ledger', [phase('P02')]),
    ],
  });
  assert.ok(lines.includes('- calc S04: src/t.mjs: a(x) -> a(x, y)'), lines.join('\n'));
});

test('changed calls join only with the same Product, the same path, and the shape left before', () => {
  const served = (id, entry) => card(id, 'Changed calls for S04', callBody(entry));
  const calc = [
    served('S01', 'src/a.mjs: a(x) -> b(x)'),
    served('S02', 'src/b.mjs: b(x) -> c(x)'),
    served('S03', 'src/a.mjs: d(x) -> e(x)'),
  ];
  const lines = formatAudit({
    multi: true,
    products: [
      product('calc', [phase('P01', [], calc)]),
      product('ledger', [phase('P02', [], [served('S05', 'src/a.mjs: b(x) -> f(x)')])]),
    ],
  });
  assert.ok(lines.includes('Changed calls: 4'), lines.join('\n'));
});
