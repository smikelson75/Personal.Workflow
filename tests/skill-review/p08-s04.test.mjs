import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '..', '..');
const read = (rel) => {
  const p = join(REPO, rel);
  assert.ok(existsSync(p), `file does not exist: ${rel}`);
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
};

const AGENT = '.github/agents/skill-reviewer.agent.md';
const PLANNER = '.github/agents/planner.agent.md';
const README = '.github/agents/README.md';

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, 'missing frontmatter');
  return m[1].split('\n');
}
const body = (text) => text.replace(/^---\n[\s\S]*?\n---\n/, '');

// Value of a single-line key, or undefined.
function scalar(lines, key) {
  const l = lines.find((x) => x.startsWith(`${key}:`));
  return l === undefined ? undefined : l.slice(key.length + 1).trim();
}
// Items of a block list under a key.
function list(lines, key) {
  const i = lines.findIndex((x) => x.trim() === `${key}:`);
  assert.notEqual(i, -1, `frontmatter key not found: ${key}`);
  const items = [];
  for (let j = i + 1; j < lines.length; j++) {
    const m = /^\s+-\s+(.*)$/.exec(lines[j]);
    if (!m) break;
    items.push(m[1].trim());
  }
  return items;
}
// Table lines under a heading, up to the next heading.
function tableRows(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === heading);
  assert.notEqual(start, -1, `heading not found: ${heading}`);
  const rows = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#+\s/.test(lines[i])) break;
    if (lines[i].trim().startsWith('|')) rows.push(lines[i].trim());
  }
  return rows;
}

test('[R75-11] skill-reviewer frontmatter: name, planner model list, reasoning-effort, tools', () => {
  const fm = frontmatter(read(AGENT));
  const planner = frontmatter(read(PLANNER));
  assert.equal(scalar(fm, 'name'), 'skill-reviewer');
  const models = list(fm, 'model');
  assert.ok(models.length > 0, 'model list is empty');
  assert.deepEqual(models, list(planner, 'model'));
  assert.equal(scalar(fm, 'reasoning-effort'), 'high');
  assert.equal(
    scalar(fm, 'tools'),
    "['read', 'search', 'edit', 'Read', 'Grep', 'Glob', 'Edit', 'Write']",
  );
});

test('[R75-12] skill-reviewer body names the input files and holds the three rule lines', () => {
  const b = body(read(AGENT));
  for (const name of [
    'meta.json',
    'transcript.md',
    'skill.md',
    'user-interaction.md',
    'impact-rules.md',
    'handoffs/',
    'report.json',
  ]) {
    assert.ok(b.includes(name), `body does not name ${name}`);
  }
  const lines = b.split('\n').map((l) => l.trim());
  for (const line of [
    'Read every line of transcript.md in full.',
    'Read no file outside the input folder.',
    'Never name a C<nn> ID.',
  ]) {
    assert.ok(lines.includes(line), `body has no line: ${line}`);
  }
});

test('[R75-13] skill-reviewer first json block parses to the report schema', () => {
  const b = body(read(AGENT));
  const m = /```json\n([\s\S]*?)\n```/.exec(b);
  assert.ok(m, 'no fenced json block');
  const r = JSON.parse(m[1]);
  for (const k of ['wentWrong', 'wentWell', 'notChecked', 'verdict']) {
    assert.ok(k in r, `missing key: ${k}`);
  }
  assert.ok(Array.isArray(r.wentWrong) && r.wentWrong.length > 0, 'wentWrong has no item');
  const w = r.wentWrong[0];
  for (const k of ['behavior', 'outcomes', 'quotes', 'rule', 'extraSpend', 'causes', 'area', 'change']) {
    assert.ok(k in w, `wentWrong item missing key: ${k}`);
  }
  const first = (arr, name) => {
    assert.ok(Array.isArray(arr) && arr.length > 0, `${name} has no item`);
    return arr[0];
  };
  const keysOf = (o, keys, name) => {
    for (const k of keys) assert.ok(o && k in o, `${name} missing key: ${k}`);
  };
  keysOf(first(w.outcomes, 'outcomes'), ['impact', 'outcome', 'reason'], 'outcomes[0]');
  keysOf(first(w.quotes, 'quotes'), ['time', 'text'], 'quotes[0]');
  keysOf(w.rule, ['file', 'rule'], 'rule');
  keysOf(first(w.causes, 'causes'), ['part', 'step', 'sentence'], 'causes[0]');
});

test('[R75-14] README Agent Roster and Pinned Model Lists each hold a skill-reviewer row', () => {
  const text = read(README);
  for (const heading of ['## Agent Roster', '## Pinned Model Lists']) {
    const rows = tableRows(text, heading);
    const row = rows.find((r) => r.split('|')[1]?.trim() === '`skill-reviewer`');
    assert.ok(row, `${heading} has no skill-reviewer row`);
  }
});
