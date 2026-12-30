import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardFields,
  cardLines,
  checkProblems,
  checkedText,
  allDepends,
  headerCheck,
  headerLine,
  isDue,
  mergeState,
  namedPaths,
  oldLintProblems,
  plannedCards,
  readReport,
  readState,
  sweepProblems,
} from '../../core/skills/work-planner/scripts/card-review-core.mjs';

const phase = [
  '# P01',
  '## S01 - One',
  '- **Goal:** Do it.  ',
  '- **Files:** create `a/b.mjs`, `c.mjs`',
  '- **Patterns:** `x/y.mjs:3 - header`',
  '- **Decisions:**',
  '  - Print "total" once.',
  '- **Do not:** nothing',
  '## S02 - Two',
  '- **Goal:** Other.',
].join('\n');

const spec = ['Note 1.', 'An empty cart totals 0.', 'Print "total" - then stop.'];
const linesOf = (s) => {
  if (s.card) return phase.split('\n');
  if (s.spec) return spec;
  return s.path === 'f.md' ? ['Rule x.'] : null;
};
const read = (text, ids = ['S01']) => readReport(text, { ids, linesOf, specPath: 'SPEC' });

test('cardFields reads the fields and returns null for a missing Card', () => {
  const f = cardFields(phase, 'S01');
  assert.equal(f.Goal, '- **Goal:** Do it.');
  assert.match(f.Decisions, /Print "total" once\./);
  assert.equal(cardFields(phase, 'S09'), null);
  assert.equal(typeof checkedText(f), 'string');
});

test('namedPaths lists Files spans and Patterns paths', () => {
  assert.deepEqual(namedPaths(cardFields(phase, 'S01')), ['a/b.mjs', 'c.mjs', 'x/y.mjs']);
});

test('readReport fixes a line number and keeps quotes with dashes', () => {
  const line =
    'Fault: S01 Decisions - card: "Print "total" once." - spec: R2 line 1 "Print "total" - then stop." - never stops';
  const res = read(`Checked: S01\n${line}`);
  assert.equal(res.ok, true);
  assert.equal(res.findings[0], line.replace('line 1', 'line 3'));
});

test('readReport refuses unusable reports', () => {
  assert.deepEqual(read('Faults: none'), { ok: false, cause: 'no Checked: line' });
  assert.equal(read('Checked: S01').cause, 'no finding and no Faults: none');
  assert.equal(read('Checked: S01', ['S01', 'S02']).cause, 'Checked: does not name S02');
  const bad = 'Fault: S01 Decisions - card: "Print "total" once." - file: gone.md:1 "Old." - why';
  assert.equal(read(`Checked: S01\n${bad}`).cause, 'quote not in gone.md: "Old."');
  assert.match(read('Checked: S01\nFault: S01 Tier - card: "a" - spec: R line 1 "b" - c').cause, /^cannot read /);
});

test('readReport ignores a Card that was not given', () => {
  const res = read('Checked: S01\nFault: S07 Goal - card: "x" - spec: R line 1 "y" - z');
  assert.deepEqual(res, { ok: true, findings: [], ignored: ['Ignored: S07 was not given'] });
});

test('mergeState replaces given Cards and drops their old findings', () => {
  const state = {
    version: 1,
    cards: { S01: { text: 'a' }, S02: { text: 'b' } },
    findings: ['Fault: S01 Goal - x', 'Fault: S02 Goal - y'],
  };
  const next = mergeState(state, { ids: ['S01'], cards: { S01: { text: 'c' } }, findings: ['Fault: S01 Goal - z'] });
  assert.deepEqual(next.cards, { S01: { text: 'c' }, S02: { text: 'b' } });
  assert.deepEqual(next.findings, ['Fault: S02 Goal - y', 'Fault: S01 Goal - z']);
});

test('readState reads bad state as empty', () => {
  const empty = { version: 1, cards: {}, findings: [] };
  assert.deepEqual(readState(''), empty);
  assert.deepEqual(readState('{"version":2}'), empty);
});

test('plannedCards reads planned rows in order and null with no table', () => {
  const plan =
    '## P02 slices\n\n| # | Slice | Status |\n|---|---|---|\n| S01 | a | planned |\n| S02 | b | ready |\n| S03 | c | planned |\n\n## P03 slices\n| S09 | z | planned |\n';
  assert.deepEqual(plannedCards(plan, 'P02'), ['S01', 'S03']);
  assert.equal(plannedCards(plan, 'P05'), null);
});

test('isDue compares text, spec, files, and the set of paths', () => {
  const now = { text: 't', spec: 's', files: { a: 'h', b: null } };
  assert.equal(isDue(undefined, now), true);
  assert.equal(isDue({ text: 't', spec: 's', files: { a: 'h', b: null } }, now), false);
  assert.equal(isDue({ text: 'x', spec: 's', files: { a: 'h', b: null } }, now), true);
  assert.equal(isDue({ text: 't', spec: 'x', files: { a: 'h', b: null } }, now), true);
  assert.equal(isDue({ text: 't', spec: 's', files: { a: 'g', b: null } }, now), true);
  assert.equal(isDue({ text: 't', spec: 's', files: { a: 'h' } }, now), true);
});

test('headerCheck reads the Card Check line and its sub-bullets', () => {
  const text = '# P\n- **Card Check:** 1 checked\n  - S01: x\n  - S02: y\n- **Gate:**\n  - z\n## S01 - One\n';
  assert.deepEqual(headerCheck(text), { line: '- **Card Check:** 1 checked', subs: ['S01: x', 'S02: y'] });
  assert.equal(headerCheck('# P\n## S01 - One\n- **Card Check:** no\n'), null);
});

const sweepPhase = (sub) =>
  [
    '# P01',
    '- **Planning sweeps:**',
    ...sub,
    '- **Gate:**',
    '## S01 - One',
    '- **Kind:** build',
    '- **Files:** edit `a.md`',
  ].join('\n');
const WHOLE = ['  - Locked tests: none', '  - Sibling rules: none', '  - Path case: none'];

test('sweepProblems reads whole, missing, misplaced, and unreadable sweeps', () => {
  assert.deepEqual(sweepProblems(sweepPhase(WHOLE)), []);
  assert.deepEqual(sweepProblems(sweepPhase(WHOLE.slice(0, 2))), ['Planning sweeps: Path case: is missing or empty']);
  assert.deepEqual(sweepProblems(sweepPhase([WHOLE[1], WHOLE[0], WHOLE[2]])), [
    'Planning sweeps: sub-bullets must be Locked tests, Sibling rules, Path case',
  ]);
  assert.deepEqual(sweepProblems(sweepPhase([WHOLE[0], '  - Sibling rules: a.md:3 - S01', WHOLE[2]])), []);
  assert.deepEqual(sweepProblems(sweepPhase([WHOLE[0], '  - Sibling rules: b.md:3 - S01', '  - Path case: S09'])), [
    'Planning sweeps: S01 does not list b.md in Files',
    'Planning sweeps: no Card S09',
  ]);
  assert.equal(sweepProblems('# P01\n').length, 3);
});

test('checkProblems reads the line, sub-bullets, and unchecked Cards', () => {
  const text = (...l) => ['# P01', ...l, '## S01 - One'].join('\n');
  const args = { presented: ['S01'], unchecked: [], lineAt: (p, n) => (p === 'f.md' && n === 2 ? 'a b c' : null) };
  const ok = '- **Card Check:** 1 Cards checked (S01); 0 faults fixed (none); 0 unresolved';
  assert.deepEqual(checkProblems(text(ok), args), []);
  assert.deepEqual(checkProblems(text(), args), ['Card Check: line is missing']);
  assert.deepEqual(checkProblems(text('- **Card Check:** x'), args), ['Card Check: cannot read the line']);
  assert.deepEqual(checkProblems(text(ok), { ...args, unchecked: ['S01'] }), [
    'Card Check: S01 has no saved check of its current text',
  ]);
  assert.deepEqual(checkProblems(text(ok.replace('0 faults fixed (none)', '0 faults fixed (S01)')), args), [
    'Card Check: 0 faults fixed goes with (none) and only with it',
  ]);
  const one = ok.replace('0 unresolved', '1 unresolved');
  assert.deepEqual(checkProblems(text(one, '  - S01: contradiction - f.md:2 "a b" vs f.md:2 "c"'), args), []);
  assert.deepEqual(checkProblems(text(one, '  - S01: contradiction - f.md:2 "a b" vs f.md:3 "c"'), args), [
    'Card Check: quote not at f.md:3',
  ]);
  assert.deepEqual(checkProblems(text(one, '  - S01: nope'), args), ['Card Check: cannot read sub-bullet S01: nope']);
});

// ---- Round 1 survivors ----

const SPEC2 = ['x beta', 'gamma', 'An empty cart totals 0.', 'Note 1.', 'Rule', 'Rule again.'];
const FILES = { 'dir/f.md': ['Rule x.', 'Rule y.'], 'g.md': ['Gee.'] };
const lo = (calls) => (s) => {
  if (calls) calls.push(s);
  if (s.card)
    return { S01: ['Do it.', 'Other S01.', 'alpha" - spec: R line 1 "beta'], S02: ['Two text.'] }[s.card] ?? null;
  if (s.spec) return SPEC2;
  if (s.path) return FILES[s.path] ?? null;
  return null;
};
const rd = (text, o = {}) => readReport(text, { ids: ['S01'], linesOf: lo(), specPath: 'SPEC', ...o });
const bad = (cause) => ({ ok: false, cause });

test('cardFields splits every field, stops at stray bullets, and flushes the last field', () => {
  const text = [
    '# P',
    '## S01 - One',
    '- **Kind:** build',
    'stray after kind',
    '- **Goal:** g1',
    '  more goal  ',
    '  - **Do not:** nested',
    '- **Bold** not a field',
    'orphan',
    '- **Scenarios:** sc',
    '- **Restores:** rs',
    '- **Tier:** t',
    '- **Files:** f',
    '- **Patterns:** p',
    '- **Decisions:** d',
    '- **Do not:** dn',
    '## S02 - Two',
    '- **Goal:** only',
  ].join('\n');
  const f = cardFields(text, 'S01');
  assert.deepEqual(Object.keys(f), [
    'Goal',
    'Scenarios',
    'Restores',
    'Files',
    'Patterns',
    'Decisions',
    'Public functions',
    'Do not',
  ]);
  assert.deepEqual(f, {
    Goal: '- **Goal:** g1\n  more goal\n  - **Do not:** nested',
    Scenarios: '- **Scenarios:** sc',
    Restores: '- **Restores:** rs',
    Files: '- **Files:** f',
    Patterns: '- **Patterns:** p',
    Decisions: '- **Decisions:** d',
    'Public functions': '',
    'Do not': '- **Do not:** dn',
  });
  assert.deepEqual(cardFields(text, 'S02'), {
    Goal: '- **Goal:** only',
    Scenarios: '',
    Restores: '',
    Files: '',
    Patterns: '',
    Decisions: '',
    'Public functions': '',
    'Do not': '',
  });
  assert.equal(cardFields(phase, 'S02').Goal, '- **Goal:** Other.');
});

test('checkedText joins every field name and text', () => {
  assert.equal(
    checkedText({ Goal: 'g' }),
    'Goal\ng\nScenarios\n\nRestores\n\nFiles\n\nPatterns\n\nDecisions\n\nDo not\n',
  );
});

test('checkedText leaves Public functions out of a Card without the field', () => {
  const without = 'Goal\n- **Goal:** g\nScenarios\n\nRestores\n\nFiles\n\nPatterns\n\nDecisions\n\nDo not\n';
  assert.equal(checkedText(cardFields('## S01 - One\n- **Goal:** g', 'S01')), without);
  const listed = cardFields('## S01 - One\n- **Public functions:**\n  - a.mjs: f() -> n - used by b.mjs', 'S01');
  assert.match(
    checkedText(listed),
    /\nDecisions\n\nPublic functions\n- \*\*Public functions:\*\*\n {2}- a\.mjs: f\(\) -> n - used by b\.mjs\nDo not\n$/,
  );
});

test('cardLines drops one trailing carriage return per line only', () => {
  assert.deepEqual(cardLines('# P\r\n## S01 - a\r\nx\rb\r\n## S02 - b\r\n', 'S01'), ['## S01 - a', 'x\rb']);
});

test('namedPaths trims, dedupes, and reads the path of each Patterns span', () => {
  const fields = {
    Files: '- **Files:** edit `a.md`, ` b.md `, `a.md`, ` `',
    Patterns: '- **Patterns:** `a.md:3 - h`, `see c.md:4`, ` d.md header `, `e.md`, `f.md:12`',
  };
  assert.deepEqual(namedPaths(fields), ['a.md', 'b.md', 'see', 'd.md', 'e.md', 'f.md']);
  assert.deepEqual(namedPaths(cardFields('## S01 - One\n', 'S01')), []);
});

test('readReport reads each field name and fixes the line number', () => {
  const names = ['Goal', 'Scenarios', 'Restores', 'Files', 'Patterns', 'Decisions', 'Public functions', 'Do not'];
  for (const f of names) {
    const line = `Fault: S01 ${f} - card: "Do it." - spec: R line 1 "Note 1." - w`;
    assert.deepEqual(rd(`Checked: S01\n${line}`), {
      ok: true,
      findings: [line.replace('line 1', 'line 4')],
      ignored: [],
    });
  }
  const one = (n, q) => rd(`Checked: S01\nFault: S01 Goal - card: "Do it." - spec: R line ${n} "${q}" - w`).findings[0];
  assert.equal(one(6, 'Rule'), 'Fault: S01 Goal - card: "Do it." - spec: R line 6 "Rule" - w');
  assert.equal(one(2, 'Rule'), 'Fault: S01 Goal - card: "Do it." - spec: R line 5 "Rule" - w');
  assert.equal(one(1, 'empty cart'), 'Fault: S01 Goal - card: "Do it." - spec: R line 3 "empty cart" - w');
  assert.equal(one(12, 'Note 1.'), 'Fault: S01 Goal - card: "Do it." - spec: R line 4 "Note 1." - w');
  assert.deepEqual(
    rd('Checked: S01\nFault: S01 Goal - card: "Do it." - spec: R line 1 "Nope." - w'),
    bad('quote not in SPEC: "Nope."'),
  );
  assert.deepEqual(
    rd('Checked: S01\nFault: S01 Goal - card: "Do it." - spec: R line 1 "Nope." - w', { specPath: undefined }),
    bad('quote not in the spec: "Nope."'),
  );
  assert.deepEqual(
    rd('Checked: S01\nFault: S01 Goal - card: "Do it." - file: dir/f.md:1 "Nope." - w'),
    bad('quote not in dir/f.md: "Nope."'),
  );
});

test('readReport reads a file quote with a backslash path and keeps the printed source', () => {
  const calls = [];
  const line = 'Fault: S01 Goal - card: "Do it." - file: dir\\f.md:2 "Rule x." - why';
  const res = rd(`Checked: S01\n${line}`, { linesOf: lo(calls) });
  assert.deepEqual(res, { ok: true, findings: [line.replace(':2', ':1')], ignored: [] });
  assert.ok(calls.some((c) => c.path === 'dir/f.md'));
  const multi = 'Fault: S01 Goal - card: "Do it." - file: dir/f.md:12 "Rule x." - why';
  assert.equal(rd(`Checked: S01\n${multi}`).findings[0], multi.replace(':12', ':1'));
});

test('readReport refuses lines it cannot read', () => {
  const cannot = (line) => assert.deepEqual(rd(`Checked: S01\n${line}`), bad(`cannot read "${line}"`));
  cannot('Fault: S01 Goal - card: "" - spec: R line 1 "Note 1." - why');
  cannot('Fault: S01 Goal - card: "" - file: dir/f.md:1 "Rule x." - why');
  cannot('Fault: S01 Goal - card: "Do it." - spec: R line 1 "" - why');
  cannot('Fault: S01 Goal - card: "Do it." - spec: R line 1 "Note 1." - ');
  cannot('Fault: S01 Goal - card: "Do it." - file: dir/f.md:1 "" - why');
  cannot('Fault: S01 Goal - card: "Do it." - file: dir/f.md:1 "Rule x." - ');
  cannot('Fault: S01 Goal - card: "Do it." - spec: "R line 1 "Note 1." - why');
  cannot('Fault: S01 Goal - card: "Do it." - file: "dir/f.md:1 "Rule x." - why');
  cannot('Fault: S01 Goal - card: "Do it." - spec: nonsense');
  cannot('Fault: S01 Goal - card: "Do it." - file: nonsense');
  cannot('Fault: bogus text Fault: S09 more');
  cannot('Contradiction: bogus');
  cannot('Contradiction: S01 - spec: line 1 "Note 1." - nonsense');
  cannot('Contradiction: S01 - spec: line 1 "" - spec: line 2 "x" - w');
  cannot('Contradiction: S01 - spec: line 1 "Note 1." - spec: line 2 "" - why');
  cannot('Contradiction: S01 - spec: line 1 "Note 1." - spec: line 2 "x" - ');
  cannot('Contradiction: S01 - spec: line 1 "Note 1." - spec: line x "x" - w');
});

test('readReport tolerates indented bullets, CRLF, and extra text after Faults: none', () => {
  assert.deepEqual(rd('   - Checked: S01\n    - Faults: none'), { ok: true, findings: [], ignored: [] });
  assert.deepEqual(rd('Checked: S01\r\nFaults: none\r\n'), { ok: true, findings: [], ignored: [] });
  assert.deepEqual(rd('Checked: S01\nFaults: none.'), { ok: true, findings: [], ignored: [] });
  const line = 'Fault: S01 Goal - card: "Do it." - spec: R line 4 "Note 1." - why';
  assert.deepEqual(rd(`Checked: S01\r\n${line}\r\n`), { ok: true, findings: [line], ignored: [] });
  const mid = 'Fault: S01 Goal - card: "Do\rit." - spec: R line 4 "Note 1." - why';
  assert.deepEqual(rd(`Checked: S01\n${mid}`, { linesOf: (s) => (s.card ? ['Do\rit.'] : SPEC2) }), {
    ok: true,
    findings: [mid],
    ignored: [],
  });
});

test('readReport matches Checked ids whole and refuses with ok false', () => {
  assert.deepEqual(rd('Checked: S011\nFaults: none'), bad('Checked: does not name S01'));
  assert.deepEqual(rd('Checked: S01,S02\nFaults: none', { ids: ['S01', 'S02'] }), {
    ok: true,
    findings: [],
    ignored: [],
  });
  assert.deepEqual(rd('Checked: S01'), bad('no finding and no Faults: none'));
  assert.deepEqual(rd('Faults: none'), bad('no Checked: line'));
});

test('readReport asks linesOf once per source and keeps sources apart', () => {
  const calls = [];
  const text = [
    'Checked: S01 S02',
    'Fault: S01 Goal - card: "Do it." - spec: R line 4 "Note 1." - a',
    'Fault: S01 Goal - card: "Other S01." - spec: R line 3 "empty cart" - b',
    'Fault: S02 Goal - card: "Two text." - file: g.md:1 "Gee." - c',
    'Fault: S02 Goal - card: "Two text." - file: dir/f.md:1 "Rule y." - d',
  ].join('\n');
  const res = rd(text, { ids: ['S01', 'S02'], linesOf: lo(calls) });
  assert.deepEqual(res, {
    ok: true,
    findings: [
      'Fault: S01 Goal - card: "Do it." - spec: R line 4 "Note 1." - a',
      'Fault: S01 Goal - card: "Other S01." - spec: R line 3 "empty cart" - b',
      'Fault: S02 Goal - card: "Two text." - file: g.md:1 "Gee." - c',
      'Fault: S02 Goal - card: "Two text." - file: dir/f.md:2 "Rule y." - d',
    ],
    ignored: [],
  });
  assert.equal(calls.filter((c) => c.card === 'S01').length, 1);
  assert.equal(calls.filter((c) => c.card === 'S02').length, 1);
  assert.equal(calls.filter((c) => c.spec).length, 1);
  assert.equal(calls.filter((c) => c.path === 'g.md').length, 1);
  assert.equal(calls.filter((c) => c.path === 'dir/f.md').length, 1);
});

test('readReport prefers the longest card quote, then the longest spec quote, and names the shortest on failure', () => {
  const line = 'Fault: S01 Goal - card: "alpha" - spec: R line 1 "beta" - spec: R line 1 "gamma" - why';
  assert.equal(rd(`Checked: S01\n${line}`).findings[0], line.replace('line 1 "gamma"', 'line 2 "gamma"'));
  const failing = 'Fault: S01 Goal - card: "Do it." - file: dir/f.md:1 "Rule z." - spec: R line 1 "gamma" - why';
  assert.deepEqual(rd(`Checked: S01\n${failing}`), bad('quote not in dir/f.md: "Rule z."'));
});

test('readReport reads Contradiction lines and ignores ones for Cards that were not given', () => {
  const good = 'Contradiction: S01, S07 - spec: line 1 "Note 1." - spec: line 6 "An empty cart totals 0." - because';
  assert.deepEqual(rd(`Checked: S01\n${good}`), {
    ok: true,
    findings: ['Contradiction: S01, S07 - spec: line 4 "Note 1." - spec: line 3 "An empty cart totals 0." - because'],
    ignored: [],
  });
  assert.deepEqual(rd('Checked: S01\nContradiction: S08, S09 - spec: line 1 "a" - spec: line 1 "b" - w'), {
    ok: true,
    findings: [],
    ignored: ['Ignored: S08, S09 was not given'],
  });
  assert.deepEqual(
    rd('Checked: S01\nContradiction: S01 - spec: line 1 "Note 1." - spec: line 1 "Nope." - w'),
    bad('quote not in SPEC: "Nope."'),
  );
  assert.deepEqual(rd('Checked: S01\nFault: S07 Goal - card: "x" - spec: R line 1 "y" - z'), {
    ok: true,
    findings: [],
    ignored: ['Ignored: S07 was not given'],
  });
});

test('mergeState reads the Card ids of a finding line from its start only', () => {
  const dropped = (finding, ids) =>
    mergeState({ version: 1, cards: {}, findings: [finding] }, { ids, cards: {}, findings: [] }).findings.length === 0;
  assert.equal(dropped('Fault: S123 Goal - x', ['S123']), true);
  assert.equal(dropped('Contradiction: S01 - x', ['S01']), true);
  assert.equal(dropped('Contradiction: S10, S123, S04 - x', ['S10', 'S123', 'S04']), true);
  assert.equal(dropped('Contradiction: S10, S123, S04 - x', ['S10', 'S123']), false);
  assert.equal(dropped('see Fault: S01 x', ['S01']), false);
});

test('mergeState keeps findings that name no Card or a Card that was not given', () => {
  const state = {
    version: 1,
    cards: {},
    findings: ['Fault: S01 Goal - a', 'Contradiction: S01, S02 - spec: x', 'free text', 'Fault: S03 Goal - c'],
  };
  const next = mergeState(state, { ids: ['S01'], cards: {}, findings: ['new'] });
  assert.deepEqual(next.findings, ['Contradiction: S01, S02 - spec: x', 'free text', 'Fault: S03 Goal - c', 'new']);
  const both = mergeState(state, { ids: ['S01', 'S02'], cards: {}, findings: [] });
  assert.deepEqual(both.findings, ['free text', 'Fault: S03 Goal - c']);
});

test('readState keeps good state and reads every other shape as empty', () => {
  const empty = { version: 1, cards: {}, findings: [] };
  const good = { version: 1, cards: { S01: { text: 'a' } }, findings: ['f'] };
  assert.deepEqual(readState(JSON.stringify(good)), good);
  assert.deepEqual(readState('{"version":1,"cards":{},"findings":[]}'), empty);
  for (const text of [
    'null',
    'not json',
    '{"version":2,"cards":{},"findings":[]}',
    '{"version":1,"findings":[]}',
    '{"version":1,"cards":null,"findings":[]}',
    '{"version":1,"cards":5,"findings":[]}',
    '{"version":1,"cards":"x","findings":[]}',
    '{"version":1,"cards":{}}',
    '{"version":1,"cards":{},"findings":"x"}',
    '{"cards":{},"findings":[]}',
  ])
    assert.deepEqual(readState(text), empty, text);
});

test('plannedCards reads only whole planned rows under the exact heading', () => {
  const plan = [
    '## P02 slices  ',
    '',
    '| S01 | a | planned |',
    '|S04|d|planned|',
    '| S08 | a | planned | ',
    '| S02 | b | ready |',
    '| S06 | a | planned | extra',
    'text | S05 | z | planned |',
    '| S07 | c\rd | planned |',
    '| S10 | e | planned |',
    '## P03 slices',
    '| S09 | z | planned |',
  ].join('\r\n');
  assert.deepEqual(plannedCards(plan, 'P02'), ['S01', 'S04', 'S08', 'S10']);
  assert.deepEqual(plannedCards(` ${plan}`, 'P02'), plannedCards(plan, 'P02'));
  assert.equal(plannedCards('x ## P02 slices\n', 'P02'), null);
});

test('isDue treats odd saved shapes as due and compares file sets', () => {
  const now = { text: undefined, spec: undefined, files: {} };
  assert.equal(isDue('saved', now), true);
  assert.equal(isDue(null, now), true);
  assert.equal(isDue({ files: {} }, now), false);
  assert.equal(isDue({ files: null }, now), false);
  assert.equal(isDue({ files: 'a' }, { files: { 0: 'a' } }), true);
  assert.equal(isDue({ files: { a: 'h', b: 'h', c: 'h' } }, { files: { a: 'h', b: 'h' } }), true);
  assert.equal(isDue({ files: { a: 'h', c: 'h' } }, { files: { a: 'h', b: 'h' } }), true);
});

test('headerCheck reads a header with no Card heading, CRLF, and a stray carriage return', () => {
  assert.deepEqual(headerCheck('# P\n- **Card Check:** x\n  - a'), { line: '- **Card Check:** x', subs: ['a'] });
  assert.deepEqual(headerCheck('# P\r\n- **Card Check:** x\r\n  - a\r\n## S01 - One\r\n'), {
    line: '- **Card Check:** x',
    subs: ['a'],
  });
  assert.deepEqual(headerCheck('# P\n- **Card Check:** x\ry\r\n'), { line: '- **Card Check:** x\ry', subs: [] });
});

const sp = (sub, extra = []) =>
  [
    '# P01',
    '- **Planning sweeps:**',
    ...sub,
    '- **Gate:**',
    '## S01 - One',
    '- **Kind:** build',
    '- **Files:** edit `a.md`, ` c.md `',
    ...extra,
  ].join('\n');
const CARDS = [
  '## S02 - Two',
  '- **Kind:**  test-fix  ',
  '- **Scope:** assertion',
  '## S03 - Three',
  '- **Kind:** test-fix',
  '- **Scope:** line',
  '## S04 - Four',
  '- **Kind:** build',
  '- **Scope:** assertion',
  '## S05 - Five',
  '- **Files:** x',
  '## S06 - Six',
  '- **Files:**',
  '  - edit `d.md`',
];
const NONE = '  - Locked tests: none';
const SIB = '  - Sibling rules: none';
const PATH = '  - Path case: none';
const pre = (s) => `Planning sweeps: ${s}`;

test('sweepProblems checks Locked tests hits', () => {
  const lock = (v) => sweepProblems(sp([`  - Locked tests: ${v}`, SIB, PATH], CARDS));
  assert.deepEqual(lock('[t.test.mjs] a.md - S02'), []);
  assert.deepEqual(lock('[t] a.md - owned by S02'), []);
  assert.deepEqual(lock('not applicable - nothing'), []);
  assert.deepEqual(lock('[t] a.md - S03'), [pre('S03 is not a test-fix Card with Scope: assertion')]);
  assert.deepEqual(lock('[t] a.md - S04'), [pre('S04 is not a test-fix Card with Scope: assertion')]);
  assert.deepEqual(lock('[t] a.md - S05'), [pre('S05 is not a test-fix Card with Scope: assertion')]);
  assert.deepEqual(lock('[t] a.md - S09'), [pre('no Card S09')]);
  assert.deepEqual(lock('garbage'), [pre('cannot read Locked tests: garbage')]);
  assert.deepEqual(lock('[a] x - owned by S01; garbage'), [pre('cannot read Locked tests: garbage')]);
  assert.deepEqual(lock('x not applicable - y'), [pre('cannot read Locked tests: x not applicable - y')]);
  assert.deepEqual(lock('not applicable -'), [pre('cannot read Locked tests: not applicable -')]);
});

test('sweepProblems checks Sibling rules and Path case hits', () => {
  const sib = (v) => sweepProblems(sp([NONE, `  - Sibling rules: ${v}`, PATH], CARDS));
  assert.deepEqual(sib('a.md:3 - S01'), []);
  assert.deepEqual(sib('c.md:3 - S01'), []);
  assert.deepEqual(sib('a.md:12 - S01'), []);
  assert.deepEqual(sib('b.md:3 - S01'), [pre('S01 does not list b.md in Files')]);
  assert.deepEqual(sib('b.md:3 - S02'), [pre('S02 does not list b.md in Files')]);
  assert.deepEqual(sib('d.md:3 - S06'), []);
  assert.deepEqual(sib('zz.md:3 - S09'), [pre('no Card S09')]);
  assert.deepEqual(sib('garbage'), [pre('cannot read Sibling rules: garbage')]);
  assert.deepEqual(sib('bad a.md:3 - S01'), [pre('cannot read Sibling rules: bad a.md:3 - S01')]);
  assert.deepEqual(sib('a.md:3 - S01 extra'), [pre('cannot read Sibling rules: a.md:3 - S01 extra')]);
  const pc = (v) => sweepProblems(sp([NONE, SIB, `  - Path case: ${v}`], CARDS));
  assert.deepEqual(pc('S01; S02'), []);
  assert.deepEqual(pc('S09'), [pre('no Card S09')]);
  assert.deepEqual(pc('S01x'), [pre('cannot read Path case: S01x')]);
  assert.deepEqual(pc('xS01'), [pre('cannot read Path case: xS01')]);
});

test('sweepProblems checks the sub-bullet labels, their order, and empty values', () => {
  const order = pre('sub-bullets must be Locked tests, Sibling rules, Path case');
  assert.deepEqual(sweepProblems(sp(['  - Locked tests:', SIB, PATH])), [pre('Locked tests: is missing or empty')]);
  assert.deepEqual(sweepProblems(sp(['  - Locked tests : none', SIB, PATH])), []);
  assert.deepEqual(sweepProblems(sp(['  - :Locked tests: none', SIB, PATH])), [
    order,
    pre('Locked tests: is missing or empty'),
  ]);
  assert.deepEqual(sweepProblems(sp([NONE, NONE, SIB, PATH])), [order]);
  assert.deepEqual(sweepProblems(sp(['  - Locked tests: not applicable - reason', SIB, PATH])), []);
});

test('sweepProblems reads only the header, with or without a Card heading and with CRLF', () => {
  const whole = [NONE, SIB, PATH];
  assert.deepEqual(sweepProblems(['# P', '- **Planning sweeps:**', ...whole].join('\n')), []);
  assert.deepEqual(sweepProblems(['# P', '- **Planning sweeps:** see below', ...whole, '## S01 - One'].join('\n')), []);
  assert.deepEqual(sweepProblems(sp(whole).replaceAll('\n', '\r\n')), []);
  assert.equal(sweepProblems(['# P', '## S01 - One', '- **Planning sweeps:**', ...whole].join('\n')).length, 3);
  assert.equal(sweepProblems([...whole, '## S01 - One'].join('\n')).length, 3);
  assert.ok(sweepProblems(sp([NONE, SIB, '  - Path case: no\rne'])).length > 0);
});

const OK = '- **Card Check:** 1 Cards checked (S01); 0 faults fixed (none); 0 unresolved';
const ONE = OK.replace('0 unresolved', '1 unresolved');
const LINES = { 'f.md:2': 'a b c', 'g.md:12': 'b x' };
const cp = (lines, over = {}) =>
  checkProblems(['# P', ...lines, '## S01 - One'].join('\n'), {
    presented: ['S01'],
    unchecked: [],
    lineAt: (p, n) => LINES[`${p}:${n}`] ?? null,
    ...over,
  });
const cc = (ids) => `Card Check: Cards checked must be ${ids}`;

test('checkProblems compares the listed Cards with the presented ones', () => {
  const two = { presented: ['S01', 'S02'] };
  const line = (n, ids) => `- **Card Check:** ${n} Cards checked (${ids}); 0 faults fixed (none); 0 unresolved`;
  assert.deepEqual(cp([line(2, 'S03, S04')], two), [cc('S01, S02')]);
  assert.deepEqual(cp([line(2, 'S01, S03')], two), [cc('S01, S02')]);
  assert.deepEqual(cp([line(1, 'S01')], two), [cc('S01, S02')]);
  assert.deepEqual(cp([line(2, 'S01, S02')], { presented: ['S01'] }), [cc('S01')]);
  assert.deepEqual(cp([line(2, 'S01, S01')], { presented: ['S01', 'S01'] }), [cc('S01, S01')]);
  assert.deepEqual(cp([line(2, 'S02, S01')], two), []);
  assert.deepEqual(cp([line(2, 'S01')], { presented: ['S01'] }), [cc('S01')]);
});

test('checkProblems checks the fault count and the unresolved count', () => {
  assert.deepEqual(cp([OK.replace('0 faults fixed (none)', '1 faults fixed (S01)')]), []);
  assert.deepEqual(cp([OK.replace('0 faults fixed (none)', '1 faults fixed (none)')]), [
    'Card Check: 0 faults fixed goes with (none) and only with it',
  ]);
  assert.deepEqual(cp([OK.replace('0 unresolved', '2 unresolved')]), ['Card Check: 2 unresolved but 0 sub-bullets']);
});

test('checkProblems reads disputed and contradiction sub-bullets', () => {
  assert.deepEqual(cp([ONE, '  - S01: disputed - why']), []);
  assert.deepEqual(cp([ONE, '  - S01: disputed - ']), ['Card Check: cannot read sub-bullet S01: disputed - ']);
  const sub = (s) => cp([ONE, `  - ${s}`]);
  const cannot = (s) => assert.deepEqual(sub(s), [`Card Check: cannot read sub-bullet ${s}`]);
  assert.deepEqual(sub('S01, S02: contradiction - f.md:2 "a b" vs f.md:2 "c"'), []);
  assert.deepEqual(sub('S01: contradiction - g.md:12 "b x" vs f.md:2 "c"'), []);
  assert.deepEqual(sub('S01: contradiction - f.md:2 "a b" vs g.md:12 "b x"'), []);
  cannot('S01: contradiction - junk f.md:2 "a b" vs f.md:2 "c"');
  cannot('S01: contradiction - f.md:2 "a b" vs junk f.md:2 "c"');
  cannot('S01: contradiction - f.md:2 "a b" vs nonsense');
  cannot('S01: contradiction - f.md:2 "a b" vs f.md:2 "c d');
  cannot('S01: contradiction - f.md:2 "a b" vs f.md:2 ""');
  assert.deepEqual(sub('S01: contradiction - h.md:3 "e" vs f.md:2 "c"'), ['Card Check: quote not at h.md:3']);
  assert.deepEqual(sub('S01: contradiction - f.md:2 "a b" vs g.md:12 "b y"'), ['Card Check: quote not at g.md:12']);
});

// ---- Round 2 survivors ----

test('readReport reads a Contradiction line only from its start and with multi-digit line numbers', () => {
  const cannot = (line) => assert.deepEqual(rd(`Checked: S01\n${line}`), bad(`cannot read "${line}"`));
  cannot('Contradiction: S01 - junk Contradiction: S01 - spec: line 1 "Note 1." - spec: line 1 "Note 1." - w');
  cannot('Contradiction: S01 - nonsense');
  cannot('Contradiction: S01 - spec: line 1 "Note 1." - spec: line junk 2 "Note 1." - w');
  assert.deepEqual(rd('Checked: S01\nContradiction: S01 - spec: line 12 "Note 1." - spec: line 13 "Note 1." - w'), {
    ok: true,
    findings: ['Contradiction: S01 - spec: line 4 "Note 1." - spec: line 4 "Note 1." - w'],
    ignored: [],
  });
});

test('readReport prefers the longest file quote when two quotes share a card quote', () => {
  const twoQuotes = (s) => {
    if (s.card) return ['Do it.'];
    return s.path === 'dir/f.md' ? ['Rule x." - extra', 'Rule x.'] : null;
  };
  const res = rd('Checked: S01\nFault: S01 Goal - card: "Do it." - file: dir/f.md:2 "Rule x." - extra" - why', {
    linesOf: twoQuotes,
  });
  assert.deepEqual(res, {
    ok: true,
    findings: ['Fault: S01 Goal - card: "Do it." - file: dir/f.md:1 "Rule x." - extra" - why'],
    ignored: [],
  });
});

test('readReport reads Checked ids that follow the colon directly', () => {
  assert.deepEqual(rd('Checked:S01\nFaults: none'), { ok: true, findings: [], ignored: [] });
});

test('readState refuses another version even when the cards and findings are filled', () => {
  const empty = { version: 1, cards: {}, findings: [] };
  assert.deepEqual(readState('{"version":2,"cards":{"S01":{"text":"a"}},"findings":["f"]}'), empty);
  assert.deepEqual(readState('{"version":"1","cards":{"S01":{"text":"a"}},"findings":["f"]}'), empty);
});

test('sweepProblems reads a sub-bullet without a colon and a stray carriage return after the colon', () => {
  const order = pre('sub-bullets must be Locked tests, Sibling rules, Path case');
  assert.deepEqual(sweepProblems(sp(['  - Locked tests', SIB, PATH])), [pre('Locked tests: is missing or empty')]);
  assert.deepEqual(sweepProblems(sp(['  - Locked tests: no\rne', SIB, PATH])), [
    order,
    pre('Locked tests: is missing or empty'),
  ]);
});

test('sweepProblems reads a Locked tests hit only when it fills the whole text', () => {
  const lock = (v) => sweepProblems(sp([`  - Locked tests: ${v}`, SIB, PATH], CARDS));
  assert.deepEqual(lock('x [t] a.md - S02'), [pre('cannot read Locked tests: x [t] a.md - S02')]);
  assert.deepEqual(lock('[t] a.md - S02 extra'), [pre('cannot read Locked tests: [t] a.md - S02 extra')]);
});

test('checkProblems reads a contradiction sub-bullet only when each quote ends its own text', () => {
  const cannot = (s) => assert.deepEqual(cp([ONE, `  - ${s}`]), [`Card Check: cannot read sub-bullet ${s}`]);
  cannot('S01: contradiction - f.md:2 "a\rb" vs f.md:2 "c"');
  cannot('S01: contradiction - f.md:2 "a b" vs f.md:2 "c"\rjunk');
});

const olPhase = (line) => `# P01\n\n${line}\n\n## S01 - a\n`;
const olEntry = (path, line, rule) => ({ key: `${path}:${line} ${rule}`, path });
const olCard = (id, extra = {}) => ({ id, paths: [], fixes: [], cleanup: false, depends: [], ...extra });
const olHead = (text) => `- **Old lint errors:** ${text}`;
const olMust = (line) => `Old lint errors: header line must be "${line}"`;

test('oldLintProblems wants the none line with no entry and ignores trailing white space', () => {
  const run = (line) => oldLintProblems(olPhase(line), { entries: [], cards: [olCard('S01')] });
  assert.deepEqual(run(`${olHead('none')}  \r`), []);
  assert.deepEqual(run(''), [olMust(olHead('none'))]);
  assert.deepEqual(run(`## X\n${olHead('none')}`), [olMust(olHead('none'))]);
});

test('oldLintProblems gives each entry at most one fix text and each text one entry', () => {
  const entries = [olEntry('a', 1, 'r'), olEntry('a', 1, 'r'), olEntry('b', 2, 'r')];
  const cards = [
    olCard('S01', { paths: ['a', 'b'], fixes: ['a:1 r - m', 'a:1 r'] }),
    olCard('S02', { paths: ['a'], fixes: ['a:1 r - again - more', 'b:2 rx'] }),
  ];
  const line = olHead('3 in 2 files; in Cards: S01 (2); cleanup Cards: none');
  assert.deepEqual(oldLintProblems(olPhase(line), { entries, cards }), [
    "Old lint errors: b:2 r is in no Card's Old lint fixes",
    'Old lint errors: S02 names a:1 r, which the lint check does not report',
    'Old lint errors: S02 names b:2 rx, which the lint check does not report',
  ]);
});

test('oldLintProblems orders the problems and lists Cards and cleanup Cards in the header', () => {
  const entries = [olEntry('a', 1, 'r'), olEntry('b', 2, 'r'), olEntry('c', 3, 'r')];
  const cards = [
    olCard('S01', { paths: ['a'], fixes: ['b:2 r - m'] }),
    olCard('S02', { paths: ['a'], depends: ['S03'] }),
    olCard('S03', { paths: ['a'], fixes: ['a:1 r - m'], cleanup: true }),
  ];
  const line = olHead('3 in 3 files; in Cards: S01 (1); cleanup Cards: S03 (a, 1)');
  assert.deepEqual(oldLintProblems(olPhase(olHead('none')), { entries, cards }), [
    "Old lint errors: c:3 r is in no Card's Old lint fixes",
    'Old lint errors: S01 names b:2 r but does not edit b',
    'Old lint errors: S01 edits a and must depend on S03',
    olMust(line),
  ]);
});

test('oldLintProblems separates the listed Cards and cleanup Cards with a comma', () => {
  const entries = [olEntry('a', 1, 'r'), olEntry('b', 2, 'r'), olEntry('c', 3, 'r'), olEntry('d', 4, 'r')];
  const cards = [
    olCard('S01', { paths: ['a'], fixes: ['a:1 r'], cleanup: true }),
    olCard('S02', { paths: ['b'], fixes: ['b:2 r'], cleanup: true }),
    olCard('S03', { paths: ['c'], fixes: ['c:3 r'] }),
    olCard('S04', { paths: ['d'], fixes: ['d:4 r'] }),
  ];
  const line = olHead('4 in 4 files; in Cards: S03 (1), S04 (1); cleanup Cards: S01 (a, 1), S02 (b, 1)');
  assert.deepEqual(oldLintProblems(olPhase(line), { entries, cards }), []);
});

test('headerLine finds a header line by its label, above the first Card only', () => {
  const text = '# P\n- **Modules:**\n  - Split: none\n- **Gate:**\n## S01 - One\n- **Late:** x\n';
  assert.deepEqual(headerLine(text, 'Modules'), { line: '- **Modules:**', subs: ['Split: none'] });
  assert.equal(headerLine(text, 'Late'), null);
});

test('allDepends follows direct and indirect dependencies once, through a cycle', () => {
  const cards = [
    { id: 'S01', depends: ['S03'] },
    { id: 'S02', depends: ['S01'] },
    { id: 'S03', depends: ['S02'] },
  ];
  assert.deepEqual(allDepends(cards, 'S03'), ['S02', 'S01', 'S03']);
  assert.deepEqual(allDepends(cards, 'S09'), []);
});
