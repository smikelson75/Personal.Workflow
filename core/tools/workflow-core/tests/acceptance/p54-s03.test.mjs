import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/card-review.mjs';
const PHASE = '.workflow/plans/calc/phase-05.md';
const PLAN = '.workflow/plans/calc/plan.md';
const IDS = ['S01', 'S02', 'S03'];

const RATES = 'src/rates.mjs: rate(region) -> number - used by bin/calc.mjs';
const TAX = 'src/tax.mjs: tax(total, rate) -> number - used by bin/calc.mjs';

const CARDS = [
  {
    id: 'S01',
    title: 'Walking skeleton: bin/calc.mjs tax',
    depends: 'none',
    tier: 'senior',
    scenario: 'R7-01 (acceptance): Given total 100 in region north, when `bin/calc.mjs tax` runs, then it prints 10.',
    tests: 'tests/calc/p05-s01.test.mjs',
    files: 'create `bin/calc.mjs`; create `src/rates.mjs`; create `src/tax.mjs`',
    functions: [RATES, TAX],
  },
  {
    id: 'S02',
    title: 'Rates by region',
    depends: 'S01',
    tier: 'junior',
    scenario: 'R7-02 (unit): Given region south, when `rate` runs, then it returns 0.2.',
    tests: 'tests/calc/unit/p05-s02.test.mjs',
    files: 'edit `src/rates.mjs`',
    functions: [RATES],
  },
  {
    id: 'S03',
    title: 'Tax rounding',
    depends: 'S01',
    tier: 'junior',
    scenario: 'R7-03 (unit): Given total 5 and rate 0.1, when `tax` runs, then it returns 1.',
    tests: 'tests/calc/unit/p05-s03.test.mjs',
    files: 'edit `src/tax.mjs`',
    functions: [TAX],
  },
];

function cardText(card) {
  return [
    `## ${card.id} - ${card.title}`,
    '',
    '- **Kind:** build',
    `- **Goal:** ${card.id} works.`,
    `- **Depends on:** ${card.depends}`,
    `- **Tier:** ${card.tier} - pinned`,
    '- **Scenarios:**',
    `  - ${card.scenario}`,
    `- **Acceptance tests:** \`${card.tests}\``,
    `- **Files:** ${card.files}`,
    '- **Patterns:** `src/pattern.mjs:1 - pattern line`',
    '- **Decisions:**',
    '  - Round half up.',
    '- **Public functions:**',
    ...card.functions.map((entry) => `  - ${entry}`),
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');
}

function phaseText(cards) {
  const header = [
    '# P05 - Tax',
    '',
    '- **Outcome:** The calculator prints the tax.',
    '- **Covers:** R7',
    '- **Invariants:**',
    '  - ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test`',
    '- **Not expressible:** none',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: not applicable - no Card changes a clean tree rule',
    '  - Path case: not applicable - no Card compares Git paths',
    '- **Modules:**',
    '  - Made private: none',
    '  - Split: none',
    '  - Wide, not split: none',
    `- **Card Check:** 3 Cards checked (${IDS.join(', ')}); 0 faults fixed (none); 0 unresolved`,
    '- **Gate:**',
    '  - suite: `node --test`',
  ];
  return `${header.join('\n')}\n\n${cards.map(cardText).join('\n\n')}\n`;
}

// Writes the Phase, saves a check of its Cards, runs `ready`, and returns the result.
function ready(cards) {
  const repo = tempRepo();
  const tmp = mkdtempSync(join(tmpdir(), 'p54s03-'));
  try {
    const rows = cards.map((c) => `| ${c.id} | ${c.title} | planned |`);
    repo.write(
      PLAN,
      `# calc plan\n\n- Lane: standard\n- Oracle: \`tests/calc\`\n\n## P05 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${rows.join('\n')}\n`,
    );
    repo.write('.workflow/specs/calc-spec.md', '# calc spec\n\n### R7 - Tax\n');
    repo.write('src/pattern.mjs', 'export const pattern = 1;\n');
    repo.write(PHASE, phaseText(cards));
    repo.commit('fixture');
    const report = join(tmp, 'report.txt');
    writeFileSync(report, `Checked: ${IDS.join(', ')}\nFaults: none\n`);
    const saved = repo.run(SCRIPT, ['report', 'calc', 'P05', report, ...IDS]);
    assert.equal(saved.status, 0, `report setup failed: ${saved.stdout}${saved.stderr}`);
    return repo.run(SCRIPT, ['ready', 'calc', 'P05']);
  } finally {
    repo.cleanup();
    rmSync(tmp, { recursive: true, force: true });
  }
}

const outLines = (r) => r.stdout.split(/\r?\n/).filter((line) => line !== '');

test("[R216-01] ready refuses a module Card that edits the command's file after the skeleton", () => {
  const whole = ready(CARDS);
  assert.deepEqual(outLines(whole), ['Checkpoint ready: S01, S02, S03']);
  assert.equal(whole.status, 0);

  const wrong = ready(
    CARDS.map((card) => (card.id === 'S03' ? { ...card, files: `${card.files}; edit \`bin/calc.mjs\`` } : card)),
  );
  assert.deepEqual(outLines(wrong), ["Walking skeleton: S03 names the command's file bin/calc.mjs"]);
  assert.equal(wrong.status, 1);
});
