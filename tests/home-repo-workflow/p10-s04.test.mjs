import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const SCAFFOLD = '.github/skills/addon-author/scripts/scaffold.mjs';
const GO_ARGS = ['--id', 'go', '--mutation', 'gremlins|gremlins unleash'];
const SCAFFOLD_CAUSE = 'gremlins-go gate script is a scaffold - implement the gremlins run';
const GATE = 'language-addons/go/gremlins-go/scripts/mutation-gate.mjs';
const SKILL = 'language-addons/go/gremlins-go/SKILL.md';

function git(cwd, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

// Temp source: copy of the real source folders (no tests, no .git), committed.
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

const read = (root, rel) => readFileSync(join(root, rel), 'utf8');
const splitLines = (text) => text.split(/\r?\n/);

test('[R45-11] a mutation-only go scaffold writes a contract SKILL.md, a gate script, and a README section', () => {
  withSource((dir) => {
    const res = scaffold(dir, GO_ARGS);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const skill = read(dir, SKILL);
    assert.equal(splitLines(skill).filter((l) => l === '- **Mutation stack:** go').length, 1, skill);
    assert.ok(existsSync(join(dir, GATE)), `${GATE} missing`);
    for (const [name, text] of [[SKILL, skill], [GATE, read(dir, GATE)]]) {
      assert.ok(!text.includes('protocol.md'), `${name} contains protocol.md`);
      assert.ok(!text.includes('.github/skills/'), `${name} contains .github/skills/`);
    }
    const lines = splitLines(read(dir, 'language-addons/README.md'));
    const heading = lines.indexOf('### go (`language-addons/go/`)');
    assert.ok(heading >= 0, 'go section missing');
    const rows = [];
    for (let j = heading + 1; j < lines.length && !lines[j].startsWith('#'); j++) {
      if (lines[j].startsWith('|')) rows.push(lines[j]);
    }
    assert.ok(rows.some((r) => r.startsWith('| code style | not applicable')), rows.join('\n'));
    assert.ok(rows.some((r) => r.startsWith('| test harness | not applicable')), rows.join('\n'));
  });
});

test('[R45-12] the scaffolded gate script prints one scaffold result line and exits 1', () => {
  withSource((dir) => {
    const res = scaffold(dir, GO_ARGS);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const repo = tempRepo();
    try {
      repo.write('AGENTS.md', '# Project\n');
      repo.commit('init');
      const run = spawnSync(process.execPath, [join(dir, GATE), '--since', 'HEAD'], {
        cwd: repo.dir,
        encoding: 'utf8',
      });
      assert.equal(run.status, 1, (run.stdout ?? '') + (run.stderr ?? ''));
      const lines = splitLines(run.stdout ?? '').filter((l) => l !== '');
      assert.equal(lines.length, 1, run.stdout);
      const result = JSON.parse(lines[0]);
      assert.deepEqual(result.files, []);
      assert.deepEqual(result.survivors, []);
      assert.equal(result.cause, SCAFFOLD_CAUSE);
    } finally {
      repo.cleanup();
    }
  });
});

test('[R45-13] the installed scaffold add-on stops mutation-run with the scaffold cause and a Continue line', () => {
  withSource((dir) => {
    const res = scaffold(dir, GO_ARGS);
    assert.equal(res.status, 0, res.stdout + res.stderr);

    const homeRepo = tempRepo();
    const home = realpathSync.native(homeRepo.dir);
    const project = tempRepo();
    try {
      homeRepo.write('AGENTS.md', '# Home\n');
      homeRepo.commit('init');
      const upd = spawnSync(process.execPath, [join(dir, 'scripts', 'update-home.mjs'), home], {
        cwd: dir,
        encoding: 'utf8',
      });
      assert.equal(upd.status, 0, (upd.stdout ?? '') + (upd.stderr ?? ''));

      const base = project.commit('base');
      project.write('AGENTS.md', '# Project\n\n- Stack: go\n');
      project.write('mutation.workflow.json', JSON.stringify({ addon: 'gremlins-go' }));
      project.write(
        '.workflow/plans/demo/plan.md',
        [
          '# demo',
          '',
          '- **Stack:** go',
          `- Phase base: \`${base}\``,
          '- Oracle: tests/oracle',
          '- Next: gate P01',
          '',
          '## P01 slices',
          '',
          '| # | Slice | Status |',
          '|---|-------|--------|',
          '| S01 | First card | completed |',
          '',
        ].join('\n'),
      );
      project.write(
        '.workflow/plans/demo/phase-01.md',
        [
          '# P01',
          '',
          '- **Gate:**',
          '  - suite: `go test ./...`',
          '  - mutation: gremlins-go (go)',
          '',
          '## S01 - First card',
          '',
          '- **Kind:** build',
          '- **Goal:** first.',
          '',
        ].join('\n'),
      );
      project.commit('fixture');

      const env = { ...process.env, WORKFLOW_HOME: home };
      const script = join(home, '.claude', 'skills', 'pull-work', 'scripts', 'mutation-run.mjs');
      const run = spawnSync(process.execPath, [script, 'demo', 'P01'], {
        cwd: project.dir,
        env,
        encoding: 'utf8',
      });
      const out = splitLines(run.stdout ?? '').filter((l) => l !== '');
      assert.equal(run.status, 1, (run.stdout ?? '') + (run.stderr ?? ''));
      assert.ok(out.includes(`Mutation stopped: ${SCAFFOLD_CAUSE}`), run.stdout);
      assert.ok(out.includes('Continue: run /gremlins-go in a fresh Conversation.'), run.stdout);
    } finally {
      homeRepo.cleanup();
      project.cleanup();
    }
  });
});

test('[R45-14] addon-author SKILL.md names the four failure categories, says stopping writes nothing, and names no retired marker', () => {
  const text = read(repoRoot, '.github/skills/addon-author/SKILL.md');
  for (const category of ['not-a-workflow-source', 'addon-exists', 'invalid-id', 'no-roles']) {
    assert.ok(text.includes(category), `${category} missing`);
  }
  assert.match(text, /stopping[^\n]*nothing/i, 'stopping-writes-nothing statement missing');
  assert.ok(!text.includes('protocol.md'), 'names protocol.md');
  assert.ok(!/Gate mutation line/i.test(text), 'names a Gate mutation line');
  assert.ok(!/- mutation:/.test(text), 'names a - mutation: Gate line');
});

test('[R45-15] the scaffolded gate script imports only node: or relative specifiers', () => {
  withSource((dir) => {
    const res = scaffold(dir, GO_ARGS);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const text = read(dir, GATE);
    const specs = [];
    for (const m of text.matchAll(/(?:^|[\s;])import\s+['"]([^'"]+)['"]/gm)) specs.push(m[1]);
    for (const m of text.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) specs.push(m[1]);
    for (const m of text.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.push(m[1]);
    for (const spec of specs) {
      assert.ok(spec.startsWith('node:') || spec.startsWith('.'), `bad import specifier ${spec}`);
    }
  });
});
