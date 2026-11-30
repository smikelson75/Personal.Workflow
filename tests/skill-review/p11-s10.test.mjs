import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '..', '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

const SKILL = '.github/skills/skill-review/SKILL.md';
const SKILL_README = '.github/skills/skill-review/README.md';

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const SETUP_COMMANDS = ['setup-input', 'setup-draft', 'setup-approve'];
const SEARCH_COMMANDS = ['search-input', 'search-show'];
const FINDINGS_FIELDS = [
  'reviews', 'causes', 'observations', 'notProposed', 'heading', 'start', 'change', 'dismiss', 'match', 'kind',
];

const assertHolds = (text, marker, file) => assert.ok(text.includes(marker), `${file} does not hold: ${marker}`);

// A phrase can wrap across lines, so runs of whitespace count as one space.
const flat = (text) => text.replace(/\s+/g, ' ');
const assertHoldsPhrase = (marker) => assertHolds(flat(read(SKILL)), marker, SKILL);

// Inline code spans, each with its offset. Backslash continuations are joined first.
function code(text) {
  const joined = text.replace(FRONTMATTER, '').replace(/[ \t]\\\n[ \t]*/g, ' ');
  const spans = [];
  let fenced = false;
  let at = 0;
  for (const line of joined.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    else if (!fenced) for (const m of line.matchAll(/`([^`]+)`/g)) spans.push({ at: at + m.index, text: m[1].trim() });
    at += line.length + 1;
  }
  return { joined, spans };
}

const spanOf = ({ spans }, command) => spans.find((s) => new RegExp(`^${command}(?![\\w-])(?=\\s|$)`).test(s.text));

// Offset of the first `skill-review.mjs <command>` or code span that starts with the command.
function firstUse(c, command) {
  const found = [];
  const cli = new RegExp(`skill-review\\.mjs["']?[ \\t]+${command}(?![\\w-])`).exec(c.joined);
  if (cli) found.push(cli.index);
  const span = spanOf(c, command);
  if (span) found.push(span.at);
  return found.length ? Math.min(...found) : -1;
}

function assertFirstUseOrder(c, commands) {
  const uses = commands.map((command) => ({ command, at: firstUse(c, command) }));
  const missing = uses.filter((u) => u.at === -1).map((u) => u.command);
  assert.deepEqual(missing, [], `commands not named as skill-review.mjs <command> or in a code span: ${missing.join(', ')}`);
  const order = [...uses].sort((a, b) => a.at - b.at).map((u) => u.command);
  assert.deepEqual(order, commands, `first-use order is: ${order.join(', ')}`);
}

// The level-2 sections of a Markdown text. A heading line inside a fenced block does not start a section.
function sections(text) {
  const out = [[]];
  let fenced = false;
  for (const line of text.replace(FRONTMATTER, '').split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    else if (!fenced && /^## /.test(line)) out.push([]);
    out[out.length - 1].push(line);
  }
  return out.map((lines) => lines.join('\n'));
}

test('[R78-32] the skill names the setup commands in first-use order, each in a code span', () => {
  const c = code(read(SKILL));
  const unspanned = SETUP_COMMANDS.filter((command) => !spanOf(c, command));
  assert.deepEqual(unspanned, [], `commands not named in a code span: ${unspanned.join(', ')}`);
  assertFirstUseOrder(c, SETUP_COMMANDS);
});

test('[R78-33] the skill reads only the hand reviews, names findings.json, and approves only on approve all', () => {
  assertHoldsPhrase('Read only docs/research/incubate-session-review.md');
  assertHoldsPhrase('findings.json');
  assertHoldsPhrase('Only the answer `approve all` runs `setup-approve');
});

test('[R78-34] the skill holds every findings.json field name', () => {
  // Only the sections about findings.json count: other files of the skill use some of the same names.
  const about = sections(read(SKILL)).filter((s) => s.includes('findings.json')).join('\n');
  const missing = FINDINGS_FIELDS.filter((name) => !about.includes(`"${name}"`) && !about.includes(`\`${name}\``));
  assert.deepEqual(
    missing,
    [],
    `${SKILL} sections that name findings.json do not hold these field names (as "name" or \`name\`): ${missing.join(', ')}`,
  );
});

test('[R79-15] the skill names the search commands in first-use order and dispatches with only the search folder path', () => {
  assertFirstUseOrder(code(read(SKILL)), SEARCH_COMMANDS);
  assertHoldsPhrase('general-purpose');
  assertHoldsPhrase('instructions.md');
  assertHoldsPhrase('only the search folder path');
});

test('[R79-16] the skill drops the not-built-yet text and its argument-hint holds <statement> and setup', () => {
  const text = read(SKILL);
  assert.ok(!flat(text).includes('is not built yet'), `${SKILL} still holds: is not built yet`);
  const frontmatter = FRONTMATTER.exec(text)?.[1] ?? '';
  const hint = /^argument-hint:[ \t]*(.*)$/m.exec(frontmatter)?.[1] ?? '';
  assertHolds(hint, '<statement>', `${SKILL} argument-hint`);
  assertHolds(hint, 'setup', `${SKILL} argument-hint`);
});

test('[R80-04] the skill holds that a deep candidate cannot be reviewed again', () => {
  assertHoldsPhrase('it cannot be reviewed again');
});

test('[R79-17] the skill README names setup and <statement>', () => {
  const own = read(SKILL_README);
  assert.match(own, /(?<![\w-])setup(?![\w-])/, `${SKILL_README} does not name setup`);
  assertHolds(own, '<statement>', SKILL_README);
});
