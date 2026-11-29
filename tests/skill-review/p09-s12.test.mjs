import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '..', '..');
const AGENT = '.github/agents/skill-reviewer.agent.md';

const HEALTH_KINDS = ['rule adherence', 'Developer contribution', 'growth without payoff', 'token cost'];
const MISS_LABELS = ['capture miss', 'decomposition miss', 'translation miss', 'requirements miss'];
const EFFICIENCY_KINDS = ['restated or re-verified', 'section never used'];

function body() {
  const p = join(REPO, AGENT);
  assert.ok(existsSync(p), `file does not exist: ${AGENT}`);
  const text = readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  return text.replace(/^---\n[\s\S]*?\n---\n/, '');
}

// Text under a level-2 heading, up to the next level-1 or level-2 heading outside a fence.
function section(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === heading);
  assert.notEqual(start, -1, `heading not found: ${heading}`);
  const out = [];
  let fenced = false;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim().startsWith('```')) fenced = !fenced;
    else if (!fenced && /^#{1,2}\s/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join('\n');
}

function jsonBlock(text, where) {
  const m = /```json\n([\s\S]*?)\n```/.exec(text);
  assert.ok(m, `no fenced json block in ${where}`);
  return JSON.parse(m[1]);
}

const hasLine = (text, line) => text.split('\n').some((l) => l.trim() === line);

const keysOf = (o, keys, name) => {
  assert.ok(o !== null && typeof o === 'object', `${name} is not an object`);
  for (const k of keys) assert.ok(Object.hasOwn(o, k), `${name} missing key: ${k}`);
};

test('[R55-51] skill-reviewer body names areas.md, the side fields, the Miss Labels, and the efficiency kinds', () => {
  const b = body();
  assert.ok(b.includes('areas.md'), 'body does not name areas.md');
  // Whole words only: "outside" and "handoffs/" must not count.
  for (const field of ['handoff', 'missLabel', 'efficiency', 'side']) {
    assert.match(b, new RegExp(`(?<![A-Za-z])${field}(?![A-Za-z])`), `body does not name ${field}`);
  }
  for (const value of [...MISS_LABELS, ...EFFICIENCY_KINDS]) {
    assert.ok(b.includes(value), `body does not name: ${value}`);
  }
});

test('[R57-13] skill-reviewer names the health kinds and its report block holds one classifier', () => {
  const b = body();
  for (const kind of HEALTH_KINDS) {
    assert.ok(b.includes(kind), `body does not name the health kind: ${kind}`);
  }
  const report = jsonBlock(b, 'the body');
  assert.ok(Array.isArray(report.wentWrong) && report.wentWrong.length > 0, 'wentWrong has no item');
  const w = report.wentWrong[0];
  keysOf(w, ['kind', 'missLabel', 'efficiency', 'handoff', 'side'], 'wentWrong[0]');
  const classifiers = ['kind', 'missLabel', 'efficiency'].filter((k) => w[k] !== null);
  assert.equal(classifiers.length, 1, `wentWrong[0] non-null classifiers: ${classifiers.join(', ') || 'none'}`);
  const [field] = classifiers;
  const listed = { kind: HEALTH_KINDS, missLabel: MISS_LABELS, efficiency: EFFICIENCY_KINDS }[field];
  assert.ok(listed.includes(w[field]), `wentWrong[0].${field} is not a listed value: ${w[field]}`);
});

test('[R76-22] skill-reviewer Recheck section names its files and answers and holds the answer schema', () => {
  const s = section(body(), '## Recheck');
  for (const name of ['recheck-questions.md', 'recheck-answers.json', 'impact-rules.md']) {
    assert.ok(s.includes(name), `Recheck section does not name ${name}`);
  }
  // Answer values count only as code or JSON strings, so prose "no" does not count.
  for (const value of ['seen', 'partial', 'no']) {
    assert.match(s, new RegExp(`\`${value}\`|"${value}"`), `Recheck section does not name the answer: ${value}`);
  }
  const r = jsonBlock(s, 'the Recheck section');
  assert.ok(Array.isArray(r.answers) && r.answers.length > 0, 'answers has no item');
  const a = r.answers[0];
  keysOf(a, ['id', 'answer', 'quote', 'outcome', 'extraSpend'], 'answers[0]');
  assert.ok(['seen', 'partial', 'no'].includes(a.answer), `answers[0].answer is not a listed value: ${a.answer}`);
  keysOf(a.quote, ['time', 'text'], 'answers[0].quote');
  keysOf(a.outcome, ['impact', 'outcome', 'reason'], 'answers[0].outcome');
});

test('[R76-23] skill-reviewer Recheck section tells the reviewer to copy each Cause ID', () => {
  const s = section(body(), '## Recheck');
  const line = 'Copy each Cause ID from recheck-questions.md into its answer.';
  assert.ok(hasLine(s, line), `Recheck section has no line: ${line}`);
});

test('[R77-11] skill-reviewer Follow-up questions section holds the quote line and the no-change line', () => {
  const s = section(body(), '## Follow-up questions');
  for (const line of [
    'Quote each claim about the Conversation with its time.',
    'Never change report.json or locked-report.md.',
  ]) {
    assert.ok(hasLine(s, line), `Follow-up questions section has no line: ${line}`);
  }
});

test('[R83-17] skill-reviewer body holds the requirements miss line', () => {
  const line = 'Give a requirements miss no Cause; copy its Area values from areas.md.';
  assert.ok(hasLine(body(), line), `body has no line: ${line}`);
});
