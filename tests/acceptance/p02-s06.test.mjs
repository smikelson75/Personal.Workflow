import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../../', import.meta.url);
const NODE = 'docs/walkthrough-node.md';
const TS = 'docs/walkthrough-typescript.md';
const CS = 'docs/walkthrough-csharp.md';

const BUG = 'chained subtraction like 10 - 3 - 2 returns 9 instead of 5';
const EVOLUTION =
  'Add unary negative numbers (for example, -5 + 2 = -3), parentheses for grouping (for example, (2 + 3) * 4 = 20), and integer exponents using ^ (for example, 2 ^ 3 = 8), reporting negative exponents like 2 ^ -3 as an unsupported error and re-prompting without crashing.';

const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
const toLines = (text) => text.split(/\r?\n/);

// ---------- markdown helpers (fence-aware) ----------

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
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (!cur) {
      const m = /^([\s>]*)```(\w*)\s*$/.exec(l);
      if (m) cur = { prefix: m[1], lang: m[2], body: [], line: i };
    } else if (/^[\s>]*```\s*$/.test(l)) {
      out.push({ lang: cur.lang, text: cur.body.join('\n'), line: cur.line });
      cur = null;
    } else {
      cur.body.push(l.startsWith(cur.prefix) ? l.slice(cur.prefix.length) : l.replace(/^[\s>]+/, ''));
    }
  }
  return out;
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

// ---------- per-doc checks ----------

// R27: Part 4 takes the bug through /work-planner and features through the four-step pass.
function checkR27(text) {
  const ls = toLines(text);
  const part4 = section(ls, /^## Part 4\b/, 2);
  const flat = part4.join('\n');
  const blocks = fencedBlocks(part4);
  const proseText = prose(part4).join('\n');

  const bug = /\/work-planner calc-repl bug: ([^`\r\n]+)/.exec(flat);
  assert.ok(bug, 'Part 4 must contain `/work-planner calc-repl bug: ...`');
  assert.equal(bug[1].trim(), BUG, 'Part 4 bug description must be the pinned one');
  assert.ok(
    blocks.some((b) => b.text.trim() === `/work-planner calc-repl bug: ${BUG}`),
    'Part 4 bug command must be in its own fenced block',
  );
  assert.ok(!flat.includes('/pull-work calc-repl bug:'), 'Part 4 must not enter the bug through /pull-work');

  const bugLine = part4.findIndex((l) => l.includes(bug[0]));
  const closeLine = part4.findIndex((l, i) => i > bugLine && /^[\s>]*```\s*$/.test(l));
  const fixPara = prose(part4.slice(closeLine + 1)).join('\n');
  assert.match(fixPara, /\/pull-work calc-repl/, 'Part 4 must say to run `/pull-work calc-repl` after the bug intake');
  assert.match(fixPara, /fix/i, 'Part 4 must say /pull-work fixes the defect');
  assert.match(fixPara, /\bGate\b/i, 'Part 4 must say /pull-work runs the Gate');
  assert.match(fixPara, /commit/i, 'Part 4 must say /pull-work commits');

  // Four-step pass, in order, after the bug bullet.
  const evoBlock = blocks.find((b) => b.text.trim() === `/brain-storm ${EVOLUTION}`);
  assert.ok(evoBlock, 'Part 4 must contain the pinned evolution `/brain-storm` prompt in its own block');
  const brainIdx = flat.indexOf(`/brain-storm ${EVOLUTION}`);
  const specIdx = flat.indexOf('/behavior-spec calc-repl', brainIdx);
  assert.notEqual(specIdx, -1, 'Part 4 pass step 2 must be `/behavior-spec calc-repl` after /brain-storm');
  const planIdx = flat.indexOf('/work-planner calc-repl', specIdx);
  assert.notEqual(planIdx, -1, 'Part 4 pass step 3 must be `/work-planner calc-repl` after /behavior-spec');
  assert.ok(
    !/^\s*bug:/.test(flat.slice(planIdx + '/work-planner calc-repl'.length)),
    'Part 4 pass step 3 must be the plain `/work-planner calc-repl`, not a bug intake',
  );
  const pullIdx = flat.indexOf('/pull-work calc-repl', planIdx);
  assert.notEqual(pullIdx, -1, 'Part 4 pass step 4 must be `/pull-work calc-repl` after /work-planner');

  const lead = /each step in a fresh Conversation/;
  assert.match(proseText, lead, 'Part 4 pass must say each step is in a fresh Conversation');
  assert.match(
    proseText.slice(0, proseText.search(lead) + 1),
    /fresh Conversation/,
    'Part 4 bug bullet must say to use a fresh Conversation',
  );

  assert.ok(
    prose(part4).some((l) => /alternatively/i.test(l) && /split/i.test(l) && l.includes('/work-planner calc-repl')),
    'Part 4 split note must name `/work-planner calc-repl`',
  );
}

function quickRows(text) {
  const ls = toLines(text);
  const quick = section(ls, /^## Quick Reference/, 2);
  return quick
    .filter((l) => /^\s*\|/.test(l))
    .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
    .filter((cells) => cells.length >= 3 && !/^-+$/.test(cells[0]) && !/^-+$/.test(cells[2]))
    .map((cells) => ({ cells, cmd: cells.slice(2).join('|').replace(/`/g, '').trim() }));
}

// R28: Quick Reference rows and Harness naming.
function checkR28(text) {
  const rows = quickRows(text);
  const idx = (pred, label) => {
    const i = rows.findIndex((r) => pred(r.cmd));
    assert.notEqual(i, -1, `Quick Reference must have a row for ${label}`);
    return i;
  };
  const agents = idx((c) => c.startsWith('/agents-md'), '`/agents-md`');
  const plan = idx(
    (c) => c.startsWith('/work-planner calc-repl') && !c.includes('bug:') && !c.includes('/pull-work'),
    '`/work-planner calc-repl`',
  );
  const build = idx((c) => c.startsWith('/pull-work calc-repl') && !c.includes('bug:'), '`/pull-work calc-repl`');
  const bug = idx((c) => c.startsWith('/work-planner calc-repl bug: <description>'), '`/work-planner calc-repl bug: <description>`');
  assert.equal(new Set([agents, plan, build, bug]).size, 4, 'Quick Reference rows must be separate');

  assert.ok(text.includes('Copilot CLI'), 'file must name `Copilot CLI`');
  assert.ok(text.includes('Claude Code'), 'file must name `Claude Code`');
  assert.ok(text.includes('fresh Conversation'), 'file must say `fresh Conversation`');
  assert.ok(!text.includes('Copilot Chat'), 'file must not contain `Copilot Chat`');
  assert.ok(!/new chat/i.test(text), 'file must not contain `new chat`');
}

const count = (text, needle) => text.split(needle).length - 1;

// ---------- scenario tests ----------

test('[R27-04] node Part 4 uses /work-planner bug intake and the four-step pass', () => {
  checkR27(read(NODE));
});

test('[R27-05] typescript Part 4 uses /work-planner bug intake and the four-step pass', () => {
  checkR27(read(TS));
});

test('[R27-06] csharp Part 4 uses /work-planner bug intake and the four-step pass', () => {
  checkR27(read(CS));
});

test('[R27-07] the R27 check rejects a node doc whose Part 4 enters the bug through /pull-work', () => {
  const stale = read(NODE).split('/work-planner calc-repl bug:').join('/pull-work calc-repl bug:');
  const doc = stale.includes('/pull-work calc-repl bug: ' + BUG)
    ? stale
    : stale.replace(/(## Part 4[^\n]*\n)/, `$1\n/pull-work calc-repl bug: ${BUG}\n`);
  assert.throws(() => checkR27(doc), /work-planner calc-repl bug/);
});

test('[R28-08] node Quick Reference rows and Harness naming', () => {
  checkR28(read(NODE));
});

test('[R28-09] typescript Quick Reference rows and Harness naming', () => {
  checkR28(read(TS));
});

test('[R28-10] csharp Quick Reference rows and Harness naming', () => {
  checkR28(read(CS));
});

test('[R28-11] the R28 check rejects a node Quick Reference with only a combined /pull-work row', () => {
  const ls = toLines(read(NODE));
  const qi = ls.findIndex((l) => /^## Quick Reference/.test(l));
  assert.notEqual(qi, -1, 'node doc must have a Quick Reference');
  const head = ls.slice(0, qi + 1);
  const tail = ls
    .slice(qi + 1)
    .filter((l) => !/^\s*\|/.test(l) || !/\/(?:work-planner|pull-work|agents-md)\b/.test(l));
  const lastRow = tail.map((l, i) => (/^\s*\|/.test(l) ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
  const oldRow = '| Plan + build + gate | Copilot Chat *(fresh per phase)* | `/pull-work` (reply `approve all` at checkpoints) |';
  tail.splice(lastRow + 1, 0, oldRow);
  assert.throws(() => checkR28([...head, ...tail].join('\n')));
});

test('[Q-zero-stale-workflow-core-references] no walkthrough keeps a stale Workflow Core reference', () => {
  const stale = [
    '/pull-work calc-repl bug:',
    'mutation-testing',
    'protocol.md',
    'mutation-addon.mjs',
    'Mutation command',
    'Copilot Chat',
  ];
  const docs = [NODE, TS, CS].map((f) => ({ f, text: read(f) }));
  const found = [];
  for (const s of stale) {
    const n = docs.reduce((sum, d) => sum + count(d.text, s), 0);
    if (n > 0) found.push(`\`${s}\` x${n}`);
  }
  assert.deepEqual(found, [], 'stale Workflow Core references must occur 0 times across all three walkthroughs');
});
