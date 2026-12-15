import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const skillPath = join(repoRoot, 'language-addons', 'node-esm', 'stryker-node-esm', 'SKILL.md');
const HEADING = '## Fix-round guardrails';

const splitLines = (text) => text.split(/\r?\n/);
const isBoundary = (line) => line.startsWith('# ') || line.startsWith('## ');

// Returns a list of problems; line problems read `line <n>: <text>` (1-based).
function checkGuardrails(text) {
  const lines = splitLines(text);
  const problems = [];
  const headings = [];
  lines.forEach((line, i) => {
    if (line.trimEnd() === HEADING) headings.push(i);
  });
  if (headings.length === 0) {
    problems.push('missing heading: ' + HEADING);
    return problems;
  }
  if (headings.length > 1) {
    problems.push('heading appears ' + headings.length + ' times: ' + HEADING);
    return problems;
  }
  let end = lines.length;
  for (let i = headings[0] + 1; i < lines.length; i += 1) {
    if (isBoundary(lines[i])) {
      end = i;
      break;
    }
  }
  let bullets = 0;
  for (let i = headings[0] + 1; i < end; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    if (/^- \S/.test(line)) {
      bullets += 1;
    } else {
      problems.push('line ' + (i + 1) + ': ' + line);
    }
  }
  if (bullets === 0) problems.push('section holds no bullet');
  return problems;
}

// Splits real text into { before, section (heading..end exclusive), after }.
function locate(text) {
  const lines = splitLines(text);
  const h = lines.findIndex((l) => l.trimEnd() === HEADING);
  assert.ok(h >= 0, 'SKILL.md must hold the "' + HEADING + '" heading');
  let end = lines.length;
  for (let i = h + 1; i < lines.length; i += 1) {
    if (isBoundary(lines[i])) {
      end = i;
      break;
    }
  }
  const body = lines.slice(h + 1, end);
  const bulletIdx = body.map((l, i) => (/^- \S/.test(l) ? i : -1)).filter((i) => i >= 0);
  return { before: lines.slice(0, h), heading: lines[h], body, bulletIdx, after: lines.slice(end) };
}

const build = (parts) => parts.join('\n');

test('[R166-01] stryker-node-esm SKILL.md holds one well-formed Fix-round guardrails section', () => {
  const text = readFileSync(skillPath, 'utf8');
  const count = splitLines(text).filter((l) => l.trimEnd() === HEADING).length;
  assert.equal(count, 1, 'exactly one "' + HEADING + '" heading');
  assert.deepEqual(checkGuardrails(text), []);
});

test('[R166-02] the structure check passes a valid section and fails each fault naming its line', () => {
  const real = readFileSync(skillPath, 'utf8');
  const loc = locate(real);
  assert.ok(loc.bulletIdx.length >= 2, 'real section holds at least two bullets');
  const bullets = loc.body.filter((l) => /^- \S/.test(l));

  const make = (bodyLines, { keepHeading = true, extraAfter = [] } = {}) => ({
    lines: [
      ...loc.before,
      ...(keepHeading ? [loc.heading] : []),
      ...bodyLines,
      '## 1. Setup',
      ...loc.after,
      ...extraAfter,
    ],
    start: loc.before.length + (keepHeading ? 1 : 0),
  });

  // valid: blank line between two bullets, then `## 1. Setup` directly after
  const valid = make([bullets[0], '', ...bullets.slice(1)]);
  assert.deepEqual(checkGuardrails(build(valid.lines)), []);
  assert.deepEqual(checkGuardrails(valid.lines.join('\r\n')), [], 'CRLF accepted');

  // faults that name an injected line
  const injections = [
    ['wrapped continuation line', '  continues on a second line'],
    ['nested bullet', '  - spawnSync'],
    ['sub-heading', '### More'],
    ['paragraph line', 'Plain paragraph text.'],
    ['empty bullet', '- '],
  ];
  for (const [name, injected] of injections) {
    const c = make([bullets[0], injected, ...bullets.slice(1)]);
    const lineNo = c.start + 2; // 1-based number of the injected line
    const problems = checkGuardrails(build(c.lines));
    assert.ok(problems.length > 0, name + ' fails');
    const hit = problems.find((p) => p.startsWith('line ' + lineNo + ':'));
    assert.ok(hit, name + ' names line ' + lineNo + ', got ' + JSON.stringify(problems));
    assert.ok(hit.includes(injected), name + ' names the offending text');
    assert.ok(
      !problems.some((p) => /^line \d+:/.test(p) && !p.startsWith('line ' + lineNo + ':')),
      name + ' names only the injected line',
    );
  }

  // no heading
  const noHeading = make([...bullets], { keepHeading: false });
  assert.ok(checkGuardrails(build(noHeading.lines)).length > 0, 'no heading fails');

  // two headings
  const two = make([...bullets], { extraAfter: ['', HEADING, '- another'] });
  assert.ok(checkGuardrails(build(two.lines)).length > 0, 'two headings fail');

  // no bullet
  const none = make(['']);
  assert.ok(checkGuardrails(build(none.lines)).length > 0, 'no bullet fails');
});
