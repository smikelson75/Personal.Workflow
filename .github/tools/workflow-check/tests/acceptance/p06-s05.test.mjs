import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runCheck, snapshotTree } from '../support/harness.mjs';
import { validSession, SESSION_NAME } from '../support/fixtures.mjs';

const SESSION_PATH = `.workflow/sessions/${SESSION_NAME}`;
const GLOSSARY_PATH = '.workflow/language.md';
const CLEAN = 'workflow-check: 0 errors, 0 warnings\n';
const RULE = 'vocabulary/retired-in-definition';

function retiredLine(old, replacement = 'Review Record') {
  return `- \`${old}\` -> \`${replacement}\` - state moved. Retired by \`${SESSION_NAME}\`.`;
}

function glossaryOf(terms, retired) {
  return `# Language\n\n## Terms\n- \`Finding\` - a reported break.\n${terms.join('\n')}\n\n## Retired\n${retired.join('\n')}\n`;
}

function lineOf(text, exact) {
  const idx = text.split('\n').indexOf(exact);
  assert.notEqual(idx, -1, `fixture line not found: ${exact}`);
  return idx + 1;
}

function folder(glossary) {
  return { [SESSION_PATH]: validSession(), [GLOSSARY_PATH]: glossary };
}

function findingLines(result) {
  return result.stdout.split('\n').filter((l) => l.startsWith(`${GLOSSARY_PATH}:`));
}

function assertUnchanged(result, files) {
  const snap = snapshotTree(result.dir);
  for (const [rel, content] of Object.entries(files)) {
    assert.equal(readFileSync(join(result.dir, rel), 'utf8'), content);
  }
  assert.deepEqual(
    [...snap.keys()].filter((k) => snap.get(k) !== 'dir').sort(),
    Object.keys(files).sort(),
  );
}

function assertErrors(result, glossary, termLine, count, summary) {
  const lines = result.stdout.split('\n');
  const found = findingLines(result);
  assert.equal(found.length, count, `stdout was: ${result.stdout}`);
  const prefix = `${GLOSSARY_PATH}:${lineOf(glossary, termLine)}: error: ${RULE}: `;
  for (const l of found) {
    assert.ok(l.startsWith(prefix), `finding was: ${l}`);
    assert.ok(l.length - prefix.length > 0 && l.length - prefix.length <= 160);
  }
  assert.equal(lines.length, count + 2, `stdout was: ${result.stdout}`);
  assert.equal(lines[count], summary);
  assert.equal(result.code, 1);
  assert.equal(result.stderr, '');
}

test('[R89-01] a Term definition using a retired Session Chain is an error at the Term line, folder unchanged', () => {
  const term = '- `Requirement` - a testable need; ID unique across the Session Chain.';
  const glossary = glossaryOf([term], [retiredLine('Session Chain', 'Chain Link')]);
  const files = folder(glossary);
  const result = runCheck({ files });
  assertErrors(result, glossary, term, 1, 'workflow-check: 1 errors, 0 warnings');
  assertUnchanged(result, files);
});

test('[R89-02] a Term definition using the retired Ledger in lower case is an error at that line', () => {
  const term = '- `Review Record` - replaces the ledger file.';
  const glossary = glossaryOf([term], [retiredLine('Ledger')]);
  const result = runCheck({ files: folder(glossary) });
  assertErrors(result, glossary, term, 1, 'workflow-check: 1 errors, 0 warnings');
});

test('[R89-03] a retired term only in the Code part of a Term produces no Finding', () => {
  const term = '- `Review Record` - the stored record. Code: `ledger.md`';
  const glossary = glossaryOf([term], [retiredLine('Ledger')]);
  const result = runCheck({ files: folder(glossary) });
  assert.equal(result.stdout, CLEAN);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
});

test('[R89-04] a retired term in the States part of a Term is an error at that line', () => {
  const term = '- `Review Record` - the record. States: draft -> Ledger.';
  const glossary = glossaryOf([term], [retiredLine('Ledger')]);
  const result = runCheck({ files: folder(glossary) });
  assertErrors(result, glossary, term, 1, 'workflow-check: 1 errors, 0 warnings');
});

test('[R89-05] a retired term inside backticks in a definition is an error at that line', () => {
  const term = '- `Review Record` - replaces `Ledger`.';
  const glossary = glossaryOf([term], [retiredLine('Ledger')]);
  const result = runCheck({ files: folder(glossary) });
  assertErrors(result, glossary, term, 1, 'workflow-check: 1 errors, 0 warnings');
});

test('[R89-06] two retired terms in one definition are two errors at that line', () => {
  const term = '- `Review Record` - the Ledger and the Widget.';
  const glossary = glossaryOf([term], [retiredLine('Ledger'), retiredLine('Widget')]);
  const result = runCheck({ files: folder(glossary) });
  assertErrors(result, glossary, term, 2, 'workflow-check: 2 errors, 0 warnings');
  const found = findingLines(result);
  assert.ok(found.some((l) => l.includes('Ledger')));
  assert.ok(found.some((l) => l.includes('Widget')));
});
