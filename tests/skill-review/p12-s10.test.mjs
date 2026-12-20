import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '..', '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

const SKILL = '.github/skills/fix-cause/SKILL.md';
const OLD_SKILL = '.github/skills/apply-observation/SKILL.md';
const PULL_WORK = '.github/skills/pull-work/SKILL.md';
const RUN = 'node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs"';

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

function readSkill() {
  assert.ok(existsSync(join(REPO, SKILL)), `${SKILL} must exist`);
  return read(SKILL);
}

const assertHolds = (text, marker, where = SKILL) => assert.ok(text.includes(marker), `${where} does not hold: ${marker}`);

// The skill body as code spans, fenced lines, level-2 headings, and prose blocks, each with its offset.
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
  return { body, code, headings, sections, blocks, sentences };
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

function assertUsedWithArgs(doc, command, count) {
  assert.ok(
    uses(doc, command).some((u) => u.args >= count),
    `${SKILL} has no ${command} command (code span or command line) with at least ${count} argument(s)`,
  );
}

const holding = (items, ...patterns) => items.filter((item) => patterns.every((p) => p.test(item.text)));

function assertSome(items, patterns, what) {
  assert.ok(holding(items, ...patterns).length > 0, `${SKILL} does not state: ${what} (${patterns.join(' and ')})`);
}

const checkpointHeadings = (doc) => doc.headings.filter((h) => /^Checkpoint\b/.test(h.title));

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : filesUnder(path);
    return [path];
  });
}

test('[R68-16] fix-cause replaces apply-observation and no file under .github names it', () => {
  assert.equal(existsSync(join(REPO, OLD_SKILL)), false, `${OLD_SKILL} must not exist`);
  const docs = ['.github', 'core'].flatMap((d) => [`${d}/agents/README.md`, `${d}/skills/skill-review/README.md`]);
  const naming = [join(REPO, '.github'), join(REPO, 'core')]
    .filter((dir) => existsSync(dir))
    .flatMap((dir) => filesUnder(dir))
    .map((path) => relative(REPO, path).replaceAll('\\', '/'))
    .filter((rel) => !docs.includes(rel))
    .filter((rel) => readFileSync(join(REPO, rel), 'utf8').includes('apply-observation'))
    .sort();
  assert.deepEqual(naming, [], `files under .github/ still hold apply-observation: ${naming.join(', ')}`);

  const frontmatter = FRONTMATTER.exec(readSkill())?.[1] ?? '';
  assert.match(frontmatter, /^name: fix-cause[ \t]*$/m, `${SKILL} frontmatter does not hold: name: fix-cause`);
  assert.match(
    frontmatter,
    /^argument-hint: "\[undo C<nn>\]"[ \t]*$/m,
    `${SKILL} frontmatter does not hold: argument-hint: "[undo C<nn>]"`,
  );
});

test('[R69-10] fix-cause runs fix-list, then fix-plan, then one Checkpoint before any file change', () => {
  const text = readSkill();
  const doc = parse(text);

  assert.match(text, /^Question rules: follow `\.github\/user-interaction\.md`\.$/m, `${SKILL}: Question rules line`);
  const coreLines = text.split('\n').filter((l) => l.startsWith('Core paths:'));
  const pullWorkLines = read(PULL_WORK).split('\n').filter((l) => l.startsWith('Core paths:'));
  assert.deepEqual(coreLines, pullWorkLines, `${SKILL}: Core paths line differs from ${PULL_WORK}`);
  assertHolds(text, RUN);

  const headings = checkpointHeadings(doc);
  assert.equal(headings.length, 1, `${SKILL}: expected exactly one "## Checkpoint" heading, found ${headings.length}`);

  const list = uses(doc, 'fix-list')[0];
  assert.ok(list, `${SKILL} does not run fix-list`);
  assertUsedWithArgs(doc, 'fix-plan', 1);
  assert.ok(
    uses(doc, 'fix-plan').some((u) => u.at > list.at && u.at < headings[0].at),
    `${SKILL}: fix-plan must run after fix-list and before the ## Checkpoint heading`,
  );

  assertSome(
    doc.sentences,
    [/\b(before|until|without|unless)\b/i, /\b(files?|edit(s|ed|ing)?|nothing|anything)\b/i, /approv|checkpoint/i],
    'no file changes before approval',
  );
  assertSome(doc.blocks, [/reject/i, /\bconfirmed\b/i], 'a rejected pick stays confirmed');
});

test('[R70-15] fix-cause edits only the planned files of each approved pick, runs fix-commit, and continues after check-failed', () => {
  const doc = parse(readSkill());
  const checkpoint = checkpointHeadings(doc)[0];
  assert.ok(checkpoint, `${SKILL} has no "## Checkpoint" heading`);

  assertSome(doc.blocks, [/\bapproved\b/i, /\border\b/i, /list/i], 'each approved pick in list order');
  assertSome(
    doc.sentences,
    [/\bedit/i, /\bonly\b/i, /\bfiles\b/i, /\bplan|`files`|\blist(s|ed)\b/i],
    'edit only the files of the pick in the plan',
  );
  assertUsedWithArgs(doc, 'fix-commit', 2);
  assert.ok(
    uses(doc, 'fix-commit').some((u) => u.at > checkpoint.at),
    `${SKILL}: fix-commit must run after the ## Checkpoint heading`,
  );
  assertSome(doc.blocks, [/check-failed/, /\bcontinu|\bnext\b/i], 'continue after check-failed');
});

test('[R71-08] fix-cause runs fix-finish once after the last pick with the committed IDs and shows the full output', () => {
  const doc = parse(readSkill());
  const checkpoint = checkpointHeadings(doc)[0];
  assert.ok(checkpoint, `${SKILL} has no "## Checkpoint" heading`);
  const commit = uses(doc, 'fix-commit').find((u) => u.at > checkpoint.at);
  assert.ok(commit, `${SKILL} does not run fix-commit after the ## Checkpoint heading`);

  assertUsedWithArgs(doc, 'fix-finish', 1);
  assert.ok(
    uses(doc, 'fix-finish').some((u) => u.at > commit.at),
    `${SKILL}: fix-finish must run after fix-commit`,
  );
  assertSome(
    doc.blocks,
    [
      /(?<![\w-])fix-finish(?![\w-])/,
      /\bonce\b/i,
      /\blast (approved )?pick\b|\bafter (all|every|each)\b/i,
      /\bcommitted\b|fix-cause: fixed/i,
    ],
    'after the last pick, run fix-finish once with the committed IDs',
  );
  const finishing = doc.sections.filter((s) => /(?<![\w-])fix-finish(?![\w-])/.test(doc.body.slice(s.at, s.end)));
  const showsAll = /\b(full|whole|complete|entire) output\b|\ball (of )?(its|the|that) output\b|\boutput in full\b|\bevery (output )?line\b/i;
  assert.ok(
    finishing.some((s) => showsAll.test(doc.body.slice(s.at, s.end).replace(/\s+/g, ' '))),
    `${SKILL}: no section that names fix-finish states to show its full output (${showsAll})`,
  );
});

test('[R72-16] undo mode shows a failed fix-undo-check without asking, else waits for approval before fix-undo', () => {
  const doc = parse(readSkill());
  const undo = doc.sections.find((s) => /undo/i.test(s.title));
  assert.ok(undo, `${SKILL} has no level-2 heading for undo mode`);
  const inUndo = (item) => item.at >= undo.at && item.at < undo.end;
  const blocks = doc.blocks.filter(inUndo);
  const sentences = doc.sentences.filter(inUndo);

  assertUsedWithArgs(doc, 'fix-undo-check', 1);
  assertUsedWithArgs(doc, 'fix-undo', 1);
  const check = uses(doc, 'fix-undo-check').find(inUndo);
  assert.ok(check, `${SKILL}: undo mode does not run fix-undo-check`);
  const runs = uses(doc, 'fix-undo').filter((u) => inUndo(u) && u.at > check.at);
  assert.ok(runs.length > 0, `${SKILL}: undo mode does not run fix-undo after fix-undo-check`);

  const undoText = doc.body.slice(undo.at, undo.end);
  assertHolds(undoText, 'shared-commit', `${SKILL} undo mode`);
  assertSome(
    blocks,
    [
      /fix-cause failed:/,
      /\b(show|print|display)/i,
      /\bstop|\bno approval\b|\bwithout (asking|approval)\b|\b(not|never) ask|\bask(s)? (for )?(no|nothing)\b/i,
    ],
    'undo mode shows a fix-cause failed: line and asks for no approval',
  );

  const lastRun = runs[runs.length - 1].at;
  const statement = doc.blocks
    .filter((b) => b.end > check.at && b.at <= lastRun && !b.text.includes('fix-cause failed:'))
    .map((b) => b.text)
    .join(' ');
  for (const word of [/(?<![\w-])part(?![\w-])/i, /(?<![\w-])commit(?![\w-])/i, /(?<![\w-])cause(?![\w-])/i]) {
    assert.match(statement, word, `${SKILL}: undo mode does not state the Part, commit, and Cause before fix-undo (${word})`);
  }

  const waits = holding(sentences, /\bwait|\bend (the|your) turn\b/i, /approv/i);
  assert.ok(
    waits.some((w) => w.end > check.at && runs.some((r) => r.at > w.at)),
    `${SKILL}: undo mode must wait for approval after fix-undo-check and before fix-undo`,
  );
  assertSome(
    sentences,
    [/declin|reject|refus|\b(not|never) approve/i, /\bnothing\b|\bno (changes?|files?)\b/i],
    'a decline changes nothing',
  );
});

test('[Q-ste-11] fix-cause states 25 words, 6 sentences, and at most 3 rewrites before the STE check failed line', () => {
  const doc = parse(readSkill());
  assertSome(doc.blocks, [/\b25 words\b/i], 'at most 25 words per sentence');
  assertSome(doc.blocks, [/\b6 sentences\b/i], 'at most 6 sentences');
  const limits = holding(
    doc.sentences,
    /rewrit/i,
    /\b(at most|up to|no more than|maximum( of)?|after)\b[^.]*\b(3|three)\b|\b(3|three)\b[^.]*\b(at most|maximum)\b/i,
  );
  assert.ok(limits.length > 0, `${SKILL} does not state: at most 3 rewrites`);
  assert.ok(
    limits.some((limit) => {
      const section = doc.sections.find((s) => limit.at >= s.at && limit.at < s.end);
      const scope = section ? doc.body.slice(section.at, section.end) : doc.body.slice(0, doc.sections[0]?.at);
      return scope.replace(/\s+/g, ' ').includes('STE check failed');
    }),
    `${SKILL}: the section that limits the rewrites does not hold: STE check failed`,
  );
});

test('[R73-06] fix-cause stops and shows the output on any fix-cause failed: line', () => {
  const doc = parse(readSkill());
  const undo = doc.sections.find((s) => /undo/i.test(s.title));
  const stops = holding(doc.blocks, /fix-cause failed:/, /\b(show|print|display)/i, /\bstop/i);
  // A rule that only undo mode holds does not cover the apply flow unless it says that it covers any such line.
  assert.ok(
    stops.some((b) => /\b(any|every|each)\b/i.test(b.text) || !undo || b.at < undo.at || b.at >= undo.end),
    `${SKILL} does not state: on any fix-cause failed: line, show the output and stop`,
  );
});
