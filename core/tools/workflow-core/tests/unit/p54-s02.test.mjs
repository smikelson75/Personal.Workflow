import assert from 'node:assert/strict';
import { test } from 'node:test';

const modulesLine = await import('../../../../skills/work-planner/scripts/modules-line-core.mjs').catch(() => ({}));

const LABELS = 'Modules: sub-bullets must be Made private, Split, and Wide, not split';

function cardText({ id, kind = 'build', edits = 'src/other.mjs', depends = 'none', extra = [], tests }) {
  return [
    `## ${id} - Slice ${id}`,
    '',
    `- **Kind:** ${kind}`,
    ...extra,
    `- **Goal:** Slice ${id} works.`,
    `- **Depends on:** ${depends}`,
    `- **Acceptance tests:** \`${tests ?? `tests/calc/p05-${id.toLowerCase()}.test.mjs`}\``,
    `- **Files:** ${edits === null ? 'none' : `edit \`${edits}\``}`,
    '- **Do not:** add dependencies',
  ].join('\n');
}

const subLines = ({ made = 'none', split = 'none', wide = 'none' } = {}) => [
  `  - Made private: ${made}`,
  `  - Split: ${split}`,
  `  - Wide, not split: ${wide}`,
];

function phaseText(cards, subs) {
  const header = ['# P05 - Totals', '', '- **Modules:**', ...subs, '- **Gate:**', '  - suite: `node --test`'];
  return `${header.join('\n')}\n\n${cards.map(cardText).join('\n\n')}\n`;
}

const options = (presented, more = {}) => ({ presented, hits: [], unread: [], ignoreCase: false, ...more });

// Each case is `[phase text, options, expected messages]`.
function assertCases(cases) {
  for (const [phase, given, expected] of cases) {
    const got = modulesLine.modulesProblems(phase, given);
    assert.deepEqual([...got].sort(), [...expected].sort(), phase);
  }
}

test('[R215-05] a Modules line with wrong, missing, empty, or unreadable sub-bullets gets its message', () => {
  const cards = [{ id: 'S03', edits: 'src/report.mjs' }];
  const [made, split, wide] = subLines();
  const bad = (subs, expected) => [phaseText(cards, subs), options(['S03']), expected];
  assertCases([
    bad([made, wide], [LABELS, 'Modules: Split: is missing or empty']),
    bad([split, made, wide], [LABELS]),
    bad([made, '  - Split:', wide], ['Modules: Split: is missing or empty']),
    bad(subLines({ split: 'src/report.mjs' }), ['Modules: cannot read Split: src/report.mjs']),
  ]);
});

test('[R215-06] a Card that edits a split path depends on the setup Card that splits it', () => {
  const subs = subLines({ split: 'src/report.mjs - S01' });
  const phase = ({ first = 'setup', second = 'none', third }) =>
    phaseText(
      [
        { id: 'S01', kind: first, edits: 'src/report.mjs' },
        { id: 'S02', depends: second },
        { id: 'S03', edits: 'src/report.mjs', depends: third },
      ],
      subs,
    );
  const given = options(['S01', 'S02', 'S03']);
  assertCases([
    [phase({ third: 'S01' }), given, []],
    [phase({ second: 'S01', third: 'S02' }), given, []],
    [phase({ third: 'none' }), given, ['Modules: S03 edits src/report.mjs and must depend on S01']],
    [phase({ first: 'build', third: 'S01' }), given, ['Modules: S01 is not a setup Card']],
  ]);
});

test('[R215-07] a Wide, not split item names a Card that edits its path, which no Split item names', () => {
  const wide = 'src/report.mjs - S03';
  const editing = { id: 'S03', edits: 'src/report.mjs' };
  const splitting = { id: 'S01', kind: 'setup', edits: 'src/report.mjs' };
  assertCases([
    [phaseText([editing], subLines({ wide })), options(['S03']), []],
    [phaseText([{ id: 'S03' }], subLines({ wide })), options(['S03']), ['Modules: S03 does not edit src/report.mjs']],
    [phaseText([{ id: 'S02' }], subLines({ wide })), options(['S02']), ['Modules: no Card S03']],
    [
      phaseText([splitting, { ...editing, depends: 'S01' }], subLines({ split: 'src/report.mjs - S01', wide })),
      options(['S01', 'S03']),
      ['Modules: src/report.mjs is under Split and under Wide, not split'],
    ],
  ]);
});

test('[R215-08] a Made private name that is not reported gets its message only for a read, presented Card', () => {
  const cards = [{ id: 'S02', edits: 'src/total.mjs' }, { id: 'S03' }];
  const phase = phaseText(cards, subLines({ made: 'src/total.mjs: total - S02' }));
  assertCases([
    [phase, options(['S02']), ['Modules: src/total.mjs: total is not reported by public-functions.mjs']],
    [phase, options(['S02'], { unread: ['src/total.mjs'] }), []],
    [phase, options(['S03']), []],
  ]);
});

test('[R215-09] paths that differ only in letter case are the same path only with ignoreCase', () => {
  const made = subLines({ made: 'src/total.mjs: parseRow - S02' });
  const hit = { path: 'src/Total.mjs', name: 'parseRow', lockedBy: [] };
  const phase = phaseText([{ id: 'S02', edits: 'src/Total.mjs' }], made);
  const folded = modulesLine.modulesProblems(phase, options(['S02'], { hits: [hit], ignoreCase: true }));
  assert.deepEqual(folded, []);
  const exact = modulesLine.modulesProblems(phase, options(['S02'], { hits: [hit] }));
  assert.ok(exact.length > 0, 'another letter case is another path');

  const testFix = {
    id: 'S01',
    kind: 'test-fix',
    edits: null,
    extra: ['- **Scope:** assertion'],
    tests: 'tests/calc/a.test.mjs',
  };
  const locked = { path: 'src/total.mjs', name: 'parseRow', lockedBy: ['tests/calc/A.test.mjs'] };
  const lockedPhase = phaseText([testFix, { id: 'S02', edits: 'src/total.mjs' }], made);
  const given = options(['S01', 'S02'], { hits: [locked] });
  assertCases([
    [lockedPhase, { ...given, ignoreCase: true }, []],
    [
      lockedPhase,
      given,
      ['Modules: src/total.mjs: parseRow is used by tests/calc/A.test.mjs, and no test-fix Card changes that test'],
    ],
  ]);
});
