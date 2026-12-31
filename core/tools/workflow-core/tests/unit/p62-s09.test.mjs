// Locked unit suite for the cases of P39 S03 that prove only which problem lines a phase header gives, over an
// in-memory repository. A run of `card-review.mjs` is `cardReview([...], port)`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const review = await import('../../../../skills/work-planner/scripts/card-review-command-core.mjs').catch(() => ({}));

// Moved from acceptance/p39-s03.test.mjs.
const SPEC = '.workflow/specs/calc-spec.md';
const PHASE = '.workflow/plans/calc/phase-02.md';
const PLAN = '.workflow/plans/calc/plan.md';
const REPORT = 'report.txt';

const L30 = 'An empty cart totals 0.';
const L88 = 'An empty cart is rejected as empty-cart.';
const L40 = 'A refund over 100 needs a manager, except for a damaged item.';
const CONTRADICTION = `.workflow/specs/calc-spec.md:30 "${L30}" vs .workflow/specs/calc-spec.md:88 "${L88}"`;

function specText() {
  const lines = [];
  for (let n = 1; n <= 100; n += 1) lines.push(`Filler rule line ${n}.`);
  lines[0] = '# calc spec';
  lines[29] = L30;
  lines[39] = L40;
  lines[87] = L88;
  return `${lines.join('\n')}\n`;
}

function cardText(c) {
  const id = c.id;
  const out = [`## ${id} - Slice ${id}`, '', `- **Kind:** ${c.kind ?? 'build'}`];
  if (c.scope) out.push(`- **Scope:** ${c.scope}`);
  out.push(`- **Goal:** Slice ${id} works.`);
  out.push('- **Depends on:** none');
  out.push('- **Tier:** junior - pinned');
  if (c.kind !== 'setup')
    out.push('- **Scenarios:**', `  - R1-${id.slice(1)}: Given input ${id}, when it runs, then it prints the total.`);
  if (c.restores) out.push(`- **Restores:** ${c.restores}`);
  out.push(`- **Acceptance tests:** \`tests/acceptance/${id}.test.mjs\``);
  out.push(`- **Files:** ${c.files ?? `edit \`src/${id}.mjs\``}`);
  out.push('- **Patterns:** `src/pattern.mjs:1 - pattern line`');
  out.push('- **Decisions:**', `  - ${c.decision ?? 'Print the total.'}`);
  out.push('- **Do not:** add dependencies');
  out.push('- **Done when:** written at Phase Review');
  out.push('- **Stop and report if:** a file outside Files must change');
  return out.join('\n');
}

function sweepLines(s) {
  if (s === null) return [];
  const v = { locked: 'none', sibling: 'none', path: 'none', ...s };
  const out = ['- **Planning sweeps:**'];
  const push = (label, value) => {
    if (value === null) return;
    out.push(value === '' ? `  - ${label}:` : `  - ${label}: ${value}`);
  };
  push('Locked tests', v.locked);
  push('Sibling rules', v.sibling);
  push('Path case', v.path);
  return out;
}

function phaseText(fx) {
  const header = [
    '# P02 - Totals',
    '',
    '- **Outcome:** The calculator prints totals.',
    '- **Covers:** R1',
    '- **Invariants:**',
    '  - ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test`',
    '- **Not expressible:** none',
    ...sweepLines(fx.sweeps),
    '- **Modules:**',
    '  - Made private: none',
    '  - Split: none',
    '  - Wide, not split: none',
    ...(fx.cardCheck ?? []),
    '- **Gate:**',
    '  - suite: `node --test`',
  ];
  return `${header.join('\n')}\n\n${fx.cards.map(cardText).join('\n\n')}\n`;
}

// The port over a map of texts and a map of saved states.
function memoryPort(texts) {
  const states = new Map();
  const textOf = (path) => texts.get(path) ?? null;
  return {
    read: textOf,
    exists: (path) => texts.has(path),
    digest: (text) => text,
    fileDigest: textOf,
    readState: (slug, phase) => states.get(`${slug} ${phase}`) ?? '',
    writeState: (slug, phase, text) => states.set(`${slug} ${phase}`, text),
    slowTests: () => ({ text: null, oracles: [], ignoreCase: false, missing: true }),
    specCommit: () => '1a2b3c4d5e6f7a8b9c0d1a2b3c4d5e6f7a8b9c0d',
    ignoresCase: () => false,
    lintSetup: () => null,
    moduleFacts: () => ({ hits: [], unread: [] }),
    mapProblems: () => [],
  };
}

function fixture(opts = {}) {
  const texts = new Map();
  const port = memoryPort(texts);
  const ids = opts.ids ?? ['S01', 'S02', 'S03', 'S04'];
  const run = (args) => {
    const result = review.cardReview(args, port);
    return result;
  };
  const fx = {
    ids,
    cards: ids.map((id) => ({ id, ...(opts.card?.[id] ?? {}) })),
    sweeps: opts.sweeps === undefined ? {} : opts.sweeps,
    cardCheck:
      opts.cardCheck === undefined
        ? [`- **Card Check:** ${ids.length} Cards checked (${ids.join(', ')}); 0 faults fixed (none); 0 unresolved`]
        : opts.cardCheck,
    run,
    writePhase() {
      texts.set(PHASE, phaseText(fx));
    },
    setDecision(id, text) {
      fx.cards.find((c) => c.id === id).decision = text;
      fx.writePhase();
    },
    report(text, given) {
      texts.set(REPORT, text);
      const r = run(['report', 'calc', 'P02', REPORT, ...given]);
      assert.equal(r.code, 0, `report setup failed: ${r.stdout}${r.stderr}`);
      return r;
    },
    ready(extra = []) {
      return run(['ready', 'calc', 'P02', ...extra]);
    },
  };
  const rows = fx.cards.map((c) => `| ${c.id} | Slice ${c.id} | planned |`);
  texts.set(
    PLAN,
    `# calc plan\n\n## P02 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${rows.join('\n')}\n`,
  );
  texts.set(SPEC, specText());
  texts.set('src/pattern.mjs', 'export const pattern = 1;\n');
  for (const id of ids) texts.set(`src/${id}.mjs`, `export const ${id.toLowerCase()} = 1;\n`);
  fx.writePhase();
  return fx;
}

function outLines(r) {
  return r.stdout.split(/\r?\n/).filter((l) => l !== '');
}

function checkedAll(ids) {
  return `Checked: ${ids.join(', ')}\nFaults: none\n`;
}

const FOUR = ['S01', 'S02', 'S03', 'S04'];
const READY4 = 'Checkpoint ready: S01, S02, S03, S04';

function expectReady(fx, extra, expected) {
  const r = fx.ready(extra);
  assert.deepEqual(outLines(r), [expected]);
  assert.equal(r.code, 0);
}

function expectProblem(fx, lines) {
  const r = fx.ready();
  assert.deepEqual(outLines(r), lines);
  assert.equal(r.code, 1);
}

function withFixture(opts, body) {
  body(fixture(opts));
}

test('[R176-04] record with no saved check stops', () => {
  withFixture({}, (fx) => {
    const rec = fx.run(['record', 'calc', 'P02', 'S02']);
    assert.deepEqual(outLines(rec), ['card-review: no usable report for calc P02']);
    assert.equal(rec.code, 3);
    const due = fx.run(['due', 'calc', 'P02']);
    assert.deepEqual(outLines(due), ['Check due: S01, S02, S03, S04']);
  });
});

test('[R178-02] ready refuses a header without the Card Check line', () => {
  withFixture({ cardCheck: [] }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectProblem(fx, ['Card Check: line is missing']);
  });
});

test('[R178-03] ready refuses a wrong Card list and unresolved with no sub-bullet', () => {
  withFixture(
    { cardCheck: ['- **Card Check:** 3 Cards checked (S01, S02, S03); 0 faults fixed (none); 0 unresolved'] },
    (fx) => {
      fx.report(checkedAll(FOUR), FOUR);
      expectProblem(fx, ['Card Check: Cards checked must be S01, S02, S03, S04']);
    },
  );
  withFixture(
    { cardCheck: ['- **Card Check:** 4 Cards checked (S01, S02, S03, S04); 0 faults fixed (none); 1 unresolved'] },
    (fx) => {
      fx.report(checkedAll(FOUR), FOUR);
      expectProblem(fx, ['Card Check: 1 unresolved but 0 sub-bullets']);
    },
  );
});

test('[R178-04] ready accepts disputed and contradiction sub-bullets', () => {
  const ids = ['S01', 'S02', 'S03', 'S04', 'S05', 'S06'];
  withFixture(
    {
      ids,
      cardCheck: [
        `- **Card Check:** 6 Cards checked (${ids.join(', ')}); 3 faults fixed (S02, S05); 2 unresolved`,
        `  - S04: disputed - spec: R1 line 30 "${L30}" - the Card totals an empty cart to 0`,
        `  - S06: contradiction - ${CONTRADICTION}`,
      ],
    },
    (fx) => {
      fx.report(checkedAll(ids), ids);
      expectReady(fx, [], `Checkpoint ready: ${ids.join(', ')}`);
    },
  );
});

test('[R178-05] ready refuses a Card changed after its check', () => {
  withFixture({}, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    fx.setDecision('S03', 'Print the total twice.');
    expectProblem(fx, ['Card Check: S03 has no saved check of its current text']);
  });
});

test('[R178-06] ready refuses a contradiction quote that is not on its line', () => {
  withFixture(
    {
      cardCheck: [
        '- **Card Check:** 4 Cards checked (S01, S02, S03, S04); 0 faults fixed (none); 1 unresolved',
        `  - S02: contradiction - .workflow/specs/calc-spec.md:30 "${L30}" vs .workflow/specs/calc-spec.md:88 "An empty cart is accepted."`,
      ],
    },
    (fx) => {
      fx.report(checkedAll(FOUR), FOUR);
      expectProblem(fx, ['Card Check: quote not at .workflow/specs/calc-spec.md:88']);
    },
  );
});

test('[R178-07] ready --setup needs no Planning sweeps line', () => {
  withFixture(
    {
      ids: ['S01', 'S02'],
      card: { S01: { kind: 'setup' } },
      sweeps: null,
      cardCheck: ['- **Card Check:** 1 Cards checked (S01); 0 faults fixed (none); 0 unresolved'],
    },
    (fx) => {
      fx.report(checkedAll(['S01']), ['S01']);
      expectReady(fx, ['--setup'], 'Checkpoint ready: S01');
    },
  );
});

test('[R172-01] ready refuses a missing or empty sweep line', () => {
  withFixture({ sweeps: { path: null } }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectProblem(fx, ['Planning sweeps: Path case: is missing or empty']);
  });
  withFixture({ sweeps: { locked: '' } }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectProblem(fx, ['Planning sweeps: Locked tests: is missing or empty']);
  });
});

test('[R172-02] ready checks the Card that a locked test hit names', () => {
  const hit = '[R2-04] tests/acceptance/p02-s02.test.mjs - S01';
  withFixture({ sweeps: { locked: hit } }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectProblem(fx, ['Planning sweeps: S01 is not a test-fix Card with Scope: assertion']);
  });
  withFixture(
    {
      sweeps: { locked: hit },
      card: { S01: { kind: 'test-fix', scope: 'assertion', restores: 'R2-04' } },
    },
    (fx) => {
      fx.report(checkedAll(FOUR), FOUR);
      expectReady(fx, [], READY4);
    },
  );
  withFixture({ sweeps: { locked: '[R2-04] tests/ledger/a.test.mjs - owned by ledger' } }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectReady(fx, [], READY4);
  });
});

test('[R172-03] ready refuses a sibling rule file missing from Files', () => {
  withFixture({ sweeps: { sibling: '.github/skills/pull-work/SKILL.md:58 - S03' } }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectProblem(fx, ['Planning sweeps: S03 does not list .github/skills/pull-work/SKILL.md in Files']);
  });
});

test('[R172-04] ready reads not applicable values and Path case hits', () => {
  withFixture({ sweeps: { sibling: 'not applicable - no SKILL.md', path: 'S03' } }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectReady(fx, [], READY4);
  });
  withFixture({ sweeps: { path: 'not applicable' } }, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectProblem(fx, ['Planning sweeps: cannot read Path case: not applicable']);
  });
});
