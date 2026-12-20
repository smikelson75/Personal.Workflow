// P41 S06: the /queue skill file, the status script in both layouts, and the zero-token rule.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../support/harness.mjs';
import { queueRepo } from '../support/queue-repo.mjs';

const SKILL_DIR = join(repoRoot, 'core/skills/queue');
const SCRIPTS_DIR = join(SKILL_DIR, 'scripts');
const COMMAND = 'node .github/skills/queue/scripts/queue.mjs status';

function textLines(text) {
  return text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
}

function frontmatterAndBody(text) {
  const all = textLines(text);
  assert.equal(all[0], '---', 'SKILL.md starts with a frontmatter fence');
  const end = all.indexOf('---', 1);
  assert.ok(end > 0, 'frontmatter has a closing fence');
  return { front: all.slice(1, end), body: all.slice(end + 1) };
}

// A repository with an active Feature and both skill folders copied in (committed), plus a Home folder outside it.
function layoutFixture() {
  assert.ok(existsSync(join(SKILL_DIR, 'scripts/queue.mjs')), 'core/skills/queue/scripts/queue.mjs exists');
  assert.ok(existsSync(join(repoRoot, 'core/skills/pull-work')), 'core/skills/pull-work exists');
  const repo = queueRepo();
  const home = mkdtempSync(join(tmpdir(), 'wfhome-'));
  const cleanup = () => {
    repo.cleanup();
    rmSync(home, { recursive: true, force: true });
  };
  try {
    repo.queue({ features: [{ name: 'alpha', products: ['acme-calc'], focus: 'build the calculator' }] });
    for (const name of ['queue', 'pull-work']) {
      cpSync(join(repoRoot, 'core/skills', name), join(repo.dir, '.github/skills', name), { recursive: true });
      cpSync(join(repoRoot, 'core/skills', name), join(home, '.claude/skills', name), { recursive: true });
    }
    repo.commit('docs: queue with copy layout');
  } catch (err) {
    cleanup();
    throw err;
  }
  return { repo, home, cleanup };
}

function walk(dir, skipGit = true) {
  const out = [];
  const go = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (skipGit && entry.name === '.git' && abs === dir) continue;
      const p = join(abs, entry.name);
      if (entry.isDirectory()) go(p);
      else out.push(p);
    }
  };
  go(dir);
  return out.sort();
}

function snapshot(repo) {
  const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  const files = walk(repo.dir).map((p) => `${relative(repo.dir, p).replace(/\\/g, '/')} ${statSync(p).size} ${sha(p)}`);
  return {
    head: repo.git('rev-parse', 'HEAD'),
    count: repo.git('rev-list', '--count', 'HEAD'),
    refs: repo.git('for-each-ref'),
    index: sha(join(repo.dir, '.git/index')),
    files,
  };
}

test('[R185-08] the queue skill is user-invocable and holds the pinned lines', () => {
  const skillFile = join(SKILL_DIR, 'SKILL.md');
  assert.ok(existsSync(skillFile), 'core/skills/queue/SKILL.md exists');
  const { front, body } = frontmatterAndBody(readFileSync(skillFile, 'utf8'));
  assert.ok(front.includes('name: queue'), 'frontmatter holds name: queue');
  assert.ok(front.includes('user-invocable: true'), 'frontmatter holds user-invocable: true');

  const question = body.filter((l) => l.startsWith('Question rules:'));
  assert.equal(question.length, 1, 'body holds one Question rules: line');
  assert.ok(question[0].includes('.github/user-interaction.md'), 'Question rules: names .github/user-interaction.md');

  const incubate = textLines(readFileSync(join(repoRoot, 'core/skills/incubate/SKILL.md'), 'utf8'));
  const expected = incubate.find((l) => l.startsWith('Core paths:'));
  assert.ok(expected, 'incubate skill has a Core paths: line');
  const core = body.filter((l) => l.startsWith('Core paths:'));
  assert.deepEqual(core, [expected], 'body holds the Core paths: line word for word');

  assert.ok(body.some((l) => l.includes(COMMAND)), `body holds the command ${COMMAND}`);
});

test('[R185-09] status gives the same bytes from the copy layout and the Home layout', () => {
  const { repo, home, cleanup } = layoutFixture();
  try {
    const copyScript = join(repo.dir, '.github/skills/queue/scripts/queue.mjs');
    const homeScript = join(home, '.claude/skills/queue/scripts/queue.mjs');
    const unset = { ...process.env };
    delete unset.WORKFLOW_HOME;
    const withHome = { ...process.env, WORKFLOW_HOME: home };
    const runs = [
      ['copy, unset', copyScript, unset],
      ['copy, set', copyScript, withHome],
      ['home, unset', homeScript, unset],
      ['home, set', homeScript, withHome],
    ].map(([label, script, env]) => ({ label, ...repo.run(['status'], { script, env }) }));
    for (const r of runs) assert.equal(r.status, 0, `${r.label}: exit status 0 expected, stderr: ${r.stderr}`);
    assert.notEqual(runs[0].stdout, '', 'stdout is not empty');
    for (const r of runs.slice(1)) assert.equal(r.stdout, runs[0].stdout, `${r.label}: stdout equals ${runs[0].label}`);
  } finally {
    cleanup();
  }
});

test('[Q-zero-token-status] the status scripts use no network and start only git, and a run changes nothing', () => {
  assert.ok(existsSync(SCRIPTS_DIR), 'core/skills/queue/scripts/ exists');
  const scripts = walk(SCRIPTS_DIR).filter((p) => p.endsWith('.mjs'));
  assert.ok(scripts.length >= 1, 'core/skills/queue/scripts/ holds at least one .mjs file');

  const networkModules = ['http', 'https', 'http2', 'net', 'tls', 'dns', 'dns/promises', 'dgram', 'undici', 'node-fetch'];
  const remoteSubs = ['fetch', 'pull', 'push', 'ls-remote', 'clone'];
  for (const file of scripts) {
    const name = relative(SCRIPTS_DIR, file);
    const raw = readFileSync(file, 'utf8');
    const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');

    for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"`])([^'"`]+)\1/g)) {
      const mod = m[2].replace(/^node:/, '');
      assert.ok(!networkModules.includes(mod), `${name}: imports network module ${m[2]}`);
    }
    assert.ok(!/(?<![\w.$])fetch\s*\(/.test(src), `${name}: calls fetch(`);
    assert.ok(!/\b(?:globalThis|window|self)\.fetch\b/.test(src), `${name}: uses a global fetch`);
    assert.ok(!/(?<![\w.$])(?:execSync|exec)\s*\(/.test(src), `${name}: uses exec or execSync (starts a shell)`);

    for (const m of src.matchAll(/\b(?:spawnSync|spawn|execFileSync|execFile)\s*\(\s*([^,)\s]+)/g)) {
      const first = m[1];
      const literal = /^(['"`])git\1$/.test(first);
      const constant = /^[A-Za-z_$][\w$]*$/.test(first)
        && new RegExp(`\\b(?:const|let|var)\\s+${first.replace(/\$/g, '\\$')}\\s*=\\s*(['"\`])git\\1`).test(src);
      assert.ok(literal || constant, `${name}: starts a program other than git: ${first}`);
    }
    for (const sub of remoteSubs) {
      assert.ok(!new RegExp(`(['"\`])${sub}\\1`).test(src), `${name}: names the Git subcommand '${sub}' as a string`);
      assert.ok(!new RegExp(`\\bgit\\s+${sub}\\b`).test(src), `${name}: names git ${sub}`);
    }
  }

  const { repo, home, cleanup } = layoutFixture();
  try {
    const before = snapshot(repo);
    const res = repo.run(['status'], { script: join(repo.dir, '.github/skills/queue/scripts/queue.mjs') });
    assert.equal(res.status, 0, `exit status 0 expected, stderr: ${res.stderr}`);
    const after = snapshot(repo);
    assert.equal(after.head, before.head, 'HEAD unchanged');
    assert.equal(after.count, before.count, '0 commits made');
    assert.equal(after.refs, before.refs, 'refs unchanged');
    assert.equal(after.index, before.index, '.git/index bytes unchanged');
    assert.deepEqual(after.files, before.files, 'all files unchanged');
  } finally {
    cleanup();
  }
});
