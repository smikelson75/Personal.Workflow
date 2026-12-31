import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/card-review.mjs';
const SPEC = '.workflow/specs/calc-spec.md';
const PHASE = '.workflow/plans/calc/phase-02.md';
const PLAN = '.workflow/plans/calc/plan.md';

const L30 = 'An empty cart totals 0.';
const L88 = 'An empty cart is rejected as empty-cart.';
const L40 = 'A refund over 100 needs a manager, except for a damaged item.';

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
  if (c.kind !== 'setup') out.push('- **Scenarios:**', `  - R1-${id.slice(1)}: Given input ${id}, when it runs, then it prints the total.`);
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

function fixture(opts = {}) {
  const repo = tempRepo();
  const tmp = mkdtempSync(join(tmpdir(), 'p39s03-'));
  const ids = opts.ids ?? ['S01', 'S02', 'S03', 'S04'];
  const fx = {
    repo,
    tmp,
    ids,
    cards: ids.map((id) => ({ id, ...(opts.card?.[id] ?? {}) })),
    sweeps: opts.sweeps === undefined ? {} : opts.sweeps,
    cardCheck:
      opts.cardCheck === undefined
        ? [`- **Card Check:** ${ids.length} Cards checked (${ids.join(', ')}); 0 faults fixed (none); 0 unresolved`]
        : opts.cardCheck,
    cleanup() {
      repo.cleanup();
      rmSync(tmp, { recursive: true, force: true });
    },
    writePhase() {
      repo.write(PHASE, phaseText(fx));
    },
    setDecision(id, text) {
      fx.cards.find((c) => c.id === id).decision = text;
      fx.writePhase();
    },
    report(text, given) {
      const file = join(tmp, 'report.txt');
      writeFileSync(file, text);
      const r = repo.run(SCRIPT, ['report', 'calc', 'P02', file, ...given]);
      assert.equal(r.status, 0, `report setup failed: ${r.stdout}${r.stderr}`);
      return r;
    },
    ready(extra = []) {
      return repo.run(SCRIPT, ['ready', 'calc', 'P02', ...extra]);
    },
  };
  const rows = fx.cards.map((c) => `| ${c.id} | Slice ${c.id} | planned |`);
  repo.write(
    PLAN,
    `# calc plan\n\n## P02 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${rows.join('\n')}\n`,
  );
  repo.write(SPEC, specText());
  repo.write('src/pattern.mjs', 'export const pattern = 1;\n');
  for (const id of ids) repo.write(`src/${id}.mjs`, `export const ${id.toLowerCase()} = 1;\n`);
  // A production user of every module that a Card edits, so no public name is left without one.
  repo.write('src/uses.mjs', ids.map((id, i) => `import * as m${i + 1} from './${id}.mjs';\n`).join(''));
  fx.writePhase();
  repo.commit('fixture');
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
  assert.equal(r.status, 0);
}

function withFixture(opts, body) {
  const fx = fixture(opts);
  try {
    body(fx);
  } finally {
    fx.cleanup();
  }
}

test('[R176-03] record counts a fixed Card as checked', () => {
  withFixture({ card: { S02: { decision: 'A refund over 100 needs a manager.' } } }, (fx) => {
    fx.report(
      `Checked: S01, S02, S03, S04\nFault: S02 Decisions - card: "A refund over 100 needs a manager." - spec: R3 line 40 "${L40}" - a damaged item is refused\n`,
      FOUR,
    );
    fx.setDecision('S02', 'A refund over 100 needs a manager, except for a damaged item.');
    const before = fx.repo.run(SCRIPT, ['due', 'calc', 'P02']);
    assert.equal(outLines(before)[0], 'Check due: S02');
    const rec = fx.repo.run(SCRIPT, ['record', 'calc', 'P02', 'S02']);
    assert.deepEqual(outLines(rec), ['Recorded: S02']);
    assert.equal(rec.status, 0);
    const due = fx.repo.run(SCRIPT, ['due', 'calc', 'P02']);
    assert.deepEqual(outLines(due), ['Check due: none']);
    assert.equal(due.status, 0);
  });
});

test('[R178-01] ready prints the checked Cards when the header is whole', () => {
  withFixture({}, (fx) => {
    fx.report(checkedAll(FOUR), FOUR);
    expectReady(fx, [], READY4);
  });
});
