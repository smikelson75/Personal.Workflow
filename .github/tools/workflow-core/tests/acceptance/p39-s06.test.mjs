import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = '.github/skills/work-planner/SKILL.md';
const PULL = '.github/skills/pull-work/SKILL.md';
const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';
const AGENT = '.github/agents/planner.agent.md';
const UI = '.github/user-interaction.md';

function section(file, heading) {
  const all = lines(file);
  const level = heading.match(/^#+/)[0].length;
  const start = all.findIndex((l) => l.startsWith(heading));
  assert.ok(start >= 0, `${file} has section ${heading}`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    const m = all[i].match(/^(#+) /);
    if (m && m[1].length <= level) { end = i; break; }
  }
  return all.slice(start, end);
}

function includesAll(line, markers, where) {
  for (const m of markers) {
    assert.ok(line.includes(m), `${where} lacks marker: ${m}`);
  }
}

function bullet(label) {
  const found = section(PLANNER, '## Card Check').filter((l) => l.startsWith(label));
  assert.equal(found.length, 1, `## Card Check has one bullet starting "${label}"`);
  return found[0];
}

function skeleton() {
  const all = lines(FORMAT);
  const sk = all.findIndex((l) => l.startsWith('## Skeleton'));
  assert.ok(sk >= 0, 'PHASE-FORMAT has ## Skeleton');
  const open = all.findIndex((l, i) => i > sk && l.startsWith('```'));
  assert.ok(open >= 0, 'Skeleton has an opening fence');
  const close = all.findIndex((l, i) => i > open && l.startsWith('```'));
  assert.ok(close > open, 'Skeleton has a closing fence');
  return all.slice(open + 1, close);
}

test('[R174-21] Phase Review has 0a. Card Check: between 0. Planning sweeps: and step 1, naming ## Card Check', () => {
  const review = section(PLANNER, '### Phase Review');
  const zero = review.findIndex((l) => l.startsWith('0. Planning sweeps:'));
  assert.ok(zero >= 0, 'Phase Review has a line starting "0. Planning sweeps:"');
  const card = review.findIndex((l) => l.startsWith('0a. Card Check:'));
  assert.ok(card >= 0, 'Phase Review has a line starting "0a. Card Check:"');
  const one = review.findIndex((l) => l.startsWith('1. '));
  assert.ok(card > zero, '0a. Card Check: stands after 0. Planning sweeps:');
  assert.ok(card < one, '0a. Card Check: stands before the first "1. " line');
  assert.ok(review[card].includes('## Card Check'), '0a. Card Check: line lacks ## Card Check');
});

test('[R174-22] Plan step 5 names ## Card Check and --setup', () => {
  const step = section(PLANNER, '### Plan').find((l) => l.startsWith('5. '));
  assert.ok(step, 'Plan has step 5');
  includesAll(step, ['## Card Check', '--setup'], 'Plan step 5');
});

test('[R174-23] Card Check bullets Due, Dispatch, Report hold their commands and markers', () => {
  includesAll(bullet('- Due:'), ['node .github/skills/work-planner/scripts/card-review.mjs due <slug> <PNN>'], 'Due bullet');
  includesAll(bullet('- Dispatch:'), ['card-reviewer', '.workflow/language.md'], 'Dispatch bullet');
  includesAll(bullet('- Report:'), ['card-review.mjs report <slug> <PNN> <report-file> <SNN>...', 'Card Check report unusable:'], 'Report bullet');
});

test('[R174-24] planner.agent.md Checkpoint line holds Card Check, card-reviewer, and --setup', () => {
  const line = lines(AGENT).find((l) => l.startsWith('- Checkpoint:'));
  assert.ok(line, 'planner.agent.md has a "- Checkpoint:" line');
  includesAll(line, ['Card Check', 'card-reviewer', '--setup'], 'Checkpoint line');
});

test('[R175-04] Card Check Contradiction bullet holds held, planned, /behavior-spec <slug>, no acceptance case', () => {
  includesAll(bullet('- Contradiction:'), ['held', 'planned', '/behavior-spec <slug>', 'no acceptance case'], 'Contradiction bullet');
});

test('[R175-05] pull-work Next: phase review line also holds held by a contradiction', () => {
  const found = lines(PULL).filter((l) => l.includes('other `planned` cards remain') && l.includes('Next: phase review PNN'));
  assert.ok(found.length >= 1, 'pull-work has a line with "other `planned` cards remain" and "Next: phase review PNN"');
  assert.ok(found[0].includes('held by a contradiction'), 'that line lacks: held by a contradiction');
});

test('[R176-05] Card Check Fix pass, Disputed, Developer change bullets hold their markers', () => {
  includesAll(bullet('- Fix pass:'), ['one pass', 'card-review.mjs record <slug> <PNN> <SNN>...', 'not checked again'], 'Fix pass bullet');
  includesAll(bullet('- Disputed:'), ['Disputed: <SNN> <field> - ', 'no acceptance case'], 'Disputed bullet');
  includesAll(bullet('- Developer change:'), ['--recheck', 'Recheck: <SNN> - '], 'Developer change bullet');
});

test('[R176-06] user-interaction Checkpoint has an Unresolved Cards bullet with disputed, named item, contradiction', () => {
  const found = section(UI, '## Checkpoint').filter((l) => l.startsWith('- **Unresolved Cards:**'));
  assert.equal(found.length, 1, 'Checkpoint has one bullet starting "- **Unresolved Cards:**"');
  includesAll(found[0], ['disputed', 'named item', 'contradiction'], 'Unresolved Cards bullet');
});

test('[R178-08] Card Check Ready bullet and Phase Review step 2 hold their markers', () => {
  includesAll(bullet('- Ready:'), ['card-review.mjs ready <slug> <PNN>', 'Checkpoint ready:'], 'Ready bullet');
  const step = section(PLANNER, '### Phase Review').find((l) => l.startsWith('2. '));
  assert.ok(step, 'Phase Review has step 2');
  includesAll(step, ['Card Check', 'Planning sweeps'], 'Phase Review step 2');
});

test('[R178-09] PHASE-FORMAT Phase Header and Skeleton hold the Card Check lines', () => {
  const header = section(FORMAT, '## Phase Header');
  assert.ok(header.some((l) => l.startsWith('- **Card Check:** <n> Cards checked (<SNN>[, ...]); <f> faults fixed (<SNN>[, ...]); <u> unresolved')),
    'Phase Header lacks the "- **Card Check:** <n> Cards checked ..." line');
  assert.ok(header.some((l) => l.includes('<SNN>: disputed - ')), 'Phase Header lacks <SNN>: disputed - ');
  assert.ok(header.some((l) => l.includes('<SNN>[, <SNN>...]: contradiction - ')), 'Phase Header lacks <SNN>[, <SNN>...]: contradiction - ');
  assert.ok(skeleton().includes('- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved'),
    'Skeleton lacks the Card Check line');
});

test('[R92-14] Card Check Failed twice bullet holds its markers', () => {
  includesAll(bullet('- Failed twice:'), [
    'Card Check failed: <cause>', 'Next', 'unchanged',
    'Continue: run /work-planner <slug> in a fresh Conversation.',
  ], 'Failed twice bullet');
});

test('[R145-10] Card Check Bounds bullet holds never and phase-lead', () => {
  includesAll(bullet('- Bounds:'), ['never', 'phase-lead'], 'Bounds bullet');
});

test('[Q-bounded-card-check] Card Check Bounds bullet holds the four bounds', () => {
  includesAll(bullet('- Bounds:'), ['1 check', 'at most 1 fix pass', 'at most 1 recheck', '1 new dispatch'], 'Bounds bullet');
});

test('[Q-clean-handoff-card-check] Clean handoff line holds Card Check, failed twice, and keeps its exceptions', () => {
  const found = lines(PLANNER).filter((l) => l.startsWith('Clean handoff:'));
  assert.equal(found.length, 1, 'the skill has one line starting "Clean handoff:"');
  includesAll(found[0], ['Card Check', 'failed twice', 'git status --porcelain', 'R134', 'R99'], 'Clean handoff line');
});
