import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const PLANNER = 'core/skills/work-planner/SKILL.md';
const FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const ENGINEERS = ['core/agents/junior-engineer.agent.md', 'core/agents/senior-engineer.agent.md'];
const REVIEWERS = ['core/agents/code-review.agent.md', 'core/agents/phase-lead.agent.md'];
const COMMAND = 'focused-lint.mjs format <slug> <PNN> <SNN>';
const MESSAGE = 'style(<slug>): format files for SNN';

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `${heading} missing in ${path}`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex((line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(sectionLines, prefix) {
  const found = sectionLines.filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `expected exactly one line starting ${prefix}, found ${found.length}`);
  return found[0];
}

const plain = (text) => text.replace(/`/g, '').toLowerCase();
const hasWord = (text, marker) => plain(text).includes(plain(marker));
const hasExit = (text, code) => new RegExp(`\\bexit ${code}\\b`).test(plain(text));

function assertCommitRow(path) {
  const rows = section(path, '## Commits').filter((line) => line.startsWith('|'));
  assert.ok(rows.length > 0, `no Commits table in ${path}`);
  assert.ok(rows.some((row) => row.includes(MESSAGE)), `no Commits row in ${path} names ${MESSAGE}`);
}

test('[R194-22] pull-work Dispatch has one Formatting line after Lint setup, and Commits names the formatting commit', () => {
  const dispatch = section(PULL, '## Dispatch');
  const line = only(dispatch, '- Formatting:');
  only(dispatch, '- Lint setup:');
  const setup = dispatch.findIndex((l) => l.startsWith('- Lint setup:'));
  assert.equal(dispatch.indexOf(line), setup + 1, 'Formatting line is not directly after the Lint setup line');
  assert.ok(line.includes(COMMAND), `line lacks ${COMMAND}`);
  assert.ok(hasWord(line, 'every Dispatch'), 'line lacks "every Dispatch"');
  assert.ok(hasWord(line, 'parallel batch'), 'line lacks "parallel batch"');
  assert.ok(hasWord(line, 'done-when.mjs before'), 'line lacks "done-when.mjs before"');
  assert.ok(hasExit(line, 1), 'line lacks "Exit 1"');
  assert.ok(hasExit(line, 3), 'line lacks "exit 3"');
  assertCommitRow(PULL);
  const lock = only(section(PULL, '## Commits'), 'Moving the lock takes two commits');
  assert.ok(hasWord(lock, 'formatting commit'), 'Moving the lock line lacks "formatting commit"');
});

test('[R194-23] work-planner Setup Build starts its list with a Formatting line, and Commits names the formatting commit', () => {
  const line = section(PLANNER, '### Setup Build').find((l) => /^\s*([-*]|\d+\.) /.test(l));
  assert.ok(line, 'Setup Build has no list line');
  assert.ok(line.startsWith('- Formatting:'), 'first list line of Setup Build does not start with "- Formatting:"');
  assert.ok(line.includes(COMMAND), `line lacks ${COMMAND}`);
  assert.ok(hasExit(line, 3), 'line lacks "exit 3"');
  assert.ok(hasWord(line, 'git status --porcelain'), 'line lacks "git status --porcelain"');
  assertCommitRow(PLANNER);
});

test('[R194-24] pull-work Review has one Formatting commits line, and code-review and phase-lead name Review part:', () => {
  const line = only(section(PULL, '## Review'), '- Formatting commits:');
  assert.ok(line.includes('Review part:'), 'line lacks "Review part:"');
  for (const path of REVIEWERS) {
    assert.ok(lines(path).some((l) => l.includes('Review part:')), `${path} does not name "Review part:"`);
  }
});

test('[R194-25] PHASE-FORMAT Pre-Dispatch Check names the format command and commit, and each engineer has one Line pointers line', () => {
  const check = section(FORMAT, '## Pre-Dispatch Check');
  assert.ok(
    check.some((line) => line.includes('focused-lint.mjs format')),
    'no Pre-Dispatch Check line names focused-lint.mjs format',
  );
  assert.ok(
    check.some((line) => line.includes('Patterns') && line.includes('style(<slug>): format files for')),
    'no Pre-Dispatch Check line naming Patterns also names style(<slug>): format files for',
  );
  for (const path of ENGINEERS) {
    const found = lines(path).filter((line) => line.startsWith('- **Line pointers:**'));
    assert.equal(found.length, 1, `expected exactly one Line pointers line in ${path}, found ${found.length}`);
  }
});
