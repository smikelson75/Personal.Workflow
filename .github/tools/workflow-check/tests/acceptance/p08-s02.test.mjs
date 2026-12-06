import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCheck } from '../support/harness.mjs';
import { validSession } from '../support/fixtures.mjs';

const GLOSSARY_PATH = '.workflow/language.md';
const P = (name) => `.workflow/sessions/${name}`;

const S_1201 = 'context-2026-11-26-1201.md';
const S_1519 = 'context-2026-11-26-1519.md';
const S_1748 = 'context-2026-11-28-1748.md';
const S_MISSING_A = 'context-2026-11-27-0000.md';
const S_MISSING_B = 'context-2026-11-27-0100.md';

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

const DEFAULT_TERMS = [
  '- `Finding` - a reported break.',
  '- `Review Record` - the kept review state.',
  '- `Executive Summary` - the short report of changes.',
];

function glossaryText(retiredLines, terms = DEFAULT_TERMS) {
  return '# Language\n\n## Terms\n' + terms.join('\n') + '\n\n## Retired\n' + retiredLines.join('\n') + '\n';
}

function retiredLine(old, by, replacement = 'Review Record') {
  return `- \`${old}\` -> \`${replacement}\` - state now held in the ${replacement}. Retired by \`${by}\`.`;
}

function build(specs, retiredLines, terms) {
  const texts = sessionTexts(specs);
  const glossary = glossaryText(retiredLines, terms);
  const files = { [GLOSSARY_PATH]: glossary };
  for (const [name, text] of Object.entries(texts)) files[P(name)] = text;
  return { files, texts, glossary };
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

// expected: [{ path, line, severity, rule }]; asserts exactly these Findings, the summary, and the exit code.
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

const G = (glossary, needle) => ({ path: GLOSSARY_PATH, line: lineOf(glossary, needle) });

const USE = '- the Ledger is read before each step.';

function ledgerFolder(retiredLines) {
  return build(
    [
      { name: S_1201, sections: { Workflow: USE } },
      { name: S_1519, sections: { Workflow: USE } },
      { name: S_1748 },
    ],
    retiredLines,
  );
}

test('[R85-05] the earliest validly named Session sets the exemption when the later-named line comes first', () => {
  const first = retiredLine('Ledger', S_1748);
  const second = retiredLine('ledger', S_1201, 'Executive Summary');
  const { files, texts, glossary } = ledgerFolder([first, second]);
  const result = runCheck({ files });
  assertFindings(result, [
    { ...G(glossary, second), severity: 'error', rule: 'vocabulary/glossary-conflict' },
    { path: P(S_1519), line: lineOf(texts[S_1519], USE), severity: 'warning', rule: 'vocabulary/retired-term' },
  ]);
  assert.equal(result.code, 1);
});

test('[R85-06] the exemption does not depend on the order of the Retired lines', () => {
  const first = retiredLine('ledger', S_1201, 'Executive Summary');
  const second = retiredLine('Ledger', S_1748);
  const { files, texts, glossary } = ledgerFolder([first, second]);
  const result = runCheck({ files });
  assertFindings(result, [
    { ...G(glossary, second), severity: 'error', rule: 'vocabulary/glossary-conflict' },
    { path: P(S_1519), line: lineOf(texts[S_1519], USE), severity: 'warning', rule: 'vocabulary/retired-term' },
  ]);
});

test('[R85-07] a valid Retired line still exempts when another line for the same old term names a missing Session', () => {
  const first = retiredLine('Ledger', S_MISSING_A);
  const second = retiredLine('Ledger', S_1748);
  const { files, glossary } = build(
    [{ name: S_1519, sections: { Language: '- `Ledger` - the old review state.' } }, { name: S_1748 }],
    [first, second],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { ...G(glossary, first), severity: 'error', rule: 'chain/broken-link' },
    { ...G(glossary, second), severity: 'error', rule: 'vocabulary/glossary-conflict' },
  ]);
});

test('[R85-08] an old term whose Retired lines all name missing Sessions gives no exemption', () => {
  const first = retiredLine('Ledger', S_MISSING_A);
  const second = retiredLine('Ledger', S_MISSING_B);
  const declaration = '- `Ledger` - the old review state.';
  const { files, texts, glossary } = build(
    [{ name: S_1519, sections: { Language: declaration } }, { name: S_1748 }],
    [first, second],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { ...G(glossary, first), severity: 'error', rule: 'chain/broken-link' },
    { ...G(glossary, second), severity: 'error', rule: 'chain/broken-link' },
    { ...G(glossary, second), severity: 'error', rule: 'vocabulary/glossary-conflict' },
    { path: P(S_1519), line: lineOf(texts[S_1519], declaration), severity: 'error', rule: 'vocabulary/missing-term' },
  ]);
});

test('[R85-09] a definition using an old term on two Retired lines is one retired-in-definition error', () => {
  const first = retiredLine('Ledger', S_1748);
  const second = retiredLine('ledger', S_1201, 'Executive Summary');
  const archive = '- `Archive` - the copy of the ledger kept after each run.';
  const { files, glossary } = build(
    [{ name: S_1201 }, { name: S_1519 }, { name: S_1748 }],
    [first, second],
    [...DEFAULT_TERMS, archive],
  );
  const result = runCheck({ files });
  assertFindings(result, [
    { ...G(glossary, second), severity: 'error', rule: 'vocabulary/glossary-conflict' },
    { ...G(glossary, archive), severity: 'error', rule: 'vocabulary/retired-in-definition' },
  ]);
});
