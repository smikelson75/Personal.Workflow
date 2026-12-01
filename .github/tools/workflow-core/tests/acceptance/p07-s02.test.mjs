import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const AGENTS = '# Home\n\n- Pointer: see notes\n';

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function agentSource(name, model, effort, body = `Body of ${name}\n\nSecond paragraph.\n`) {
  const modelLines = Array.isArray(model)
    ? `model:\n${model.map((m) => `  - ${m}`).join('\n')}\n`
    : `model: ${model}\n`;
  return `---\nname: ${name}\ndescription: "x"\n${modelLines}reasoning-effort: ${effort}\n---\n${body}`;
}

function realAgents() {
  const dir = join(repoRoot, '.github', 'agents');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.agent.md'))
    .map((f) => [f.replace(/\.agent\.md$/, ''), readFileSync(join(dir, f), 'utf8')]);
}

function makeSource(agents) {
  const src = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  const realScript = join(repoRoot, 'scripts', 'update-home.mjs');
  if (existsSync(realScript)) {
    mkdirSync(join(src, 'scripts'), { recursive: true });
    copyFileSync(realScript, join(src, 'scripts', 'update-home.mjs'));
  }
  if (existsSync(join(repoRoot, 'scripts', 'agent-pins.mjs'))) {
    copyFileSync(join(repoRoot, 'scripts', 'agent-pins.mjs'), join(src, 'scripts', 'agent-pins.mjs'));
  }
  put(src, '.github/skills/demo/SKILL.md', 'line one\nline two\n');
  put(src, '.github/hooks/h.mjs', 'export const hook = 1;\n');
  put(src, '.github/tools/t/run.mjs', 'export const run = 1;\n');
  put(src, '.github/user-interaction.md', '# user interaction\n');
  put(src, 'language-addons/stk/ad/SKILL.md', '# add-on skill\n');
  put(src, 'home/launch.mjs', 'export const launch = 1;\n');
  for (const [name, text] of agents) put(src, `.github/agents/${name}.agent.md`, text);
  return src;
}

function makeHome() {
  const repo = tempRepo();
  repo.write('AGENTS.md', AGENTS);
  repo.commit('init');
  return { repo, dir: realpathSync.native(repo.dir) };
}

function update(src, home) {
  const res = spawnSync(process.execPath, [join(src, 'scripts', 'update-home.mjs'), home], {
    cwd: src,
    encoding: 'utf8',
  });
  const out = (res.stdout ?? '').split(/\r?\n/);
  return { status: res.status, lines: out, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

test('[R100-01] the source ships both engineers and no coder', () => {
  const dir = join(repoRoot, '.github', 'agents');
  assert.ok(existsSync(join(dir, 'junior-engineer.agent.md')), 'junior-engineer.agent.md missing');
  assert.ok(existsSync(join(dir, 'senior-engineer.agent.md')), 'senior-engineer.agent.md missing');
  assert.ok(!existsSync(join(dir, 'coder.agent.md')), 'coder.agent.md still exists');
  const readme = lines('.github/agents/README.md');
  const junior = readme.filter((l) => l.startsWith('| `junior-engineer` |'));
  const senior = readme.filter((l) => l.startsWith('| `senior-engineer` |'));
  assert.ok(junior.some((l) => l.includes('`junior`')), 'no junior-engineer row naming `junior`');
  assert.ok(senior.some((l) => l.includes('`senior`')), 'no senior-engineer row naming `senior`');
  const coder = readme.filter((l) => /\bcoder\b/i.test(l));
  assert.deepEqual(coder, [], 'README still names coder');
});

test('[R101-01] updating from a source without coder removes the installed coder', () => {
  const real = realAgents().filter(([n]) => n !== 'coder');
  const coder = agentSource('coder', ['Claude Haiku 5.5 (copilot)'], 'medium');
  const src1 = makeSource([...real, ['coder', coder]]);
  const src2 = makeSource(realAgents());
  const { repo, dir: home } = makeHome();
  try {
    const first = update(src1, home);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.ok(existsSync(join(home, '.github/agents/coder.agent.md')), 'setup: coder not installed');
    const res = update(src2, home);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(!existsSync(join(home, '.github/agents/coder.agent.md')), 'Copilot coder remains');
    assert.ok(!existsSync(join(home, '.claude/agents/coder.agent.md')), 'Claude coder remains');
    for (const n of ['junior-engineer', 'senior-engineer']) {
      assert.ok(existsSync(join(home, '.github/agents', `${n}.agent.md`)), `${n} missing in .github`);
      assert.ok(existsSync(join(home, '.claude/agents', `${n}.agent.md`)), `${n} missing in .claude`);
    }
    const files = res.lines.find((l) => /^Files: /.test(l));
    assert.ok(files, res.stdout);
    const m = files.match(/^Files: \d+ installed, \d+ replaced, (\d+) removed$/);
    assert.ok(m, files);
    assert.ok(Number(m[1]) >= 1, files);
  } finally {
    repo.cleanup();
    rmSync(src1, { recursive: true, force: true });
    rmSync(src2, { recursive: true, force: true });
  }
});

test('[R101-02] a rerun from the same source installs and removes nothing', () => {
  const real = realAgents().filter(([n]) => n !== 'coder');
  const coder = agentSource('coder', ['Claude Haiku 5.5 (copilot)'], 'medium');
  const src1 = makeSource([...real, ['coder', coder]]);
  const src2 = makeSource(realAgents());
  const { repo, dir: home } = makeHome();
  try {
    assert.equal(update(src1, home).status, 0);
    assert.equal(update(src2, home).status, 0);
    const res = update(src2, home);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(
      res.lines.some((l) => /^Files: 0 installed, \d+ replaced, 0 removed$/.test(l)),
      res.stdout,
    );
  } finally {
    repo.cleanup();
    rmSync(src1, { recursive: true, force: true });
    rmSync(src2, { recursive: true, force: true });
  }
});
