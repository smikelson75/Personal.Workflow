import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../../', import.meta.url);
const readLines = (file) => readFileSync(new URL(file, ROOT), 'utf8').split(/\r?\n/);

const NODE = 'docs/walkthrough-node.md';
const TS = 'docs/walkthrough-typescript.md';
const CS = 'docs/walkthrough-csharp.md';

const WARNING = '`warning: mutation: no Mutation Config at mutation.workflow.json`';
const CHOICE = '`continue without mutation (default)`';

// ---------- markdown helpers (copied from p02-s05) ----------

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

function prose(ls) {
  const out = [];
  let inFence = false;
  for (const l of ls) {
    if (/^[\s>]*```/.test(l)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) out.push(l);
  }
  return out;
}

function step3Of(ls) {
  return section(section(ls, /^## Part 3\b/, 2), /^### Step 3\b/, 3);
}

// ---------- the per-doc check ----------

function checkMutationNote(ls, stryker, label) {
  const lines = prose(step3Of(ls));
  const note = lines.find((l) => l.includes(WARNING));
  assert.ok(note, `${label}: Step 3 must have a prose line naming ${WARNING}`);
  assert.ok(note.includes(CHOICE), `${label}: the mutation note must tell the Developer to pick ${CHOICE}`);
  assert.ok(note.includes(`\`${stryker}\``), `${label}: the mutation note must name \`${stryker}\``);
  assert.match(note, /next Plan mode/, `${label}: the mutation note must say mutation starts at the next Plan mode`);
}

// ---------- scenarios ----------

test('[R28-16] node Step 3 explains the first Plan mode mutation question', () => {
  checkMutationNote(readLines(NODE), '/stryker-javascript', NODE);
});

test('[R28-17] typescript Step 3 explains the first Plan mode mutation question', () => {
  checkMutationNote(readLines(TS), '/stryker-typescript', TS);
});

test('[R28-18] csharp Step 3 explains the first Plan mode mutation question', () => {
  checkMutationNote(readLines(CS), '/stryker-dotnet', CS);
});

test('[R28-19] the R28-16 check rejects a node Step 3 with no mutation note', () => {
  const ls = readLines(NODE).filter((l) => !l.includes(WARNING));
  assert.throws(() => checkMutationNote(ls, '/stryker-javascript', 'node doc without note'), /mutation\.workflow\.json/);
});
