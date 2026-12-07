import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../../', import.meta.url);
const NODE = 'docs/walkthrough-node.md';
const TS = 'docs/walkthrough-typescript.md';
const CS = 'docs/walkthrough-csharp.md';

const readLines = (rel) => readFileSync(new URL(rel, ROOT), 'utf8').split(/\r?\n/);

// ---------- markdown helpers ----------

function headingLevel(l) {
  const m = /^(#{1,6}) /.exec(l);
  return m ? m[1].length : 0;
}

// Lines from the heading matching `re` up to (excluding) the next heading of the same or higher level.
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
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (!cur) {
      const m = /^([\s>]*)```(\w*)\s*$/.exec(l);
      if (m) cur = { prefix: m[1], lang: m[2], body: [], line: i };
    } else if (/^[\s>]*```\s*$/.test(l)) {
      out.push({ lang: cur.lang, text: cur.body.join('\n'), line: cur.line, end: i });
      cur = null;
    } else {
      cur.body.push(l.startsWith(cur.prefix) ? l.slice(cur.prefix.length) : l.replace(/^[\s>]+/, ''));
    }
  }
  return out;
}

// Lines of `ls` that are outside fenced code blocks.
// eslint-disable-next-line no-unused-vars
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

const norm = (s) => s.replace(/\s+/g, ' ').trim();

function step3Of(ls) {
  const part3 = section(ls, /^## Part 3\b/, 2);
  return section(part3, /^### Step 3\b/, 3);
}

// ---------- checks ----------

function locateBlocks(step, file) {
  const blocks = fencedBlocks(step).filter((b) => b.lang === 'text');
  const wp = blocks.find((b) => b.text.trim() === '/work-planner calc-repl');
  const pw = blocks.find((b) => b.text.trim() === '/pull-work calc-repl');
  assert.ok(wp, `${file}: Step 3 must contain a text block \`/work-planner calc-repl\``);
  assert.ok(pw, `${file}: Step 3 must contain a text block \`/pull-work calc-repl\``);
  return { wp, pw };
}

function blackBoxRange(step) {
  const start = step.findIndex((l) => /^\*\*Black-box REPL testing/.test(l));
  assert.notEqual(start, -1, 'Step 3 must keep the **Black-box REPL testing** paragraph');
  let end = start;
  while (end + 1 < step.length && step[end + 1].trim() !== '') end++;
  return { start, end, text: norm(step.slice(start, end + 1).join(' ')) };
}

function repeatParagraph(step, file) {
  const i = step.findIndex((l) => /^\*\*3c\./.test(l));
  assert.notEqual(i, -1, `${file}: Step 3 must contain the **3c. marker`);
  let text = step.slice(i).join('\n').replace(/^\*\*3c\.[^*]*\*\*/, '');
  text = text.replace(/(\r?\n\s*---\s*)+\s*$/, '');
  return norm(text);
}

function checkLoop(ls, file) {
  const step = step3Of(ls);
  const { wp, pw } = locateBlocks(step, file);
  assert.ok(wp.line < pw.line, `${file}: \`/work-planner calc-repl\` block must come before \`/pull-work calc-repl\` block`);

  for (const [name, b] of [
    ['/work-planner calc-repl', wp],
    ['/pull-work calc-repl', pw],
  ]) {
    let j = b.line - 1;
    while (j >= 0 && step[j].trim() === '') j--;
    assert.match(step[j] ?? '', /fresh Conversation/, `${file}: \`${name}\` block must be introduced by "fresh Conversation"`);
  }

  const bb = blackBoxRange(step);
  step.forEach((l, i) => {
    if (i >= bb.start && i <= bb.end) return;
    if (!/Setup-Card Approval|Phase Review/.test(l)) return;
    assert.ok(
      i > wp.end && i < pw.line,
      `${file}: Step 3 line ${i} mentions Setup-Card Approval/Phase Review outside the two blocks: ${l.trim()}`,
    );
  });
  step.forEach((l, i) => {
    if (i > pw.end) {
      assert.doesNotMatch(l, /approve all/, `${file}: \`approve all\` must not appear after the /pull-work block: ${l.trim()}`);
    }
  });

  const repeat = repeatParagraph(step, file);
  assert.ok(
    repeat.includes('Continue: run /work-planner calc-repl in a fresh Conversation.'),
    `${file}: repeat paragraph must name \`Continue: run /work-planner calc-repl in a fresh Conversation.\``,
  );
  assert.ok(repeat.includes('Next: done'), `${file}: repeat paragraph must name \`Next: done\``);
  const idx3c = step.findIndex((l) => /^\*\*3c\./.test(l));
  assert.ok(idx3c > pw.end, `${file}: the repeat paragraph must follow the /pull-work block`);
  return repeat;
}

function checkBlackBox(ls, file, runner, { noStryker = false } = {}) {
  const step = step3Of(ls);
  const bb = blackBoxRange(step);
  const pw = fencedBlocks(step).find((b) => b.text.trim() === '/pull-work calc-repl');
  assert.ok(pw, `${file}: Step 3 must contain a text block \`/pull-work calc-repl\``);
  assert.ok(bb.text.includes(runner), `${file}: black-box paragraph must name ${runner}`);
  assert.match(
    bb.text,
    /Setup-Card Approval and Phase Review \(both in `\/work-planner`\)/,
    `${file}: black-box paragraph must say Setup-Card Approval and Phase Review run in \`/work-planner\``,
  );
  const mutation = step.slice(pw.end + 1).find((l) => /\*\*Mutation/.test(l));
  assert.ok(mutation, `${file}: Gate must have a **Mutation** item after the /pull-work block`);
  assert.ok(mutation.includes('mutation.workflow.json'), `${file}: Gate mutation item must name mutation.workflow.json`);
  const all = step.join('\n');
  assert.ok(!all.includes('mutation-gate.mjs'), `${file}: Step 3 must not mention mutation-gate.mjs`);
  if (noStryker) assert.ok(!all.includes('dotnet stryker'), `${file}: Step 3 must not mention dotnet stryker`);
}

// ---------- scenario tests ----------

const loopTest = (id, file) =>
  test(`[${id}] ${file} Step 3 runs /work-planner then /pull-work and repeats until Next: done`, () => {
    checkLoop(readLines(file), file);
  });

loopTest('R25-04', NODE);
loopTest('R25-05', TS);
loopTest('R25-06', CS);

test('[R25-07] the Step 3 repeat paragraph is identical across the three walkthroughs', () => {
  const paras = [NODE, TS, CS].map((f) => repeatParagraph(step3Of(readLines(f)), f));
  assert.ok(paras[0].length > 0, 'node repeat paragraph must not be empty');
  assert.equal(paras[1], paras[0], 'TypeScript repeat paragraph must equal the Node.js one');
  assert.equal(paras[2], paras[0], 'C# repeat paragraph must equal the Node.js one');
});

test('[R25-08] a /pull-work pause at Phase Review after the /pull-work block is rejected', () => {
  const ls = readLines(NODE);
  const step = step3Of(ls);
  const start = ls.findIndex((l) => /^### Step 3\b/.test(l));
  const pw = fencedBlocks(step).find((b) => b.text.trim() === '/pull-work calc-repl');
  const at = start + (pw ? pw.end + 1 : step.length);
  const mutated = [...ls.slice(0, at), '', '`/pull-work` pauses at Phase Review for your `approve all`.', ...ls.slice(at)];
  assert.throws(() => checkLoop(mutated, NODE));
});

test('[R26-04] node Step 3 black-box paragraph and Gate mutation item', () => {
  checkBlackBox(readLines(NODE), NODE, 'node bin/calc-repl.js');
});

test('[R26-05] typescript Step 3 black-box paragraph and Gate mutation item', () => {
  checkBlackBox(readLines(TS), TS, 'node dist/cli.js');
});

test('[R26-06] csharp Step 3 black-box paragraph and Gate mutation item', () => {
  checkBlackBox(readLines(CS), CS, 'built `CalcRepl.Cli` executable', { noStryker: true });
});
