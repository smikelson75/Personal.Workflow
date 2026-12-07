import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../../', import.meta.url);
const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
const toLines = (text) => text.split(/\r?\n/);

const STACKS = {
  node: { file: 'docs/walkthrough-node.md', stryker: '/stryker-javascript', lint: '/eslint-javascript baseline' },
  typescript: { file: 'docs/walkthrough-typescript.md', stryker: '/stryker-typescript', lint: '/eslint-typescript baseline' },
  csharp: { file: 'docs/walkthrough-csharp.md', stryker: '/stryker-dotnet', lint: '/dotnet-editorconfig baseline' },
};

const STALE = ['stryker-javascript baseline', 'stryker-typescript baseline', 'stryker-dotnet baseline', '<stryker add-on> baseline'];

// ---------- markdown helpers (copied from p02-s04) ----------

function headingLevel(l) {
  const m = /^(#{1,6}) /.exec(l);
  return m ? m[1].length : 0;
}

function section(ls, re, level) {
  let start = -1;
  let inFence = false;
  for (let i = 0; i < ls.length; i++) {
    if (/^[\s>]*```/.test(ls[i])) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && headingLevel(ls[i]) === level && re.test(ls[i])) {
      start = i;
      break;
    }
  }
  assert.notEqual(start, -1, `heading matching ${re} must exist`);
  let end = ls.length;
  inFence = false;
  for (let i = start + 1; i < ls.length; i++) {
    if (/^[\s>]*```/.test(ls[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const lv = headingLevel(ls[i]);
    if (lv > 0 && lv <= level) {
      end = i;
      break;
    }
  }
  return ls.slice(start, end);
}

function fencedBlocks(ls) {
  const out = [];
  let cur = null;
  for (const l of ls) {
    if (!cur) {
      const m = /^([\s>]*)```(\w*)\s*$/.exec(l);
      if (m) cur = { prefix: m[1], lang: m[2], body: [] };
    } else if (/^[\s>]*```\s*$/.test(l)) {
      out.push({ lang: cur.lang, text: cur.body.join('\n') });
      cur = null;
    } else {
      cur.body.push(l.startsWith(cur.prefix) ? l.slice(cur.prefix.length) : l.replace(/^[\s>]+/, ''));
    }
  }
  return out;
}

// Part 2's `###` subsections (fence-aware), each as its own array of lines.
function subsections(part2) {
  const subs = [];
  let inFence = false;
  for (const l of part2) {
    const fence = /^[\s>]*```/.test(l);
    if (fence) inFence = !inFence;
    if (!fence && !inFence && headingLevel(l) === 3) subs.push([l]);
    else if (subs.length) subs[subs.length - 1].push(l);
  }
  return subs;
}

// ---------- the per-doc check ----------

function checkStrykerCommand(text, cfg, label) {
  const ls = toLines(text);

  // Part 2 Stryker subsection runs the add-on with no argument.
  const stryker = subsections(section(ls, /^## Part 2\b/, 2)).find((s) => /stryker/i.test(s[0]));
  assert.ok(stryker, `${label}: Part 2 must have a Stryker subsection`);
  const commands = fencedBlocks(stryker)
    .filter((b) => b.lang === 'text')
    .map((b) => b.text.split('\n').map((l) => l.trim()).filter(Boolean));
  assert.ok(
    commands.some((c) => c.length === 1 && c[0] === cfg.stryker),
    `${label}: Part 2 Stryker subsection must have a text block whose only command is \`${cfg.stryker}\``,
  );

  // Quick Reference mutation-testing row.
  const row = section(ls, /^## Quick Reference/, 2)
    .filter((l) => /^\s*\|/.test(l))
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
    .find((cells) => cells[0] === 'Mutation testing');
  assert.ok(row, `${label}: Quick Reference must have a \`Mutation testing\` row`);
  assert.equal(row[row.length - 1], '`/<stryker add-on>`', `${label}: Quick Reference mutation row must be \`/<stryker add-on>\``);

  // No stale `... baseline` Stryker string anywhere; lint/format baseline stays.
  for (const s of STALE) {
    assert.equal(text.split(s).length - 1, 0, `${label}: must contain 0 occurrences of \`${s}\``);
  }
  assert.ok(text.includes(cfg.lint), `${label}: must still contain \`${cfg.lint}\``);
}

// ---------- scenarios ----------

test('[R28-12] node walkthrough runs /stryker-javascript with no argument in Part 2 and Quick Reference', () => {
  checkStrykerCommand(read(STACKS.node.file), STACKS.node, STACKS.node.file);
});

test('[R28-13] typescript walkthrough runs /stryker-typescript with no argument in Part 2 and Quick Reference', () => {
  checkStrykerCommand(read(STACKS.typescript.file), STACKS.typescript, STACKS.typescript.file);
});

test('[R28-14] csharp walkthrough runs /stryker-dotnet with no argument in Part 2 and Quick Reference', () => {
  checkStrykerCommand(read(STACKS.csharp.file), STACKS.csharp, STACKS.csharp.file);
});

test('[R28-15] the R28-14 check rejects a csharp walkthrough whose Part 2 block reads /stryker-dotnet baseline', () => {
  const ls = toLines(read(STACKS.csharp.file));
  const i = ls.findIndex((l) => l.trim() === '/stryker-dotnet' || l.trim() === '/stryker-dotnet baseline');
  assert.notEqual(i, -1, 'csharp doc must have a Stryker command line to replace');
  ls[i] = '/stryker-dotnet baseline';
  assert.throws(() => checkStrykerCommand(ls.join('\n'), STACKS.csharp, 'mutated csharp doc'), /stryker-dotnet/);
});
