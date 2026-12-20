import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCheck } from '../support/harness.mjs';
import { validSession, SESSION_NAME } from '../support/fixtures.mjs';

const SESSION_PATH = `.workflow/sessions/${SESSION_NAME}`;
const GLOSSARY_PATH = '.workflow/language.md';

function lineOf(text, exact) {
  const idx = text.split('\n').indexOf(exact);
  assert.notEqual(idx, -1, `fixture line not found: ${exact}`);
  return idx + 1;
}

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Glossary with `count` Terms (Finding plus filler Terms), blank line before ## Retired.
function glossaryWithTerms(count) {
  const terms = ['- `Finding` - a reported break.'];
  for (let i = 2; i <= count; i++) {
    terms.push(`- \`Term${String(i).padStart(3, '0')}\` - a named thing.`);
  }
  return `# Language\n\n## Terms\n${terms.join('\n')}\n\n## Retired\n`;
}

test('[R90-01] Glossary with 151 Terms is one glossary-size warning, summary 0 errors 1 warnings, exit 0', () => {
  const glossary = glossaryWithTerms(151);
  const result = runCheck({ files: { [SESSION_PATH]: validSession(), [GLOSSARY_PATH]: glossary } });
  const prefix = `${GLOSSARY_PATH}:${lineOf(glossary, '## Terms')}: warning: excess/glossary-size: `;
  const lines = result.stdout.split('\n');
  assert.match(result.stdout, new RegExp(`^${escape(prefix)}\\S.*\\n`), `stdout was: ${result.stdout}`);
  assert.equal(lines.length, 3, `expected one finding and a summary, got: ${result.stdout}`);
  assert.equal(lines[1], 'workflow-check: 0 errors, 1 warnings');
  assert.equal(lines[2], '');
  assert.match(lines[0], /151/);
  assert.ok(lines[0].length - prefix.length <= 160);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
});

test('[R90-02] Glossary with exactly 150 Terms produces no glossary-size Finding', () => {
  const result = runCheck({
    files: { [SESSION_PATH]: validSession(), [GLOSSARY_PATH]: glossaryWithTerms(150) },
  });
  assert.equal(result.stdout, 'workflow-check: 0 errors, 0 warnings\n');
  assert.doesNotMatch(result.stdout, /excess\/glossary-size/);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
});
