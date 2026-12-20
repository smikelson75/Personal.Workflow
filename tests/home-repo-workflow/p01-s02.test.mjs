import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { read, repoRoot } from '../../core/tools/workflow-core/support/harness.mjs';

// The path the registration names: the guard inside a copy-layout Project Repo.
const GUARD_PATH = '.github/hooks/scripts/guard-locked-tests.mjs';

function claudeCommands() {
  const settings = JSON.parse(read('core/claude-settings.json'));
  const entries = settings?.hooks?.PreToolUse;
  assert.ok(Array.isArray(entries), 'hooks.PreToolUse is an array');
  return entries
    .flatMap((entry) => (Array.isArray(entry.hooks) ? entry.hooks : []))
    .filter((hook) => hook.type === 'command' && typeof hook.command === 'string' && hook.command.includes(GUARD_PATH));
}

// A file tracked at a plan's Tests locked ref under that plan's Oracle, in a plan
// whose Next leaves the lock active.
function lockedFileInThisRepo() {
  const plansDir = join(repoRoot, '.workflow', 'plans');
  for (const slug of readdirSync(plansDir).sort()) {
    const planPath = join(plansDir, slug, 'plan.md');
    if (!existsSync(planPath)) continue;
    const plan = readFileSync(planPath, 'utf8');
    const ref = plan.match(/^- Tests locked: `([0-9a-f]{7,40})`/m)?.[1];
    const next = plan.match(/^- Next: (.*)$/m)?.[1] ?? '';
    const oracle = [...(plan.match(/^- Oracle: (.*)$/m)?.[1] ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    if (!ref || oracle.length === 0 || /^(phase review|fixture repair)\b/.test(next)) continue;
    const tracked = execFileSync('git', ['-C', repoRoot, 'ls-tree', '-r', '--name-only', ref, '--', ...oracle], {
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean);
    if (tracked.length > 0) return join(repoRoot, tracked[0]);
  }
  throw new Error('no plan in .workflow/plans/ locks a tracked file');
}

test('[R35-15] core/claude-settings.json registers the guard as a Claude Code PreToolUse command', () => {
  assert.ok(existsSync(join(repoRoot, 'core/claude-settings.json')), 'core/claude-settings.json exists');
  assert.ok(claudeCommands().length > 0, `a PreToolUse command hook runs ${GUARD_PATH}`);
});

test('[R35-17] the registered Claude Code command denies a locked file in this repository', () => {
  const [hook] = claudeCommands();
  assert.ok(hook, `a PreToolUse command hook runs ${GUARD_PATH}`);
  const root = realpathSync.native(repoRoot);
  const target = lockedFileInThisRepo();
  const project = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfcopy-')));
  try {
    cpSync(join(repoRoot, 'core/hooks'), join(project, '.github/hooks'), { recursive: true });
    const res = spawnSync(hook.command, {
      cwd: root,
      shell: true,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: project },
      input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: target }, cwd: root }),
    });
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.hookSpecificOutput?.permissionDecision, 'deny');
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});
