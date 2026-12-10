import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const SCAFFOLD = '.github/skills/addon-author/scripts/scaffold.mjs';
const GO_ARGS = ['--id', 'go', '--mutation', 'gremlins|gremlins unleash'];

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function makeSource() {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfsrc-')));
  for (const folder of ['.github', 'language-addons', 'home', 'scripts']) {
    cpSync(join(repoRoot, folder), join(dir, folder), {
      recursive: true,
      filter: (src) => {
        const parts = relative(repoRoot, src).split(sep);
        return !parts.includes('tests') && !parts.includes('.git') && !parts.includes('node_modules');
      },
    });
  }
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'core.autocrlf', 'false');
  git(dir, 'add', '-A');
  git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');
  return dir;
}

function withSource(fn) {
  const dir = makeSource();
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function scaffold(cwd, args) {
  const res = spawnSync(process.execPath, [join(cwd, SCAFFOLD), ...args], { cwd, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function importSpecifiers(source) {
  const specs = [];
  const staticRe = /\bimport\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const re of [staticRe, dynamicRe]) {
    for (const match of source.matchAll(re)) specs.push(match[1]);
  }
  return specs;
}

function nonEmptyLines(text) {
  const lines = (text ?? '').split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

test('[R45-11] mutation role scaffolds SKILL.md with Mutation stack and scripts/mutation-gate.mjs without protocol or .github/skills', () => {
  withSource((dir) => {
    const res = scaffold(dir, GO_ARGS);
    assert.equal(res.status, 0, res.stdout + res.stderr);

    const skillRel = 'language-addons/go/gremlins-go/SKILL.md';
    const gateRel = 'language-addons/go/gremlins-go/scripts/mutation-gate.mjs';
    assert.ok(existsSync(join(dir, skillRel)), `${skillRel} missing`);
    assert.ok(existsSync(join(dir, gateRel)), `${gateRel} missing`);

    const skillText = readFileSync(join(dir, skillRel), 'utf8');
    const skillLines = skillText.split(/\r?\n/);
    assert.equal(skillLines.filter((l) => l === '- **Mutation stack:** go').length, 1, skillText);
    assert.ok(skillText.includes('{"addon": "gremlins-go"}'), skillText);
    assert.ok(!skillText.includes('protocol.md'), 'SKILL.md must not contain protocol.md');
    assert.ok(!skillText.includes('.github/skills/'), 'SKILL.md must not contain .github/skills/');

    const gateText = readFileSync(join(dir, gateRel), 'utf8');
    assert.ok(!gateText.includes('protocol.md'), 'mutation-gate.mjs must not contain protocol.md');
    assert.ok(!gateText.includes('.github/skills/'), 'mutation-gate.mjs must not contain .github/skills/');
  });
});

test('[R45-12] scaffold gate script imports only node: or relative paths and exits 1 with contract JSON', () => {
  withSource((dir) => {
    const res = scaffold(dir, GO_ARGS);
    assert.equal(res.status, 0, res.stdout + res.stderr);

    const gateAbs = join(dir, 'language-addons/go/gremlins-go/scripts/mutation-gate.mjs');
    assert.ok(existsSync(gateAbs), 'scripts/mutation-gate.mjs missing');

    const gateText = readFileSync(gateAbs, 'utf8');
    for (const spec of importSpecifiers(gateText)) {
      assert.ok(spec.startsWith('node:') || spec.startsWith('.'), `disallowed import specifier: ${spec}`);
    }

    const proj = tempRepo();
    try {
      proj.write('main.go', 'package main\n');
      proj.commit('init');

      const gateRes = spawnSync(process.execPath, [gateAbs, '--since', 'HEAD'], {
        cwd: proj.dir,
        encoding: 'utf8',
      });
      assert.equal(gateRes.status, 1, gateRes.stdout + gateRes.stderr);

      const outLines = nonEmptyLines(gateRes.stdout).filter((l) => l.trim() !== '');
      assert.equal(outLines.length, 1, gateRes.stdout);

      const result = JSON.parse(outLines[0]);
      assert.deepEqual(result.files, []);
      assert.deepEqual(result.survivors, []);
      assert.equal(result.cause, 'gremlins-go gate script is a scaffold - implement the gremlins run');
    } finally {
      proj.cleanup();
    }
  });
});

test('[R45-13] mutation-run.mjs in Home layout runs installed scaffold gate script and prints stop lines', () => {
  withSource((dir) => {
    const res = scaffold(dir, GO_ARGS);
    assert.equal(res.status, 0, res.stdout + res.stderr);

    const homeRepo = tempRepo();
    const proj = tempRepo();
    try {
      const home = realpathSync.native(homeRepo.dir);
      homeRepo.write('AGENTS.md', '# Home\n');
      homeRepo.commit('init');

      const upd = spawnSync(process.execPath, [join(dir, 'scripts', 'update-home.mjs'), home], {
        cwd: dir,
        encoding: 'utf8',
      });
      assert.equal(upd.status, 0, (upd.stdout ?? '') + (upd.stderr ?? ''));

      proj.write('AGENTS.md', '# Demo\n\n- Stack: go\n');
      const baseSha = proj.commit('init');
      proj.write('mutation.workflow.json', '{"addon": "gremlins-go"}\n');
      proj.write('.workflow/plans/demo/plan.md', `# Demo Plan\n\n- Phase base: ${baseSha}\n`);
      proj.write('.workflow/plans/demo/phase-01.md', '# P01\n\n- **Gate:**\n  - mutation: gremlins-go (go)\n');
      proj.commit('setup demo');

      const runner = join(home, '.claude', 'skills', 'pull-work', 'scripts', 'mutation-run.mjs');
      const runRes = spawnSync(process.execPath, [runner, 'demo', 'P01'], {
        cwd: proj.dir,
        env: { ...process.env, WORKFLOW_HOME: home },
        encoding: 'utf8',
      });
      assert.equal(runRes.status, 1, (runRes.stdout ?? '') + (runRes.stderr ?? ''));
      assert.deepEqual(nonEmptyLines(runRes.stdout), [
        'Mutation stopped: gremlins-go gate script is a scaffold - implement the gremlins run',
        'Continue: run /gremlins-go in a fresh Conversation.',
      ]);
    } finally {
      homeRepo.cleanup();
      proj.cleanup();
    }
  });
});
