import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../../', import.meta.url);
const readLines = (file) => readFileSync(new URL(file, ROOT), 'utf8').split(/\r?\n/);

const NODE = 'docs/walkthrough-node.md';
const TS = 'docs/walkthrough-typescript.md';
const CS = 'docs/walkthrough-csharp.md';

const ANCHOR = 'writes a reproducing acceptance test';
const LABEL = 'shows it at Phase Review for your `approve all`';
const OLD = 'shows it at the Phase Review Checkpoint for your `approve all`';

// ---------- markdown helpers (copied from p04-s03) ----------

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

// ---------- the per-doc check ----------

function checkBugExampleLabel(ls, label) {
  const part4 = prose(section(ls, /^## Part 4\b/, 2));
  const bug = part4.filter((l) => l.includes(ANCHOR));
  assert.equal(bug.length, 1, `${label}: Part 4 must have exactly one prose line with "${ANCHOR}"`);
  assert.ok(bug[0].includes(LABEL), `${label}: the Part 4 bug example must say "${LABEL}"`);
  const stale = ls.filter((l) => /Phase Review Checkpoint/i.test(l));
  assert.deepEqual(stale, [], `${label}: must hold 0 occurrences of "Phase Review Checkpoint"`);
}

// ---------- scenarios ----------

test('[R27-08] node Part 4 bug example shows the test at Phase Review', () => {
  checkBugExampleLabel(readLines(NODE), NODE);
});

test('[R27-09] typescript Part 4 bug example shows the test at Phase Review', () => {
  checkBugExampleLabel(readLines(TS), TS);
});

test('[R27-10] csharp Part 4 bug example shows the test at Phase Review', () => {
  checkBugExampleLabel(readLines(CS), CS);
});

test('[R27-11] the R27-08 check rejects a node bug example that says Phase Review Checkpoint', () => {
  const ls = readLines(NODE).map((l) => (l.includes(ANCHOR) ? l.replace(LABEL, OLD) : l));
  assert.ok(ls.some((l) => l.includes(OLD)), 'fixture must carry the Phase Review Checkpoint wording');
  assert.throws(() => checkBugExampleLabel(ls, 'node doc with Checkpoint label'), /Phase Review/);
});
