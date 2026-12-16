import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const GUARD_HOOK = '.github/hooks/scripts/guard-locked-tests.mjs';
const WAIVER_FILE = '.workflow/mutation-waivers.json';
const LOCKED = 'tests/a.test.mjs';
const NEXT_LINES = [null, 'phase review P01', 'fixture repair S02', 'P01 S01', 'gate P01'];

function cleanEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.WORKFLOW_HOME;
  return env;
}

function hook(repo, event) {
  const out = spawnSync(process.execPath, [join(repoRoot, GUARD_HOOK)], {
    cwd: repo.dir,
    input: JSON.stringify({ cwd: repo.dir, ...event }),
    encoding: 'utf8',
    env: cleanEnv(),
  });
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

const copilotEdit = (repo, path) => hook(repo, { toolName: 'edit', toolArgs: { path } });
const claudeWrite = (repo, absPath) => hook(repo, { tool_name: 'Write', tool_input: { file_path: absPath } });

function repoWith(next, withWaiverFile) {
  const repo = tempRepo();
  repo.write(LOCKED, "import { test } from 'node:test';\ntest('locked', () => {});\n");
  repo.write('src/a.mjs', 'export const a = 1;\n');
  const sha = repo.commit('lock tests');
  if (next !== null) {
    repo.write(
      '.workflow/plans/calc/plan.md',
      ['# Plan - calc', '', '- Lane: standard', `- Tests locked: \`${sha}\``, '- Oracle: `tests`', `- Next: ${next}`, ''].join('\n'),
    );
    repo.write(
      '.workflow/plans/calc/phase-01.md',
      [
        '# P01 - Calc',
        '',
        '## S02 - Repair',
        '',
        '- **Kind:** test-fix',
        '- **Scope:** fixture',
        `- **Acceptance tests:** \`${LOCKED}\``,
        '',
      ].join('\n'),
    );
  }
  if (withWaiverFile) repo.write(WAIVER_FILE, '{"waivers": []}\n');
  repo.commit('plan');
  return repo;
}

function denied(answer) {
  return {
    top: answer.permissionDecision,
    nested: answer.hookSpecificOutput?.permissionDecision,
    reasonNamesFile: String(answer.permissionDecisionReason ?? '').includes(WAIVER_FILE),
    nestedReasonNamesFile: String(answer.hookSpecificOutput?.permissionDecisionReason ?? '').includes(WAIVER_FILE),
  };
}

const DENY = { top: 'deny', nested: 'deny', reasonNamesFile: true, nestedReasonNamesFile: true };

test('[R157-05] every edit tool call on the Waiver File is denied whatever the plan Next line says', () => {
  for (const next of NEXT_LINES) {
    for (const withFile of [false, true]) {
      const repo = repoWith(next, withFile);
      try {
        const label = `next=${next} fileExists=${withFile}`;
        assert.deepEqual(denied(copilotEdit(repo, WAIVER_FILE)), DENY, `copilot edit, ${label}`);
        assert.deepEqual(denied(claudeWrite(repo, join(repo.dir, WAIVER_FILE))), DENY, `claude Write, ${label}`);
      } finally {
        repo.cleanup();
      }
    }
  }
});

test('[R157-06] apply_patch that moves a file onto the Waiver File is denied, near-miss paths and reads are allowed', () => {
  for (const next of NEXT_LINES) {
    const repo = repoWith(next, true);
    try {
      const label = `next=${next}`;
      const patch = `*** Begin Patch\n*** Update File: src/a.mjs\n*** Move to: ${WAIVER_FILE}\n@@\n-export const a = 1;\n+export const a = 2;\n*** End Patch\n`;
      assert.deepEqual(
        denied(hook(repo, { toolName: 'apply_patch', toolArgs: { input: patch } })),
        DENY,
        `apply_patch move, ${label}`,
      );
      assert.deepEqual(copilotEdit(repo, `${WAIVER_FILE}.bak`), {}, `.bak, ${label}`);
      assert.deepEqual(copilotEdit(repo, 'docs/mutation-waivers.json'), {}, `docs copy, ${label}`);
      assert.deepEqual(
        hook(repo, { tool_name: 'Read', tool_input: { file_path: join(repo.dir, WAIVER_FILE) } }),
        {},
        `Read, ${label}`,
      );
    } finally {
      repo.cleanup();
    }
  }
});
