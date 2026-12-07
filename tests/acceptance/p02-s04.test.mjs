import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../../', import.meta.url);
const readLines = (file) => readFileSync(new URL(file, ROOT), 'utf8').split(/\r?\n/);

const STACKS = {
  node: {
    file: 'docs/walkthrough-node.md',
    dir: 'node-javascript',
    stackId: 'node-javascript',
    addons: ['eslint-javascript', 'vitest-javascript', 'stryker-javascript'],
    baseline: '/stryker-javascript baseline',
  },
  typescript: {
    file: 'docs/walkthrough-typescript.md',
    dir: 'node-typescript',
    stackId: 'node-typescript',
    addons: ['eslint-typescript', 'vitest-typescript', 'stryker-typescript'],
    baseline: '/stryker-typescript baseline',
  },
  csharp: {
    file: 'docs/walkthrough-csharp.md',
    dir: 'csharp',
    stackId: 'csharp',
    addons: ['dotnet-editorconfig', 'stryker-dotnet'],
    baseline: '/stryker-dotnet baseline',
    csharp: true,
  },
};

// ---------- markdown helpers (copied from p01-s03) ----------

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

// ---------- the per-doc check ----------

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

function checkSetup(ls, cfg, label) {
  const part1 = ls.findIndex((l) => /^## Part 1\b/.test(l));
  const part3 = ls.findIndex((l) => /^## Part 3\b/.test(l));
  assert.ok(part1 !== -1 && part3 > part1, `${label}: Part 1 and Part 3 headings must exist in order`);
  const parts12Text = ls.slice(part1, part3).join('\n');

  // Part 1.3
  const p13 = section(ls, /^### 1\.3\b/, 3);
  const p13Text = p13.join('\n');
  const p13Code = fencedBlocks(p13).map((b) => b.text).join('\n');
  for (const piece of [
    '.github\\agents',
    '.github\\hooks',
    '.github\\skills',
    '.github\\tools\\workflow-check',
    '.github\\user-interaction.md',
  ]) {
    assert.ok(p13Code.includes(piece), `${label}: Part 1.3 must copy ${piece}`);
  }
  const copied = [...p13Code.matchAll(/language-addons\\([^\\\s"]+)(?:\\([^\\\s"]+))?/g)].map((m) => m[0]);
  const wanted = cfg.addons.map((a) => `language-addons\\${cfg.dir}\\${a}`);
  assert.deepEqual(
    [...copied].sort(),
    [...wanted].sort(),
    `${label}: Part 1.3 must copy exactly the stack's own Language Add-ons from language-addons\\${cfg.dir}\\`,
  );
  assert.ok(!p13Text.includes('mutation-testing'), `${label}: Part 1.3 must not mention mutation-testing`);
  assert.ok(!p13Text.includes('protocol.md'), `${label}: Part 1.3 must not mention protocol.md`);
  assert.ok(!p13Text.includes('AGENTS.md'), `${label}: Part 1.3 must not mention AGENTS.md`);

  // Forbidden terms in Parts 1-2
  for (const term of ['mutation-addon.mjs', 'Mutation stack', 'Mutation command', 'mutation-gate.mjs']) {
    assert.ok(!parts12Text.includes(term), `${label}: Parts 1-2 must not contain \`${term}\``);
  }

  // Stryker subsection of Part 2
  const subs = subsections(section(ls, /^## Part 2\b/, 2));
  assert.ok(subs.length > 0, `${label}: Part 2 must have ### subsections`);
  const stryker = subs.find((s) => /stryker/i.test(s[0]));
  assert.ok(stryker, `${label}: Part 2 must have a Stryker subsection`);
  const strykerText = stryker.join('\n');
  assert.ok(strykerText.includes(cfg.baseline), `${label}: Stryker subsection must describe \`${cfg.baseline}\``);
  assert.ok(
    strykerText.includes('mutation.workflow.json'),
    `${label}: Stryker subsection must say it writes mutation.workflow.json`,
  );
  if (cfg.csharp) {
    assert.match(
      strykerText.replace(/\s+/g, ' '),
      /Stryker\.NET mutates `CalcRepl\.Core`[^.]*using `CalcRepl\.UnitTests` only/,
      `${label}: Stryker subsection must say Stryker.NET mutates CalcRepl.Core using CalcRepl.UnitTests only`,
    );
    assert.doesNotMatch(parts12Text, /dotnet stryker\b/, `${label}: Parts 1-2 must contain no dotnet stryker command`);
  }

  // Last ### subsection of Part 2
  const last = subs[subs.length - 1];
  assert.match(last[0], /\/agents-md/, `${label}: last Part 2 subsection heading must name /agents-md`);
  const blocks = fencedBlocks(last);
  assert.ok(
    blocks.some((b) => b.text.split('\n').some((l) => l.trim() === '/agents-md')),
    `${label}: last Part 2 subsection must run /agents-md in a code block`,
  );
  assert.ok(
    blocks.some((b) => b.text.split('\n').some((l) => l.trim() === `Stack: ${cfg.stackId}`)),
    `${label}: last Part 2 subsection must show \`Stack: ${cfg.stackId}\``,
  );
  assert.ok(prose(last).join('\n').includes('AGENTS.md'), `${label}: last Part 2 subsection must explain AGENTS.md`);
}

// ---------- scenarios ----------

test('[R28-04] node walkthrough Parts 1-2 copy only node-javascript add-ons, baseline writes mutation.workflow.json, ends with /agents-md', () => {
  checkSetup(readLines(STACKS.node.file), STACKS.node, STACKS.node.file);
});

test('[R28-05] typescript walkthrough Parts 1-2 copy only node-typescript add-ons, baseline writes mutation.workflow.json, ends with /agents-md', () => {
  checkSetup(readLines(STACKS.typescript.file), STACKS.typescript, STACKS.typescript.file);
});

test('[R28-06] csharp walkthrough Parts 1-2 copy only csharp add-ons, baseline writes mutation.workflow.json, ends with /agents-md', () => {
  checkSetup(readLines(STACKS.csharp.file), STACKS.csharp, STACKS.csharp.file);
});

test('[R28-07] the R28-04 check rejects a node walkthrough whose Part 1.3 also copies mutation-testing', () => {
  const ls = readLines(STACKS.node.file).slice();
  const p13 = section(ls, /^### 1\.3\b/, 3);
  const start = ls.indexOf(p13[0]);
  let lastCopy = -1;
  for (let i = start; i < start + p13.length; i++) if (/^Copy-Item/.test(ls[i])) lastCopy = i;
  assert.notEqual(lastCopy, -1, 'node doc Part 1.3 must have a Copy-Item line to insert after');
  ls.splice(
    lastCopy + 1,
    0,
    'Copy-Item -Recurse "$workflowSrc\\language-addons\\mutation-testing" ".github\\skills\\mutation-testing"',
  );
  assert.throws(() => checkSetup(ls, STACKS.node, 'mutated node doc'));
});
