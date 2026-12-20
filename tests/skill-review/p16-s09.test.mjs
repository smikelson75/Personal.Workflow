import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '..', '..');
const NAME = '.github/skills/fix-cause/SKILL.md';
const SKILL = join(REPO, NAME);

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

// The skill body as level-2 sections, prose blocks (a paragraph or one list item), and sentences, each with its offset.
function parse(text) {
  const body = text.replace(/\r\n/g, '\n').replace(FRONTMATTER, '');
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
    } else if (!fenced) {
      if (/^## /.test(line)) headings.push({ at, title: line.slice(3).trim() });
      if (!line.trim()) {
        open = null;
      } else if (/^#{1,6} /.test(line)) {
        blocks.push({ at, text: line.trim() });
        open = null;
      } else if (!open || /^\s*([-*+]|\d+\.|[a-z]\.|\|)\s/.test(line)) {
        open = { at, text: line.trim() };
        blocks.push(open);
      } else {
        open.text += ` ${line.trim()}`;
      }
    }
    at = end + 1;
  }
  const sections = headings.map((h, i) => ({ ...h, end: headings[i + 1]?.at ?? body.length }));
  const sentences = blocks.flatMap((b) => b.text.split(/(?<=[.!?])\s+/).map((s) => ({ at: b.at, text: s })));
  return { sections, blocks, sentences };
}

function section(doc, titleStart) {
  const found = doc.sections.filter((s) => s.title.startsWith(titleStart));
  assert.equal(found.length, 1, `${NAME}: expected exactly one "## ${titleStart}" heading, found ${found.length}`);
  const inside = (item) => item.at >= found[0].at && item.at < found[0].end;
  return { blocks: doc.blocks.filter(inside), sentences: doc.sentences.filter(inside) };
}

const all = (item, patterns) => patterns.every((p) => p.test(item.text));
const read = () => parse(readFileSync(SKILL, 'utf8'));

test('[R182-13] the Apply Mode files item names core/ and language-addons/, and one sentence says never for .github/, .claude/, .codex/', () => {
  const apply = section(read(), 'Apply Mode');

  const files = apply.blocks.filter((b) => all(b, [/`files`/, /`core\/`/, /`language-addons\/`/]));
  assert.ok(files.length > 0, `${NAME} Apply Mode: no item holds \`files\`, \`core/\`, and \`language-addons/\``);

  const never = apply.sentences.filter((s) => all(s, [/never/i, /`\.github\/`/, /`\.claude\/`/, /`\.codex\/`/]));
  assert.ok(never.length > 0, `${NAME} Apply Mode: no sentence holds never, \`.github/\`, \`.claude/\`, and \`.codex/\``);
});

test('[R182-14] one sentence says a .github/ path in a Part is a runtime path with its source under core/, and Failures names missing-test-folder', () => {
  const doc = read();

  const runtime = doc.sentences.filter((s) => all(s, [/`\.github\/`/, /runtime path/, /same path/, /`core\/`/]));
  assert.ok(runtime.length > 0, `${NAME}: no sentence holds \`.github/\`, runtime path, same path, and \`core/\``);

  const failures = section(doc, 'Failures');
  assert.ok(
    failures.blocks.some((b) => b.text.includes('missing-test-folder')),
    `${NAME} ## Failures does not name missing-test-folder`,
  );
});
