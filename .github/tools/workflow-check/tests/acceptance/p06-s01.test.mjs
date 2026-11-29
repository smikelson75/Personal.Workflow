import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCheck } from '../support/harness.mjs';
import { validSession, SESSION_NAME } from '../support/fixtures.mjs';

const SESSION_PATH = `.workflow/sessions/${SESSION_NAME}`;
const GLOSSARY_PATH = '.workflow/language.md';
const CLEAN = 'workflow-check: 0 errors, 0 warnings\n';
const REASON = 'state now held in the Review Record.';
const BY = `Retired by \`${SESSION_NAME}\`.`;

function folder(glossary) {
  return { [SESSION_PATH]: validSession(), [GLOSSARY_PATH]: glossary };
}

function glossaryWith(retired) {
  return `# Language\n\n## Terms\n- \`Finding\` - a reported break.\n\n## Retired\n${retired}\n`;
}

function lineOf(text, exact) {
  const idx = text.split('\n').indexOf(exact);
  assert.notEqual(idx, -1, `fixture line not found: ${exact}`);
  return idx + 1;
}

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertSingleGlossaryError(result, ruleId, line) {
  const prefix = `${GLOSSARY_PATH}:${line}: error: ${ruleId}: `;
  const lines = result.stdout.split('\n');
  assert.match(result.stdout, new RegExp(`^${escape(prefix)}\\S.*\\n`), `stdout was: ${result.stdout}`);
  assert.equal(lines.length, 3, `expected one finding and a summary, got: ${result.stdout}`);
  assert.equal(lines[1], 'workflow-check: 1 errors, 0 warnings');
  assert.equal(lines[2], '');
  assert.ok(lines[0].length - prefix.length <= 160);
  assert.equal(result.code, 1);
  assert.equal(result.stderr, '');
}

test('[R87-01] Retired line naming an existing Session produces no Finding', () => {
  const glossary = glossaryWith(`- \`Ledger\` -> \`Review Record\` - ${REASON} ${BY}`);
  const result = runCheck({ files: folder(glossary) });
  assert.equal(result.stdout, CLEAN);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
});

test('[R87-02] Retired line without Retired by is a glossary-term-format error at that line', () => {
  const bad = `- \`Ledger\` -> \`Review Record\` - ${REASON}`;
  const glossary = glossaryWith(bad);
  const result = runCheck({ files: folder(glossary) });
  assertSingleGlossaryError(result, 'structure/glossary-term-format', lineOf(glossary, bad));
});

test('[R87-03] Retired line with two Retired by parts is a glossary-term-format error at that line', () => {
  const bad = `- \`Ledger\` -> \`Review Record\` - ${REASON} ${BY} ${BY}`;
  const glossary = glossaryWith(bad);
  const result = runCheck({ files: folder(glossary) });
  assertSingleGlossaryError(result, 'structure/glossary-term-format', lineOf(glossary, bad));
});

test('[R87-04] Retired by naming a non-Session file is a glossary-term-format error at that line', () => {
  const bad = `- \`Ledger\` -> \`Review Record\` - ${REASON} Retired by \`notes.md\`.`;
  const glossary = glossaryWith(bad);
  const result = runCheck({ files: folder(glossary) });
  assertSingleGlossaryError(result, 'structure/glossary-term-format', lineOf(glossary, bad));
});
