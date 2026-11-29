import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCheck } from '../support/harness.mjs';
import { validSession, SESSION_NAME } from '../support/fixtures.mjs';

const SESSION_PATH = `.workflow/sessions/${SESSION_NAME}`;
const GLOSSARY_PATH = '.workflow/language.md';
const CLEAN = 'workflow-check: 0 errors, 0 warnings\n';

function glossary(...terms) {
  const lines = terms.map((t) => `- \`${t}\` - a defined thing.`);
  return `# Language\n\n## Terms\n${lines.join('\n')}\n\n## Retired\n`;
}

function lineOf(text, exact) {
  const idx = text.split('\n').indexOf(exact);
  assert.notEqual(idx, -1, `fixture line not found: ${exact}`);
  return idx + 1;
}

function run(bullet, terms) {
  const session = validSession({ sections: { Language: bullet } });
  const result = runCheck({
    files: { [SESSION_PATH]: session, [GLOSSARY_PATH]: glossary(...terms) },
  });
  return { session, result };
}

function assertMissing(result, line, names) {
  const lines = result.stdout.split('\n');
  const prefix = `${SESSION_PATH}:${line}: error: vocabulary/missing-term: `;
  assert.equal(lines.length, names.length + 2, `stdout was: ${result.stdout}`);
  names.forEach((name, i) => {
    assert.ok(lines[i].startsWith(prefix), `stdout was: ${result.stdout}`);
    assert.ok(lines[i].includes(name), `finding should name ${name}: ${lines[i]}`);
    assert.ok(lines[i].length - prefix.length <= 160);
  });
  assert.equal(lines[names.length], `workflow-check: ${names.length} errors, 0 warnings`);
  assert.equal(lines[names.length + 1], '');
  assert.equal(result.code, 1);
  assert.equal(result.stderr, '');
}

test('[R91-01] every backticked span before the first " - " is declared; the missing one is reported', () => {
  const bullet = '- `Executive Summary`, `Widget` - Skill Review outputs.';
  const { session, result } = run(bullet, ['Executive Summary']);
  assertMissing(result, lineOf(session, bullet), ['Widget']);
  assert.doesNotMatch(result.stdout, /Executive Summary/);
});

test('[R91-02] a backticked span after the first " - " is not declared', () => {
  const { result } = run('- `Fix Cause` - replaces `Apply Observation`.', ['Fix Cause']);
  assert.equal(result.stdout, CLEAN);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
});

test('[R91-03] a bullet opening with new: declares every backticked span in it', () => {
  const bullet = '- new: `Home Repo`, `Widget`.';
  const { session, result } = run(bullet, ['Home Repo']);
  assertMissing(result, lineOf(session, bullet), ['Widget']);
  assert.doesNotMatch(result.stdout, /Home Repo/);
});

test('[R91-04] a bullet opening with plain text declares nothing', () => {
  const { result } = run('- Restored terms this session; full definitions in `language.md`.', ['Finding']);
  assert.equal(result.stdout, CLEAN);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
});

test('[R91-05] a bullet with no " - " declares every backticked span, one error each', () => {
  const bullet = '- `Alpha`, `Widget`';
  const { session, result } = run(bullet, ['Finding']);
  assertMissing(result, lineOf(session, bullet), ['Alpha', 'Widget']);
});
