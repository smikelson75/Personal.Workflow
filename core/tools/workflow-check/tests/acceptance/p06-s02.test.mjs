import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCheck } from '../support/harness.mjs';
import { validSession, validGlossary, SESSION_NAME } from '../support/fixtures.mjs';

const SESSION_PATH = `.workflow/sessions/${SESSION_NAME}`;
const RETIRED_LINE =
  '- `Ledger` -> `Review Record` - state now held in the Review Record. Retired by `context-2026-11-27-0000.md`.';

test('[R87-05] a Retired by naming a missing Session file is a chain/broken-link error at that Retired line', () => {
  const glossary = validGlossary() + RETIRED_LINE + '\n';
  const lineNo = glossary.split('\n').indexOf(RETIRED_LINE) + 1;
  const result = runCheck({
    files: { [SESSION_PATH]: validSession(), '.workflow/language.md': glossary },
  });
  const lines = result.stdout.split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 2, `expected one Finding and a summary, got:\n${result.stdout}`);
  assert.ok(
    lines[0].startsWith(`.workflow/language.md:${lineNo}: error: chain/broken-link: `),
    `got: ${lines[0]}`,
  );
  assert.equal(lines[1], 'workflow-check: 1 errors, 0 warnings');
  assert.equal(result.code, 1);
  assert.equal(result.stderr, '');
});
