import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCheck } from '../support/harness.mjs';
import { validSession, SESSION_NAME } from '../support/fixtures.mjs';
import { retiredSkeletonLine, skeletonHasRetiredBy } from '../support/retired-skeleton.mjs';

const FORMAT_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..', '..', '..', '..', '..',
  '.github', 'skills', 'brain-storm', 'references', 'LANGUAGE-FORMAT.md',
);

function skeleton() {
  const line = retiredSkeletonLine(readFileSync(FORMAT_FILE, 'utf8'));
  assert.notEqual(line, null, 'LANGUAGE-FORMAT.md has no "- " line after "## Retired" in its code block');
  return line;
}

test('[R87-08] the LANGUAGE-FORMAT Retired skeleton line, filled in, passes the Glossary check', () => {
  const line = skeleton();
  assert.ok(skeletonHasRetiredBy(line), `skeleton line lacks the Retired by part: ${line}`);
  const filled = line.replace('YYYY-MM-DD-HHmm', '2026-11-20-1124');
  const glossary = `# Language\n\n## Terms\n- \`Finding\` - a reported break.\n\n## Retired\n${filled}\n`;
  const result = runCheck({
    files: {
      [`.workflow/sessions/${SESSION_NAME}`]: validSession(),
      '.workflow/language.md': glossary,
    },
  });
  assert.doesNotMatch(result.stdout, /structure\/glossary-term-format/, `unexpected Finding:\n${result.stdout}`);
});

test('[R87-09] the skeleton check rejects the Retired line without its Retired by part', () => {
  const line = skeleton();
  const stripped = line.replace(/\s*Retired by `[^`]*`\.?$/, '');
  assert.ok(!stripped.includes('Retired by'));
  assert.equal(skeletonHasRetiredBy(stripped), false);
  assert.equal(skeletonHasRetiredBy('- `OldTerm` -> `Term` - reason'), false);
});
