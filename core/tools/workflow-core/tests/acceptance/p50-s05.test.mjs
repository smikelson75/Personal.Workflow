import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const GUARD = 'core/hooks/scripts/guard-locked-tests.mjs';
const SENIOR = 'senior-engineer';

// The hook only reads the command text; no command below is ever executed.
function guard(toolName, command) {
  const repo = tempRepo();
  try {
    const cwd = realpathSync.native(repo.dir);
    const input = { tool_name: toolName, tool_input: { command }, agent_type: SENIOR, agent_id: 'a1', cwd };
    return spawnSync(process.execPath, [join(repoRoot, GUARD)], {
      cwd,
      input: JSON.stringify(input),
      encoding: 'utf8',
    });
  } finally {
    repo.cleanup();
  }
}

const callLabel = (toolName, command) => `${toolName} command ${JSON.stringify(command)} by ${SENIOR}`;

function assertAllowed(toolName, command) {
  const label = callLabel(toolName, command);
  const res = guard(toolName, command);
  assert.equal(res.status, 0, `${label}: ${res.stderr}`);
  assert.equal(res.stdout, '{}', `${label} must be allowed`);
}

function assertStartSleepDenied(toolName, command) {
  const label = callLabel(toolName, command);
  const res = guard(toolName, command);
  assert.equal(res.status, 0, `${label}: ${res.stderr}`);
  const out = JSON.parse(res.stdout);
  assert.equal(out.permissionDecision, 'deny', `${label} must be denied, got ${res.stdout}`);
  assert.equal(out.hookSpecificOutput?.hookEventName, 'PreToolUse', label);
  assert.equal(out.hookSpecificOutput?.permissionDecision, 'deny', label);
  const reason = out.permissionDecisionReason;
  assert.equal(out.hookSpecificOutput?.permissionDecisionReason, reason, `${label}: both reasons are the same`);
  assert.ok(reason.startsWith(`Start-Sleep is not allowed for ${SENIOR}`), `${label}: ${reason}`);
}

test('[R211-09] Bash allows a quoted pattern inside a command substitution in double quotes', () => {
  assertAllowed('Bash', 'echo "$(grep -cE "wait|sleep|poll" src/x.sh)"');
});

test('[R211-10] Bash allows a here-document commit message with quotes inside a substitution', () => {
  assertAllowed('Bash', 'git commit -m "$(cat <<\'EOF\'\nReplace the "wait; sleep 5" loop\nEOF\n)"');
});

test('[R211-11] Bash allows a quoted pattern inside backticks in double quotes', () => {
  assertAllowed('Bash', 'echo "`grep -c "a|sleep 5" run.log`"');
});

test('[R211-12] Bash allows a quoted default value inside a parameter expansion in double quotes', () => {
  assertAllowed('Bash', 'echo "${x:-"a; sleep 5"}"');
});

test('[R211-13] PowerShell allows a quoted pattern inside a subexpression in double quotes', () => {
  assertAllowed('PowerShell', 'Write-Output "$(Select-String "a|sleep 5" f)"');
});

test('[R211-14] PowerShell allows a name between quotes escaped with a backtick', () => {
  assertAllowed('PowerShell', 'Write-Output "say `"; sleep 5`" now"');
});

test('[R211-15] Bash allows a commit message with a backtick before each nested quote', () => {
  assertAllowed('Bash', 'git commit -m "docs: `"wait; sleep`" removed"');
});

test('[R211-16] Start-Sleep after a string with an escaped quote is denied for both shell tools', () => {
  for (const toolName of ['PowerShell', 'Bash']) {
    assertStartSleepDenied(toolName, 'Write-Output "a `" b"; Start-Sleep 5');
  }
});

test('[R211-17] PowerShell denies Start-Sleep on the line after a path that ends in a backslash', () => {
  for (const lineEnd of ['\n', '\r\n']) {
    assertStartSleepDenied('PowerShell', ['Set-Location C:\\calc\\', 'Start-Sleep 5'].join(lineEnd));
  }
});

test('[R211-18] PowerShell denies Start-Sleep after a pipe that follows a backslash', () => {
  assertStartSleepDenied('PowerShell', 'Get-Item C:\\a\\|Start-Sleep 5');
});

test('[R211-19] PowerShell denies Start-Sleep between quoted paths that end in a backslash', () => {
  assertStartSleepDenied('PowerShell', 'cd "C:\\a\\"; Start-Sleep 5; cd "C:\\b\\"');
});
