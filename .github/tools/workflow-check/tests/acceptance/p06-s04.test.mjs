import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCheck } from '../support/harness.mjs';
import { validSession } from '../support/fixtures.mjs';

const GLOSSARY_PATH = '.workflow/language.md';
const P = (name) => `.workflow/sessions/${name}`;
const CLEAN = 'workflow-check: 0 errors, 0 warnings\n';

const S_1000 = 'context-2026-11-25-1000.md';
const S_1519 = 'context-2026-11-26-1519.md';
const S_1748 = 'context-2026-11-28-1748.md';
const S_2052 = 'context-2026-11-28-2052.md';
const S_0926 = 'context-2026-11-29-0926.md';
const S_3000 = 'context-2026-11-30-1000.md';

function titleFor(name) {
  const m = /^context-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\.md$/.exec(name);
  return `# Context - ${m[1]} ${m[2]}:${m[3]}`;
}

// specs: [{ name, sections }] in chain order; each later Session extends the previous one.
function sessionTexts(specs) {
  const texts = {};
  specs.forEach((spec, i) => {
    const n = i + 1;
    texts[spec.name] = validSession({
      relationship: i === 0 ? 'new' : 'extend',
      title: titleFor(spec.name),
      header: i === 0 ? [] : [`- Builds on: \`${specs[i - 1].name}\``],
      sections: {
        Requirements: `- R${n} - Users can run step ${n}. Accept: it runs.`,
        ...(spec.sections ?? {}),
      },
    });
  });
  return texts;
}

function glossary(retiredLines) {
  return (
    '# Language\n\n## Terms\n- `Finding` - a reported break.\n- `Review Record` - the kept review state.\n\n## Retired\n' +
    retiredLines.join('\n') +
    '\n'
  );
}

function retiredLine(old, by) {
  return `- \`${old}\` -> \`Review Record\` - state now held in the Review Record. Retired by \`${by}\`.`;
}

function build(specs, retiredLines) {
  const texts = sessionTexts(specs);
  const files = { [GLOSSARY_PATH]: glossary(retiredLines) };
  for (const [name, text] of Object.entries(texts)) files[P(name)] = text;
  return { files, texts };
}

function lineOf(text, needle) {
  const idx = text.split('\n').findIndex((l) => l.includes(needle));
  assert.notEqual(idx, -1, `fixture line not found: ${needle}`);
  return idx + 1;
}

const FINDING = /^(.+?):(\d+): (error|warning): ([a-z0-9-]+\/[a-z0-9-]+): (.*)$/;

function parse(stdout) {
  return stdout
    .split('\n')
    .map((l) => FINDING.exec(l))
    .filter(Boolean)
    .map((m) => ({ path: m[1], line: Number(m[2]), severity: m[3], rule: m[4], message: m[5] }));
}

// expected: [{ path, line, severity, rule }]; asserts exactly these Findings and the summary.
function assertFindings(result, expected) {
  const got = parse(result.stdout);
  const key = (f) => `${f.path}:${f.line}:${f.severity}:${f.rule}`;
  assert.deepEqual(got.map(key).sort(), expected.map(key).sort(), `stdout was: ${result.stdout}`);
  for (const f of got) assert.ok(f.message.length > 0 && f.message.length <= 160);
  const errors = expected.filter((f) => f.severity === 'error').length;
  const warnings = expected.length - errors;
  const lines = result.stdout.split('\n');
  assert.equal(lines.length, expected.length + 2, `stdout was: ${result.stdout}`);
  assert.equal(lines[lines.length - 2], `workflow-check: ${errors} errors, ${warnings} warnings`);
  assert.equal(result.code, errors > 0 ? 1 : 0);
  assert.equal(result.stderr, '');
}

test('[R85-01] Language declaration of a term retired by a later Session produces no Finding and exit 0', () => {
  const { files } = build(
    [
      { name: S_1519, sections: { Language: '- `Apply Observation` - the applying skill.' } },
      { name: S_2052 },
    ],
    [retiredLine('Apply Observation', S_2052)],
  );
  const result = runCheck({ files });
  assert.equal(result.stdout, CLEAN);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
});

test('[R85-02] the retiring Session itself may use the retired term without a retired-term Finding', () => {
  const { files } = build(
    [
      { name: S_1519 },
      { name: S_2052, sections: { Decisions: '- retire Apply Observation in favor of Review Record.' } },
    ],
    [retiredLine('Apply Observation', S_2052)],
  );
  const result = runCheck({ files });
  assert.equal(parse(result.stdout).filter((f) => f.rule === 'vocabulary/retired-term').length, 0, result.stdout);
  assert.equal(result.stdout, CLEAN);
  assert.equal(result.code, 0);
});

test('[R85-03] declared term with no Glossary Term or Retired line is a missing-term error', () => {
  const { files, texts } = build(
    [{ name: S_1519, sections: { Language: '- `Widget` - a made-up thing.' } }],
    [],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { path: P(S_1519), line: lineOf(texts[S_1519], '- `Widget`'), severity: 'error', rule: 'vocabulary/missing-term' },
  ]);
});

test('[R85-04] only the term retired before the Session is flagged when both share a line', () => {
  const { files, texts } = build(
    [
      { name: S_1000 },
      { name: S_1519, sections: { Workflow: '- the Ledger and Old way -> see output.' } },
      { name: S_1748 },
    ],
    [retiredLine('Ledger', S_1748), retiredLine('Old', S_1000)],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { path: P(S_1519), line: lineOf(texts[S_1519], 'the Ledger and Old way'), severity: 'warning', rule: 'vocabulary/retired-term' },
  ]);
  const message = parse(result.stdout)[0].message;
  assert.match(message, /\bOld\b/);
  assert.doesNotMatch(message, /Ledger/);
});

test('[R86-01] declaring a term retired by an earlier Session is a missing-term error at the bullet', () => {
  const { files, texts } = build(
    [
      { name: S_2052 },
      { name: S_3000, sections: { Language: '- `Apply Observation` - the applying skill.' } },
    ],
    [retiredLine('Apply Observation', S_2052)],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { path: P(S_3000), line: lineOf(texts[S_3000], '- `Apply Observation`'), severity: 'error', rule: 'vocabulary/missing-term' },
  ]);
});

test('[R86-02] a Session after the retiring one using the retired term gets a retired-term warning', () => {
  const { files, texts } = build(
    [
      { name: S_1748 },
      { name: S_0926, sections: { Decisions: '- restoring the Ledger.' } },
    ],
    [retiredLine('Ledger', S_1748)],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { path: P(S_0926), line: lineOf(texts[S_0926], 'restoring the Ledger'), severity: 'warning', rule: 'vocabulary/retired-term' },
  ]);
});

test('[R87-06] a Retired line without Retired by exempts nothing', () => {
  const bad = '- `Ledger` -> `Review Record` - state now held in the Review Record.';
  const { files, texts } = build(
    [
      { name: S_1519, sections: { Language: '- `Ledger` - the old record.' } },
      { name: S_2052 },
    ],
    [bad],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { path: GLOSSARY_PATH, line: lineOf(files[GLOSSARY_PATH], bad), severity: 'error', rule: 'structure/glossary-term-format' },
    { path: P(S_1519), line: lineOf(texts[S_1519], '- `Ledger`'), severity: 'error', rule: 'vocabulary/missing-term' },
  ]);
});

test('[R87-07] a Retired by naming a missing Session is a broken link and exempts nothing', () => {
  const missing = 'context-2026-11-30-0000.md';
  const { files, texts } = build(
    [
      { name: S_1519, sections: { Workflow: '- the Ledger way -> see output.' } },
      { name: S_2052 },
    ],
    [retiredLine('Ledger', missing)],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { path: GLOSSARY_PATH, line: lineOf(files[GLOSSARY_PATH], 'Retired by'), severity: 'error', rule: 'chain/broken-link' },
    { path: P(S_1519), line: lineOf(texts[S_1519], 'the Ledger way'), severity: 'warning', rule: 'vocabulary/retired-term' },
  ]);
});
