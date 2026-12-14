import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot } from '../../support/harness.mjs';

const CORE_TRACE = '.github/tools/workflow-core/scripts/trace.mjs';
const CHECK_TRACE = '.github/tools/workflow-check/scripts/trace.mjs';
const LS = '\u2028';
// Built from parts so this file holds no literal tag other than its own test titles.
const ID = ['R1', '01'].join('-');
const PASSING = `${'['}${ID}] totals add up`;
const FAILING = `totals${LS}rows`;

// The nested test run must report as a top-level run, not as a child of this one.
function cleanEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  return env;
}

function withTempDir(body) {
  const dir = mkdtempSync(join(tmpdir(), 'trace-ls-'));
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function node(cwd, args) {
  return spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: cleanEnv() });
}

test('[R14-12] core traceability fails and names an unlisted failing test whose title holds U+2028', () => {
  withTempDir((dir) => {
    const tap = join(dir, 'run.tap');
    writeFileSync(
      tap,
      [
        'TAP version 13',
        `ok 1 - ${PASSING}`,
        `not ok 2 - ${FAILING}`,
        '1..2',
        '# tests 2',
        '# pass 1',
        '# fail 1',
        '',
      ].join('\n'),
    );

    const out = node(dir, [join(repoRoot, CORE_TRACE), '--tap', tap, ID]);

    assert.equal(out.status, 1, `trace exit status; stderr: ${out.stderr}`);
    assert.ok(out.stderr.includes(FAILING), 'stderr names the unlisted failing test');
    assert.doesNotMatch(out.stderr, /no passing test for/);
  });
});

test('[R14-13] workflow-check traceability fails on a failing test whose title holds U+2028', () => {
  withTempDir((dir) => {
    mkdirSync(join(dir, 'scripts'));
    mkdirSync(join(dir, 'tests', 'acceptance'), { recursive: true });
    const script = join(dir, 'scripts', 'trace.mjs');
    copyFileSync(join(repoRoot, CHECK_TRACE), script);
    writeFileSync(
      join(dir, 'tests', 'acceptance', 'x.test.mjs'),
      [
        "import { test } from 'node:test';",
        `test(${JSON.stringify(PASSING)}, () => {});`,
        // The fixture source spells the separator as an escape; the reported title holds the character.
        "test('totals\\u2028rows', () => { throw new Error('rows differ'); });",
        '',
      ].join('\n'),
    );

    const out = node(dir, [script, ID]);

    assert.equal(out.status, 1, `trace exit status; stderr: ${out.stderr}`);
    assert.doesNotMatch(out.stderr, /no passing test for/);
  });
});
