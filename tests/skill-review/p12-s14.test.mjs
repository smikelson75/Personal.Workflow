import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '..', '..');
const SKILL = '.github/skills/fix-cause/SKILL.md';
const RULES = '.github/user-interaction.md';

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const END_TURN = /\bend(s|ing)? (the|your|this) turn\b/i;

const readSkill = () => readFileSync(join(REPO, SKILL), 'utf8').replace(/\r\n/g, '\n');

// The skill body as code spans, fenced lines, level-2 sections, prose blocks, and sentences, each with its offset.
// A block is a paragraph or one list item; its wrapped lines count as one line.
function parse(text) {
  const body = text.replace(FRONTMATTER, '').replace(/[ \t]\\\n[ \t]*/g, ' ');
  const code = [];
  const headings = [];
  const blocks = [];
  let fenced = false;
  let open = null;
  let at = 0;
  for (const line of body.split('\n')) {
    const end = at + line.length;
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      open = null;
    } else if (fenced) {
      code.push({ at, text: line.trim() });
    } else {
      for (const m of line.matchAll(/`([^`]+)`/g)) code.push({ at: at + m.index, text: m[1].trim() });
      if (/^## /.test(line)) headings.push({ at, title: line.slice(3).trim() });
      if (!line.trim()) {
        open = null;
      } else if (/^#{1,6} /.test(line)) {
        blocks.push({ at, end, text: line.trim() });
        open = null;
      } else if (!open || /^\s*([-*+]|\d+\.|[a-z]\.|\|)\s/.test(line)) {
        open = { at, end, text: line.trim() };
        blocks.push(open);
      } else {
        open.text += ` ${line.trim()}`;
        open.end = end;
      }
    }
    at = end + 1;
  }
  const sections = headings.map((h, i) => ({ ...h, end: headings[i + 1]?.at ?? body.length }));
  const sentences = blocks.flatMap((b) => b.text.split(/(?<=[.!?])\s+/).map((s) => ({ at: b.at, end: b.end, text: s })));
  return { body, code, sections, blocks, sentences };
}

// Each place that runs `command`: a code span or fenced line that starts with it or follows skill-review.mjs.
// `args` counts its arguments, with a quoted or <placeholder> argument counted once.
function uses(doc, command) {
  const re = new RegExp(`(?:^|skill-review\\.mjs["']?[ \\t]+)${command}(?![\\w-])(.*)$`);
  return doc.code.flatMap((c) => {
    const m = re.exec(c.text);
    if (!m) return [];
    let rest = m[1].replace(/"[^"]*"|'[^']*'/g, 'X');
    for (let before = ''; before !== rest; ) {
      before = rest;
      rest = rest.replace(/<[^<>]*>/g, 'X');
    }
    return [{ at: c.at, args: rest.split(/\s+/).filter(Boolean).length }];
  });
}

const holding = (items, patterns) => items.filter((item) => patterns.every((p) => p.test(item.text)));

// The items that match every pattern; fails when there is none.
function assertSome(items, patterns, what) {
  const found = holding(items, patterns);
  assert.ok(found.length > 0, `${SKILL} does not state: ${what} (${patterns.join(' and ')})`);
  return found;
}

// The one "## Checkpoint" section, with its own text, blocks, and sentences.
function checkpointSection(doc) {
  const found = doc.sections.filter((s) => /^Checkpoint\b/.test(s.title));
  assert.equal(found.length, 1, `${SKILL}: expected exactly one "## Checkpoint" heading, found ${found.length}`);
  const [section] = found;
  const inside = (item) => item.at >= section.at && item.at < section.end;
  return {
    text: doc.body.slice(section.at, section.end),
    blocks: doc.blocks.filter(inside),
    sentences: doc.sentences.filter(inside),
  };
}

test('[R68-19] fix-cause shows the fix-list output, asks which Causes to fix, and ends the turn before the plan file', () => {
  const doc = parse(readSkill());

  const list = uses(doc, 'fix-list')[0];
  assert.ok(list, `${SKILL} does not run fix-list`);
  const plan = uses(doc, 'fix-plan').find((u) => u.args >= 1 && u.at > list.at);
  assert.ok(plan, `${SKILL} does not run fix-plan on the plan file after fix-list`);
  const shape = doc.body.indexOf('{"picks"');
  assert.ok(shape > list.at, `${SKILL} does not hold the plan file shape {"picks" after fix-list`);
  const written = Math.min(shape, plan.at);

  // Only the text between the fix-list run and the plan file counts.
  const between = (item) => item.end > list.at && item.at < written;
  const sentences = doc.sentences.filter(between);

  const asks = assertSome(
    sentences,
    [/\bask(s|ing)?\b/i, /\bwhich\b[^.?!]*(\bCauses?\b|C<nn>)/i],
    'between fix-list and the plan file, ask the Developer which Causes to fix',
  );
  const shows = assertSome(
    sentences.filter((s) => !s.text.includes('nothing to fix')),
    [/\b(show|display)(s|ing)?\b/i, /\b(output|list|lines?|Causes?)\b/i],
    'between fix-list and the plan file, show the fix-list output',
  );
  const ends = assertSome(sentences, [END_TURN], 'between fix-list and the plan file, end the turn');

  const ask = asks.find((a) => shows.some((s) => s.at <= a.at) && ends.some((e) => e.at >= a.at));
  assert.ok(ask, `${SKILL}: the order must be show the output, ask which Causes to fix, then end the turn`);
});

test('[R69-13] the Checkpoint shows each fix-plan block unchanged and names every line of it', () => {
  const checkpoint = checkpointSection(parse(readSkill()));

  for (const marker of [
    'Part:',
    'Change:',
    'Cause:',
    'Confidence:',
    'Correlation:',
    'Track record:',
    'Can go wrong:',
    'Can go right:',
  ]) {
    assert.ok(checkpoint.text.includes(marker), `${SKILL} ## Checkpoint does not name: ${marker}`);
  }
  assert.ok(checkpoint.text.includes('fix-plan'), `${SKILL} ## Checkpoint does not name: fix-plan`);
  assertSome(
    checkpoint.sentences,
    [
      /\b(show|display|present|print)(s|ing)?\b/i,
      /\b(blocks?|output|lines)\b/i,
      /\bunchanged\b|\bword[ -]for[ -]word\b|\bverbatim\b|\bexactly as\b/i,
    ],
    'in ## Checkpoint, show the fix-plan block of each pick unchanged',
  );
});

test('[R69-14] the Checkpoint follows the shared rules and reruns fix-plan for a changed pick', () => {
  const text = readSkill();
  const checkpoint = checkpointSection(parse(text));

  assert.ok(checkpoint.text.includes(RULES), `${SKILL} ## Checkpoint does not hold: ${RULES}`);
  assert.doesNotMatch(
    text,
    /name the picks to reject/i,
    `${SKILL} still asks to name the picks to reject, which is not the shared Checkpoint question`,
  );
  assertSome(checkpoint.blocks, [/\bone (bundled )?question\b/i], 'in ## Checkpoint, ask one question');
  assertSome(
    checkpoint.sentences,
    [/\bapproves? all\b/i, /\bnames?\b/i],
    'in ## Checkpoint, approve all or name items',
  );
  assertSome(
    checkpoint.blocks,
    [/\bnamed?\b/i, /\bdiscuss/i, /\bone at a time\b/i],
    'in ## Checkpoint, discuss each named item one at a time',
  );
  assertSome(
    checkpoint.blocks,
    [/\bchanged and approved\b/i, /\brejected\b/i],
    'in ## Checkpoint, each named item ends approved, changed and approved, or rejected',
  );
  assertSome(
    checkpoint.blocks,
    [/\bchange(d|s)?\b/i, /\bplan file\b/i, /(?<![\w-])fix-plan(?![\w-])/, /\bagain\b|\bre-?runs?\b/i],
    'in ## Checkpoint, a changed pick updates the plan file and runs fix-plan again',
  );
});

test('[R70-18] on an unplanned change fix-cause asks the Developer to clear the paths and waits before it goes on', () => {
  const doc = parse(readSkill());

  const rule = holding(doc.blocks, [/check-failed:/, /unplanned change:/])[0];
  assert.ok(rule, `${SKILL} has no paragraph or list item that holds both check-failed: and unplanned change:`);
  // The rule runs from that block to the end of its level-2 section.
  const section = doc.sections.find((s) => rule.at >= s.at && rule.at < s.end);
  const end = section?.end ?? doc.body.length;
  const inRule = (item) => item.at >= rule.at && item.at < end;
  const blocks = doc.blocks.filter(inRule);
  const sentences = doc.sentences.filter(inRule);

  assertSome(sentences, [/\b(show|display|print)(s|ing)?\b/i, /\bpaths?\b/i], 'on an unplanned change, show the paths');
  assertSome(
    sentences,
    [/\bask(s|ing)?\b/i, /\bmoves?\b/i, /\brestores?\b/i],
    'on an unplanned change, ask the Developer to move or restore the paths',
  );
  assertSome(sentences, [END_TURN], 'on an unplanned change, end the turn');
  assertSome(
    sentences,
    [/\b(delete|remove)s? (nothing|none|no (files?|paths?))\b|\b(do not|don't|never|must not)\b[^.]*\bdelet(e|ing)\b/i],
    'on an unplanned change, delete nothing',
  );
  assertSome(
    blocks,
    [
      /(?<![\w-])fix-commit(?![\w-])/,
      /(?<![\w-])fix-finish(?![\w-])/,
      /\bonly (after|when|once|if)\b|\buntil\b|\b(not|never|no)\b[^.]*\bbefore\b/i,
      /\bgone\b|\bmoved\b|\brestored\b|\bclean\b/i,
    ],
    'run the next fix-commit or fix-finish only after the paths are gone',
  );
});
