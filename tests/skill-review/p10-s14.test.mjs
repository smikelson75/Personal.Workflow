import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '..', '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

const SKILL = '.github/skills/skill-review/SKILL.md';
const SKILL_README = '.github/skills/skill-review/README.md';
const README = 'README.md';

const COMMANDS = ['pool', 'pick', 'review-input', 'lock', 'recheck', 'recheck-lock', 'observation-review', 'approve'];
const RETIRED = ['prepare', 'slice', 'finish'];

const assertHolds = (text, marker, file) => assert.ok(text.includes(marker), `${file} does not hold: ${marker}`);

// Inline code spans and fenced block lines, each with its offset. Backslash continuations are joined first.
function code(text) {
  const joined = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/[ \t]\\\n[ \t]*/g, ' ');
  const spans = [];
  const fencedLines = [];
  let fenced = false;
  let at = 0;
  for (const line of joined.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    else if (fenced) fencedLines.push({ at, text: line.trim() });
    else for (const m of line.matchAll(/`([^`]+)`/g)) spans.push({ at: at + m.index, text: m[1].trim() });
    at += line.length + 1;
  }
  return { joined, spans, fencedLines };
}

// Offset of the first `skill-review.mjs <command>` or code span that starts with the command.
// `approve all` is the Developer's answer, so it does not name the approve command.
function firstUse({ joined, spans }, command) {
  const end = command === 'approve' ? '(?!\\s+all\\b)(?![\\w-])' : '(?![\\w-])';
  const found = [];
  const cli = new RegExp(`skill-review\\.mjs["']?[ \\t]+${command}${end}`).exec(joined);
  if (cli) found.push(cli.index);
  const inSpan = new RegExp(`^${command}${end}(?=\\s|$)`);
  const span = spans.find((s) => inSpan.test(s.text));
  if (span) found.push(span.at);
  return found.length ? Math.min(...found) : -1;
}

test('[R52-43] the skill names the new commands in first-use order and uses no retired command', () => {
  const c = code(read(SKILL));
  const uses = COMMANDS.map((command) => ({ command, at: firstUse(c, command) }));
  const missing = uses.filter((u) => u.at === -1).map((u) => u.command);
  assert.deepEqual(missing, [], `commands not named as skill-review.mjs <command> or in a code span: ${missing.join(', ')}`);
  const order = [...uses].sort((a, b) => a.at - b.at).map((u) => u.command);
  assert.deepEqual(order, COMMANDS, `first-use order is: ${order.join(', ')}`);

  const retired = new RegExp(`(?<![\\w-])(${RETIRED.join('|')})(?![\\w-])`);
  const cliRetired = new RegExp(`skill-review\\.mjs["']?[ \\t]+(${RETIRED.join('|')})(?![\\w-])`);
  const offending = [...c.spans, ...c.fencedLines].map((s) => s.text).filter((t) => retired.test(t));
  assert.deepEqual(offending, [], 'code spans or command lines use a retired command');
  assert.doesNotMatch(c.joined, cliRetired);
});

test('[R52-44] the skill holds the no-pick line and the review-failed line', () => {
  const text = read(SKILL);
  assertHolds(text, 'skill-review: no Conversation picked; nothing reviewed', SKILL);
  assertHolds(text, 'skill-review failed: review-failed:', SKILL);
});

test('[R75-24] the skill dispatches skill-reviewer with only the input folder path and passes --pool to observation-review', () => {
  const text = read(SKILL);
  assert.ok(
    text.split('\n').some((l) => /dispatch/i.test(l) && l.includes('`skill-reviewer`')),
    `${SKILL} has no line that dispatches \`skill-reviewer\``,
  );
  assertHolds(text, 'only the input folder path', SKILL);
  const c = code(text);
  const invocation = /(?:^|skill-review\.mjs["']?[ \t]+)observation-review(?![\w-]).*[ \t]--pool(?![\w-])/;
  assert.ok(
    [...c.spans, ...c.fencedLines].some((s) => invocation.test(s.text)),
    `${SKILL} has no observation-review command (code span or command line) that passes --pool`,
  );
});

test('[R76-27] the skill continues the same reviewer with the Recheck files', () => {
  const text = read(SKILL);
  for (const marker of ['the same reviewer', 'recheck-questions.md', 'recheck-answers.json']) {
    assertHolds(text, marker, SKILL);
  }
});

test('[R77-25] the skill holds the Checkpoint rules file, approve all, and the Observation Review files', () => {
  const text = read(SKILL);
  for (const marker of ['.github/user-interaction.md', 'approve all', 'matches.json', 'changes.json', 'rewrites.json', '--rewrites']) {
    assertHolds(text, marker, SKILL);
  }
});

test('[R63-10] the skill never changes the Project Repo and never opens a Conversation Log', () => {
  const text = read(SKILL);
  assertHolds(text, 'Never change the Project Repo', SKILL);
  assertHolds(text, 'Never open a Conversation Log', SKILL);
});

test('[R67-14] the skill holds the home-layout-required line', () => {
  assertHolds(read(SKILL), 'skill-review failed: home-layout-required', SKILL);
});

// A phrase can wrap across lines, so runs of whitespace count as one space.
const assertHoldsPhrase = (marker) => assertHolds(read(SKILL).replace(/\s+/g, ' '), marker, SKILL);

test('[R52-46] the skill asks which skill and asks for one number, R, or none', () => {
  assertHoldsPhrase('ask which skill');
  assertHoldsPhrase('one number, `R`, or `none`');
});

test('[R75-25] the skill never gives the reviewer the lists, the reason, or the Review Record', () => {
  assertHoldsPhrase('never the lists, the reason, or the Review Record');
});

test('[R77-27] the skill limits STE rewrites to 3 and writes nothing on a stop', () => {
  assertHoldsPhrase('at most 3 STE rewrites');
  assertHoldsPhrase('stopping writes nothing');
});

test('[R77-26] the READMEs describe approve and ledger.md and drop the flag-review design', () => {
  const own = read(SKILL_README);
  assert.match(own, /(?<![\w-])approve(?![\w-])/, `${SKILL_README} does not name approve`);
  assertHolds(own, 'ledger.md', SKILL_README);
  for (const [file, text] of [[SKILL_README, own], [README, read(README)]]) {
    for (const marker of ['prepare', 'Depth 0', 'flagged slices']) {
      assert.ok(!text.includes(marker), `${file} still holds: ${marker}`);
    }
  }
});
