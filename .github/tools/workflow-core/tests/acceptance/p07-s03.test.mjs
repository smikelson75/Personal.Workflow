import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { files, read, repoRoot, tempRepo } from '../../support/harness.mjs';

function makeHomeRepo() {
  const repo = tempRepo();
  repo.write('AGENTS.md', '# Home\n\n- Pointer: see notes\n');
  repo.commit('init');
  return { repo, homeDir: realpathSync.native(repo.dir) };
}

function runUpdateHome(homeDir) {
  const res = spawnSync(process.execPath, [join(repoRoot, 'scripts/update-home.mjs'), homeDir], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

test('[R101-01] update-home removes leftover coder.agent.md and a second run is a no-op', () => {
  const { repo, homeDir } = makeHomeRepo();
  try {
    repo.write('.claude/agents/coder.agent.md', '---\nname: coder\n---\n');
    repo.write('.github/agents/coder.agent.md', '---\nname: coder\n---\n');
    repo.write(
      '.git/personal-workflow/manifest.json',
      JSON.stringify({
        version: '0000000',
        status: 'complete',
        files: ['.claude/agents/coder.agent.md', '.github/agents/coder.agent.md'],
      }),
    );

    const first = runUpdateHome(homeDir);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.equal(existsSync(join(homeDir, '.claude/agents/coder.agent.md')), false);
    assert.equal(existsSync(join(homeDir, '.github/agents/coder.agent.md')), false);

    const filesLine = first.stdout.match(/^Files:\s*(\d+)\s+installed,\s*(\d+)\s+replaced,\s*(\d+)\s+removed$/m);
    assert.ok(filesLine, `Expected Files: line in stdout:\n${first.stdout}`);
    assert.ok(Number(filesLine[3]) >= 1, `Expected at least 1 removed on Files: line, got: ${filesLine[0]}`);

    const second = runUpdateHome(homeDir);
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.match(second.stdout, /^Files:\s*0 installed, 0 replaced, 0 removed$/m);
  } finally {
    repo.cleanup();
  }
});

test('[R101-02] update-home installs junior-engineer (haiku) and senior-engineer (sonnet) in both layouts', () => {
  const { repo, homeDir } = makeHomeRepo();
  try {
    const res = runUpdateHome(homeDir);
    assert.equal(res.status, 0, res.stdout + res.stderr);

    const claudeJunior = join(homeDir, '.claude/agents/junior-engineer.agent.md');
    const claudeSenior = join(homeDir, '.claude/agents/senior-engineer.agent.md');
    const copilotJunior = join(homeDir, '.github/agents/junior-engineer.agent.md');
    const copilotSenior = join(homeDir, '.github/agents/senior-engineer.agent.md');

    assert.equal(existsSync(claudeJunior), true);
    assert.equal(existsSync(claudeSenior), true);
    assert.equal(existsSync(copilotJunior), true);
    assert.equal(existsSync(copilotSenior), true);

    assert.match(readFileSync(claudeJunior, 'utf8'), /^model:\s*haiku\r?$/m);
    assert.match(readFileSync(claudeSenior, 'utf8'), /^model:\s*sonnet\r?$/m);
  } finally {
    repo.cleanup();
  }
});

test('[R101-03] no .github/skills/*/SKILL.md references coder or coder.agent.md', () => {
  const skillFiles = files('.github/skills').filter((rel) => /^\.github\/skills\/[^/]+\/SKILL\.md$/.test(rel));
  assert.ok(skillFiles.length > 0, 'Expected at least one .github/skills/*/SKILL.md file');

  const matches = [];
  for (const rel of skillFiles) {
    const lines = read(rel).split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/\bcoder(?:\.agent\.md)?\b/.test(line)) {
        matches.push(`${rel}:${idx + 1}: ${line}`);
      }
    });
  }

  assert.deepEqual(matches, []);
});
