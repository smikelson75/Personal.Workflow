import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot } from '../../support/harness.mjs';

const CORE_TRACE = '.github/tools/workflow-core/scripts/trace.mjs';
const LS = '\u2028';
// Built from parts so this file holds no literal tag other than its own test titles.
const ID = ['R1', '01'].join('-');
const PASSING = `${'['}${ID}] totals add up`;
const KNOWN = `totals${LS}rows`;

// The script under test must run as it does outside a test run.
function cleanEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  return env;
}

// A phase file for phase 2 whose one Known Failure is owned by the later phase 4.
function withPhaseFile(body) {
  const dir = mkdtempSync(join(tmpdir(), 'trace-known-ls-'));
  try {
    const phase = join(dir, 'phase-02.md');
    writeFileSync(phase, ['# P02 - x', '', '- **Known failures:**', `  - \`${KNOWN}\` - owner P04`, ''].join('\n'));
    body(dir, phase);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function trace(cwd, args) {
  return spawnSync(process.execPath, [join(repoRoot, CORE_TRACE), ...args], { cwd, encoding: 'utf8', env: cleanEnv() });
}

test('[R14-14] core traceability excludes a Known Failure entry whose title holds U+2028', () => {
  withPhaseFile((dir, phase) => {
    const tap = join(dir, 'run.tap');
    writeFileSync(
      tap,
      [
        'TAP version 13',
        `ok 1 - ${PASSING}`,
        `not ok 2 - ${KNOWN}`,
        '1..2',
        '# tests 2',
        '# pass 1',
        '# fail 1',
        '',
      ].join('\n'),
    );

    const out = trace(dir, ['--tap', tap, '--phase-file', phase, ID]);

    assert.equal(out.status, 0, `trace exit status; stderr: ${out.stderr}`);
    assert.doesNotMatch(out.stderr, /unlisted failing test/);
    assert.doesNotMatch(out.stderr, /no passing test for/);
  });
});

test('[R14-15] core traceability prints a skip pattern for a Known Failure entry whose title holds U+2028', () => {
  withPhaseFile((dir, phase) => {
    const out = trace(dir, ['--phase-file', phase, '--skip-pattern']);

    assert.equal(out.status, 0, `trace exit status; stderr: ${out.stderr}`);
    assert.equal(out.stdout.replace(/\n$/, ''), `^${KNOWN}$`, 'printed skip pattern');
  });
});
