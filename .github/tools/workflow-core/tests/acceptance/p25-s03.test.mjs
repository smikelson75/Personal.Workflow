import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { read, repoRoot, tempRepo } from '../../support/harness.mjs';

const AGENT = '.github/agents/phase-lead.agent.md';
const PLANNER = '.github/agents/planner.agent.md';

function agentText() {
  assert.ok(existsSync(join(repoRoot, AGENT)), `Missing ${AGENT}`);
  return read(AGENT);
}

function frontmatter(text) {
  const all = text.split(/\r?\n/);
  assert.equal(all[0].trim(), '---', 'Expected frontmatter to open with ---');
  const end = all.indexOf('---', 1);
  assert.ok(end > 0, 'Expected frontmatter to close with ---');
  return all.slice(1, end);
}

function modelList(fm) {
  const start = fm.findIndex((l) => /^model:\s*$/.test(l));
  assert.ok(start >= 0, 'Expected a block-list model: line');
  const out = [];
  for (let i = start + 1; i < fm.length && /^\s+-\s/.test(fm[i]); i += 1) out.push(fm[i].trim());
  return out;
}

function bodyLines(text) {
  return text.split(/\r?\n/);
}

function fencedLines(text) {
  const out = [];
  let inside = false;
  for (const line of bodyLines(text)) {
    if (/^\s*```/.test(line)) {
      inside = !inside;
      continue;
    }
    if (inside) out.push(line);
  }
  return out;
}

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
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

test('[R145-01] phase-lead frontmatter is read-only, not user-invocable, and pins the planner model list', () => {
  const fm = frontmatter(agentText());
  assert.ok(fm.includes('name: phase-lead'), 'Expected name: phase-lead');
  assert.ok(fm.includes('user-invocable: false'), 'Expected user-invocable: false');
  const tools = fm.find((l) => /^tools:/.test(l));
  assert.ok(tools, 'Expected a tools: line');
  for (const banned of ["'edit'", "'Edit'", "'Write'"]) {
    assert.ok(!tools.includes(banned), `tools: must not contain ${banned}: ${tools}`);
  }
  const mine = modelList(fm);
  const planner = modelList(frontmatter(read(PLANNER)));
  assert.ok(planner.length > 0, 'planner model list must not be empty');
  assert.deepEqual(mine, planner);
  assert.ok(fm.includes('reasoning-effort: high'), 'Expected reasoning-effort: high');
});

test('[R145-02] phase-lead names the three stop triggers, never asks the Developer, and prints the output markers', () => {
  const text = agentText();
  for (const token of ['spec-gap', 'weakened-assertion', 'adr-candidate']) {
    assert.ok(text.includes(token), `Expected token ${token}`);
  }
  assert.ok(bodyLines(text).some((l) => l.includes('Asks the Developer: never')), 'Expected Asks the Developer: never line');
  const fenced = fencedLines(text);
  for (const marker of ['Merged: ', 'Confirmed: ', 'Dropped: ', 'Fix card: ', 'Stop: ']) {
    assert.ok(fenced.some((l) => l.startsWith(marker)), `Expected fenced line starting ${JSON.stringify(marker)}`);
  }
});

test('[R145-03] phase-lead sweeps siblings outside the Oracle, never writes Carry-forward or build Cards, and tiers by lane', () => {
  const ls = bodyLines(agentText());
  assert.ok(
    ls.some((l) => l.includes('sibling') && l.includes('Oracle') && l.includes('.workflow/')),
    'Expected a line with sibling, Oracle, and .workflow/',
  );
  assert.ok(
    ls.some((l) => l.startsWith('- Never') && l.includes('## Carry-forward') && l.includes('`build`')),
    'Expected a "- Never" line with ## Carry-forward and `build`',
  );
  assert.ok(
    ls.some((l) => ['junior', 'senior', 'main', 'small'].every((t) => l.includes(t))),
    'Expected a line with junior, senior, main, and small',
  );
});

test('[R145-04] update-home installs phase-lead in both layouts with opus and high effort', () => {
  const { repo, homeDir } = makeHomeRepo();
  try {
    const res = runUpdateHome(homeDir);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(existsSync(join(homeDir, '.github/agents/phase-lead.agent.md')), true);
    const claude = join(homeDir, '.claude/agents/phase-lead.agent.md');
    assert.equal(existsSync(claude), true);
    const text = readFileSync(claude, 'utf8');
    assert.match(text, /^model:\s*opus\r?$/m);
    assert.match(text, /^effort:\s*high\r?$/m);
  } finally {
    repo.cleanup();
  }
});
