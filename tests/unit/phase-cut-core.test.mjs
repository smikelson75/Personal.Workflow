import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutProblems } from '../../core/skills/work-planner/scripts/phase-cut-core.mjs';

const OPTS = { lane: 'standard', ignoreCase: false };

function card({
  id,
  title = `Card ${id}`,
  kind = 'build',
  tier = 'junior',
  depends = 'none',
  scenarios,
  files,
  functions = [],
}) {
  return [
    `## ${id} - ${title}`,
    '',
    `- **Kind:** ${kind}`,
    `- **Goal:** ${id} works.`,
    `- **Depends on:** ${depends}`,
    `- **Tier:** ${tier} - pinned`,
    '- **Scenarios:**',
    ...scenarios.map((s) => `  - ${s}: Given an input, when it runs, then it returns a result.`),
    `- **Files:** ${files}`,
    '- **Public functions:**',
    ...functions.map((f) => `  - ${f}`),
    '- **Do not:** add dependencies',
  ].join('\n');
}

const phase = (cards) => `# P09 - Demo\n\n- **Outcome:** Demo.\n\n${cards.join('\n\n')}\n`;

const RATES = 'src/rates.mjs: rate(region) -> number - used by bin/cli.mjs';
const TAX = 'src/tax.mjs: tax(total) -> number - used by bin/cli.mjs';

const skeleton = (over = {}) => ({
  id: 'S01',
  title: 'Walking skeleton: bin/cli.mjs run',
  tier: 'senior',
  scenarios: ['R9-01 (acceptance)'],
  files: 'create `bin/cli.mjs`; create `src/rates.mjs`; create `src/tax.mjs`',
  functions: [RATES, TAX],
  ...over,
});

const rates = (over = {}) => ({
  id: 'S02',
  title: 'Rates',
  depends: 'S01',
  scenarios: ['R9-02 (unit)'],
  files: 'edit `src/rates.mjs`',
  ...over,
});

const tax = (over = {}) => ({
  id: 'S03',
  title: 'Tax',
  depends: 'S01',
  scenarios: ['R9-03 (unit)'],
  files: 'edit `src/tax.mjs`',
  ...over,
});

test('a whole skeleton with two module Cards that depend on it has no problem', () => {
  assert.deepEqual(cutProblems(phase([card(skeleton()), card(rates()), card(tax())]), OPTS), []);
});

test('a Phase with no Walking skeleton title is not checked in either lane', () => {
  const plain = phase([card({ ...skeleton(), title: 'Run command' }), card(rates({ depends: 'none' }))]);
  assert.deepEqual(cutProblems(plain, OPTS), []);
  assert.deepEqual(cutProblems(plain, { lane: 'small', ignoreCase: false }), []);
});

test('the small lane reports only that it has no skeleton', () => {
  const text = phase([card(skeleton()), card(rates()), card(tax())]);
  assert.deepEqual(cutProblems(text, { lane: 'small', ignoreCase: false }), [
    'Walking skeleton: the small lane has none',
  ]);
});

test('a skeleton of the wrong Tier or without an acceptance Scenario is reported', () => {
  const junior = phase([card(skeleton({ tier: 'junior' })), card(rates()), card(tax())]);
  assert.deepEqual(cutProblems(junior, OPTS), ['Walking skeleton: S01 is not Tier senior']);

  const unit = phase([card(skeleton({ scenarios: ['R9-01 (unit)'] })), card(rates()), card(tax())]);
  assert.deepEqual(cutProblems(unit, OPTS), ['Walking skeleton: S01 owns no acceptance Scenario']);
});

test('a Scenario with no kind counts as acceptance', () => {
  const bare = phase([card(skeleton({ scenarios: ['R9-01'] })), card(rates()), card(tax())]);
  assert.deepEqual(cutProblems(bare, OPTS), []);
});

test('a skeleton that lists one module, or the same module twice, is reported', () => {
  const one = phase([card(skeleton({ functions: [RATES] })), card(rates()), card(tax({ files: 'edit `src/x.mjs`' }))]);
  assert.deepEqual(cutProblems(one, OPTS), ['Walking skeleton: S01 lists fewer than 2 modules in Public functions']);

  const twice = phase([
    card(skeleton({ functions: [RATES, 'src/rates.mjs: regions() -> string[]'] })),
    card(rates()),
    card(tax({ files: 'edit `src/x.mjs`' })),
  ]);
  assert.deepEqual(cutProblems(twice, OPTS), ['Walking skeleton: S01 lists fewer than 2 modules in Public functions']);
});

test('a module Card must depend on the skeleton, directly or through another Card', () => {
  const none = phase([card(skeleton()), card(rates({ depends: 'none' })), card(tax())]);
  assert.deepEqual(cutProblems(none, OPTS), ['Walking skeleton: S02 must depend on S01']);

  const chain = phase([card(skeleton()), card(rates()), card(tax({ depends: 'S02' }))]);
  assert.deepEqual(cutProblems(chain, OPTS), []);
});

test('two module Cards that name one file are reported once, as the later Card spells it', () => {
  const shared = phase([
    card(skeleton()),
    card(rates({ files: 'edit `src/rates.mjs`; edit `src/shared.mjs`' })),
    card(tax({ files: 'edit `src/tax.mjs`; edit `src/shared.mjs`' })),
  ]);
  assert.deepEqual(cutProblems(shared, OPTS), ['Walking skeleton: S02 and S03 both name src/shared.mjs in Files']);
});

test('a skeleton that is not the first build Card is reported', () => {
  const late = phase([card(rates({ depends: 'none' })), card(skeleton()), card(tax())]);
  assert.deepEqual(cutProblems(late, OPTS), ['Walking skeleton: S01 is not the first build Card']);
});

test('a setup Card before the skeleton does not count as a build Card', () => {
  const after = phase([
    card({ id: 'S04', kind: 'setup', scenarios: [], files: 'edit `src/report.mjs`' }),
    card(skeleton()),
    card(rates()),
    card(tax()),
  ]);
  assert.deepEqual(cutProblems(after, OPTS), []);
});

test("the command's file is matched by case only when Git ignores case", () => {
  const text = phase([card(skeleton()), card(rates()), card(tax({ files: 'edit `src/tax.mjs`; edit `BIN/CLI.mjs`' }))]);
  assert.deepEqual(cutProblems(text, { lane: 'standard', ignoreCase: true }), [
    "Walking skeleton: S03 names the command's file BIN/CLI.mjs",
  ]);
  assert.deepEqual(cutProblems(text, { lane: 'standard', ignoreCase: false }), []);
});

test('a build Card that names no module of the skeleton is checked for nothing', () => {
  const other = phase([
    card(skeleton()),
    card(rates()),
    card(tax()),
    card({ id: 'S04', depends: 'none', scenarios: ['R9-04 (unit)'], files: 'edit `docs/notes.md`' }),
  ]);
  assert.deepEqual(cutProblems(other, OPTS), []);
});

const NO_ACCEPTANCE = ['Walking skeleton: S01 owns no acceptance Scenario'];
const whole = (over = {}) => phase([card(skeleton(over)), card(rates()), card(tax())]);
const edited = (from, to) => whole().replace(from, to);

test('requirement and question IDs of any length name a Scenario', () => {
  for (const scenario of ['R10-01 (acceptance)', 'Q-ab (acceptance)']) {
    assert.deepEqual(cutProblems(whole({ scenarios: [scenario] }), OPTS), [], scenario);
  }
  assert.deepEqual(cutProblems(whole({ scenarios: ['Q-ab (unit)'] }), OPTS), NO_ACCEPTANCE);
});

test('an ID in the middle of a Scenario line is not a Scenario', () => {
  const text = whole({ scenarios: ['R9-01 (unit): it lists\n    the entry - R9-05'] });
  assert.deepEqual(cutProblems(text, OPTS), NO_ACCEPTANCE);
});

test('spaces around the kind of a Scenario are ignored', () => {
  assert.deepEqual(cutProblems(whole({ scenarios: ['R9-01 ( acceptance )'] }), OPTS), []);
});

test('the Scenarios field starts at its own line, not where another field quotes it', () => {
  assert.deepEqual(cutProblems(edited('S01 works.', 'S01 fills - **Scenarios:**'), OPTS), []);
});

test('the Scenarios field may be the first line after the heading', () => {
  const text = edited(/run\n\n([\s\S]*?)(- \*\*Scenarios:\*\*\n.*\n)/, 'run\n$2$1');
  assert.deepEqual(cutProblems(text, OPTS), []);
});

test('a skeleton with no Scenarios field owns no acceptance Scenario', () => {
  const text = edited(/- \*\*Scenarios:\*\*\n.*\n/, '').replace('run\n\n', 'run\n\n  - R9-01 (acceptance)\n');
  assert.deepEqual(cutProblems(text, OPTS), NO_ACCEPTANCE);
});

test('the Scenarios field ends at the next field', () => {
  const text = whole({ scenarios: ['R9-01 (unit)'] }).replace('add dependencies', 'add\n  - R9-05 (acceptance)');
  assert.deepEqual(cutProblems(text, OPTS), NO_ACCEPTANCE);
});

test('a skeleton with no Tier line is not Tier senior', () => {
  assert.deepEqual(cutProblems(edited('- **Tier:** senior - pinned\n', ''), OPTS), [
    'Walking skeleton: S01 is not Tier senior',
  ]);
});

test('a module path matches with backslashes or with a space before its colon', () => {
  const functions = ['src\\rates.mjs: rate(region) -> number', 'src/tax.mjs : tax(total) -> number'];
  assert.deepEqual(cutProblems(whole({ functions }), OPTS), []);
});

test('a listed module that the skeleton does not have in Files does not count', () => {
  const text = whole({ files: 'create `bin/cli.mjs`; create `src/rates.mjs`' });
  assert.deepEqual(cutProblems(text, OPTS), ['Walking skeleton: S01 lists fewer than 2 modules in Public functions']);
});

test("the command's file may stand in backticks in the title", () => {
  const text = phase([
    card(skeleton({ title: 'Walking skeleton: `bin/cli.mjs` run' })),
    card(rates({ files: 'edit `src/rates.mjs`; edit `bin/cli.mjs`' })),
    card(tax()),
  ]);
  assert.deepEqual(cutProblems(text, OPTS), ["Walking skeleton: S02 names the command's file bin/cli.mjs"]);
});

test("a title word that the skeleton does not have in Files is not the command's file", () => {
  const text = phase([
    card(skeleton({ title: 'Walking skeleton: bin/other.mjs run' })),
    card(rates({ files: 'edit `src/rates.mjs`; edit `bin/other.mjs`' })),
    card(tax()),
  ]);
  assert.deepEqual(cutProblems(text, OPTS), []);
});
