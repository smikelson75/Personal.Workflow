import assert from 'node:assert/strict';
import { test } from 'node:test';

const cut = await import('../../../../skills/work-planner/scripts/phase-cut-core.mjs').catch(() => ({}));

const STANDARD = { lane: 'standard', ignoreCase: false };
const SMALL = { lane: 'small', ignoreCase: false };

const RATES = 'src/rates.mjs: rate(region) -> number - used by bin/calc.mjs';
const TAX = 'src/tax.mjs: tax(total, rate) -> number - used by bin/calc.mjs';

function cardText(card) {
  return [
    `## ${card.id} - ${card.title}`,
    '',
    `- **Kind:** ${card.kind ?? 'build'}`,
    `- **Goal:** ${card.id} works.`,
    `- **Depends on:** ${card.depends ?? 'none'}`,
    `- **Tier:** ${card.tier ?? 'junior'} - pinned`,
    '- **Scenarios:**',
    ...card.scenarios.map((scenario) => `  - ${scenario}: Given an input, when it runs, then it returns the result.`),
    `- **Files:** ${card.files}`,
    '- **Public functions:**',
    ...card.functions.map((entry) => `  - ${entry}`),
    '- **Do not:** add dependencies',
  ].join('\n');
}

function phaseText(cards) {
  const header = ['# P05 - Tax', '', '- **Outcome:** The calculator prints the tax.', '- **Covers:** R7'];
  return `${header.join('\n')}\n\n${cards.map(cardText).join('\n\n')}\n`;
}

function skeleton(changes = {}) {
  return {
    id: 'S01',
    title: 'Walking skeleton: bin/calc.mjs tax',
    tier: 'senior',
    scenarios: ['R7-01 (acceptance)'],
    files: 'create `bin/calc.mjs`; create `src/rates.mjs`; create `src/tax.mjs`',
    functions: [RATES, TAX],
    ...changes,
  };
}

function ratesCard(changes = {}) {
  return {
    id: 'S02',
    title: 'Rates by region',
    depends: 'S01',
    scenarios: ['R7-02 (unit)'],
    files: 'edit `src/rates.mjs`; create `tests/unit/rates.test.mjs`',
    functions: [RATES],
    ...changes,
  };
}

function taxCard(changes = {}) {
  return {
    id: 'S03',
    title: 'Tax rounding',
    depends: 'S01',
    scenarios: ['R7-03 (unit)'],
    files: 'edit `src/tax.mjs`; create `tests/unit/tax.test.mjs`',
    functions: [TAX],
    ...changes,
  };
}

const base = (changes = {}) => phaseText([skeleton(changes.S01), ratesCard(changes.S02), taxCard(changes.S03)]);

test('[R216-02] a skeleton that lists one module in Public functions is reported', () => {
  const expected = ['Walking skeleton: S01 lists fewer than 2 modules in Public functions'];
  const oneModule = base({ S01: { functions: [RATES] } });
  const result = cut.cutProblems(oneModule, STANDARD);
  assert.deepEqual(result, expected);

  const second = 'src/rates.mjs: regions() -> string[] - used by bin/calc.mjs';
  const sameModuleTwice = base({ S01: { functions: [RATES, second] } });
  const twice = cut.cutProblems(sameModuleTwice, STANDARD);
  assert.deepEqual(twice, expected);
});

test('[R216-03] a module Card must depend on the skeleton, directly or through other Cards', () => {
  const none = base({ S03: { depends: 'none' } });
  const missing = cut.cutProblems(none, STANDARD);
  assert.deepEqual(missing, ['Walking skeleton: S03 must depend on S01']);

  const chain = base({ S03: { depends: 'S02' } });
  const indirect = cut.cutProblems(chain, STANDARD);
  assert.deepEqual(indirect, []);
});

test('[R216-04] two module Cards that name one file are reported', () => {
  const shared = base({
    S02: { files: 'edit `src/rates.mjs`; edit `src/shared.mjs`' },
    S03: { files: 'edit `src/tax.mjs`; edit `src/shared.mjs`' },
  });
  const result = cut.cutProblems(shared, STANDARD);
  assert.deepEqual(result, ['Walking skeleton: S02 and S03 both name src/shared.mjs in Files']);
});

test('[R216-05] a skeleton with a wrong Tier, no acceptance Scenario, or a late place is reported', () => {
  const junior = base({ S01: { tier: 'junior' } });
  const tier = cut.cutProblems(junior, STANDARD);
  assert.deepEqual(tier, ['Walking skeleton: S01 is not Tier senior']);

  const unitOnly = base({ S01: { scenarios: ['R7-01 (unit)'] } });
  const scenario = cut.cutProblems(unitOnly, STANDARD);
  assert.deepEqual(scenario, ['Walking skeleton: S01 owns no acceptance Scenario']);

  const late = phaseText([ratesCard({ depends: 'none' }), skeleton(), taxCard()]);
  const place = cut.cutProblems(late, STANDARD);
  assert.deepEqual(place, ['Walking skeleton: S01 is not the first build Card']);

  const setup = {
    id: 'S04',
    title: 'Split src/report.mjs into format and save',
    kind: 'setup',
    tier: 'senior',
    scenarios: [],
    files: 'edit `src/report.mjs`',
    functions: [],
  };
  const afterSetup = phaseText([setup, skeleton(), ratesCard(), taxCard()]);
  const first = cut.cutProblems(afterSetup, STANDARD);
  assert.deepEqual(first, []);
});

test('[R216-06] the small lane has no skeleton, and a Phase without one is not checked', () => {
  const whole = base();
  const small = cut.cutProblems(whole, SMALL);
  assert.deepEqual(small, ['Walking skeleton: the small lane has none']);

  const plain = phaseText([
    skeleton({ title: 'Tax command', tier: 'junior', functions: [RATES] }),
    ratesCard({ files: 'edit `src/rates.mjs`; edit `src/shared.mjs`' }),
    taxCard({ depends: 'none', files: 'edit `src/tax.mjs`; edit `src/shared.mjs`' }),
  ]);
  const standard = cut.cutProblems(plain, STANDARD);
  assert.deepEqual(standard, []);
  const smallPlain = cut.cutProblems(plain, SMALL);
  assert.deepEqual(smallPlain, []);
});

test("[R216-07] the command's file is matched by case only when Git ignores case", () => {
  const otherCase = base({ S03: { files: 'edit `src/tax.mjs`; edit `Bin/Calc.mjs`' } });
  const folded = cut.cutProblems(otherCase, { lane: 'standard', ignoreCase: true });
  assert.deepEqual(folded, ["Walking skeleton: S03 names the command's file Bin/Calc.mjs"]);

  const exact = cut.cutProblems(otherCase, { lane: 'standard', ignoreCase: false });
  assert.deepEqual(exact, []);
});
