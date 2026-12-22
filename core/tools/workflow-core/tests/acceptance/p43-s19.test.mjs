// P43 S19: every new Entry gets its own random ending, made by `ending.mjs` and put in the name by /queue Triage step 2.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../support/harness.mjs';
import { QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const SKILL_FILE = join(repoRoot, 'core/skills/queue/SKILL.md');
const ENDING = join(repoRoot, 'core/skills/queue/scripts/ending.mjs');
const ENDING_COMMAND = 'node .github/skills/queue/scripts/ending.mjs';
const ENDING_LINE = /^[a-z0-9]{5}\n$/;
const STEP_LABELS = ['1. Status:', '2. Changes:', '3. Products:', '4. Preview:', '5. Question:'];
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };

function withRepo(body) {
  const repo = queueRepo();
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

// The printed ending of one run that must succeed.
function newEnding(repo) {
  const res = repo.run([], { script: ENDING });
  assert.equal(res.status, 0, `ending.mjs exit code; stderr: ${res.stderr}`);
  assert.match(res.stdout, ENDING_LINE);
  return res.stdout.trimEnd();
}

function filesUnder(dir) {
  const out = [];
  const go = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const p = join(abs, entry.name);
      if (entry.isDirectory()) go(p);
      else out.push(p);
    }
  };
  go(dir);
  return out.sort();
}

function textLines(text) {
  return text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
}

// The lines of the `## Triage` section, without its heading.
function triage() {
  assert.ok(existsSync(SKILL_FILE), 'core/skills/queue/SKILL.md exists');
  const all = textLines(readFileSync(SKILL_FILE, 'utf8'));
  const start = all.indexOf('## Triage');
  assert.ok(start >= 0, 'SKILL.md holds a `## Triage` heading');
  const next = all.findIndex((l, i) => i > start && l.startsWith('## '));
  return all.slice(start + 1, next < 0 ? all.length : next);
}

// The block of one step: its line and the lines after it, up to the next step, rule line, or heading.
function stepBlock(section, label) {
  const at = section.findIndex((l) => l.startsWith(label));
  assert.ok(at >= 0, `the Triage section holds a line that starts ${label}`);
  const out = [section[at]];
  for (let i = at + 1; i < section.length; i += 1) {
    const l = section[i];
    if (/^\d+\. /.test(l) || /^- [A-Z][A-Za-z ]*:/.test(l) || l.startsWith('#')) break;
    out.push(l);
  }
  return out.join('\n');
}

function ruleLine(section, label) {
  const found = section.filter((l) => l.startsWith(label));
  assert.equal(found.length, 1, `the Triage section holds one line that starts ${label}`);
  return found[0];
}

test('[R188-20] ending.mjs prints one line of 5 characters, and rejects an argument', () => {
  withRepo((repo) => {
    const ok = repo.run([], { script: ENDING });
    assert.equal(ok.status, 0, `exit code; stderr: ${ok.stderr}`);
    assert.match(ok.stdout, ENDING_LINE);
    assert.equal(ok.stderr, '');

    const usage = repo.run(['x'], { script: ENDING });
    assert.equal(usage.status, 2, `exit code with an argument; stderr: ${usage.stderr}`);
    assert.equal(usage.stdout, '');
    assert.equal(usage.stderr.trimEnd(), 'usage: node ending.mjs');
  });
});

test('[R188-21] 20 runs give 20 different endings that use digits and the whole alphabet', () => {
  withRepo((repo) => {
    const endings = Array.from({ length: 20 }, () => newEnding(repo));
    assert.equal(new Set(endings).size, 20, endings.join(' '));
    const all = endings.join('');
    assert.match(all, /[0-9]/);
    assert.match(all, /[g-z]/);
  });
});

test('[R188-22] ending.mjs runs from both layouts and changes nothing in the repository', () => {
  const repo = queueRepo();
  const home = mkdtempSync(join(tmpdir(), 'wfhome-'));
  try {
    cpSync(join(repoRoot, 'core/skills/queue'), join(repo.dir, '.github/skills/queue'), { recursive: true });
    cpSync(join(repoRoot, 'core/skills/queue'), join(home, '.claude/skills/queue'), { recursive: true });
    repo.commit('docs: copy layout');
    const unset = { ...process.env };
    delete unset.WORKFLOW_HOME;
    const withHome = { ...process.env, WORKFLOW_HOME: home };
    const copyScript = join(repo.dir, '.github/skills/queue/scripts/ending.mjs');
    const homeScript = join(home, '.claude/skills/queue/scripts/ending.mjs');
    const snap = () => ({ head: repo.git('rev-parse', 'HEAD'), status: repo.git('status', '--porcelain'), files: filesUnder(repo.dir) });
    const before = snap();
    assert.equal(before.status, '', 'setup: the tree is clean');
    for (const [label, script, env] of [
      ['copy, unset', copyScript, unset],
      ['copy, set', copyScript, withHome],
      ['home, unset', homeScript, unset],
      ['home, set', homeScript, withHome],
    ]) {
      const res = repo.run([], { script, env });
      assert.equal(res.status, 0, `${label}: exit code; stderr: ${res.stderr}`);
      assert.match(res.stdout, ENDING_LINE, label);
      assert.deepEqual(snap(), before, `${label} changed the repository`);
    }
  } finally {
    repo.cleanup();
    rmSync(home, { recursive: true, force: true });
  }
});

test('[R188-23] Triage makes the ending in step 2 only, keeps it through change, and stops when it fails', () => {
  const section = triage();
  const two = stepBlock(section, '2. Changes:');
  for (const part of [ENDING_COMMAND, 'add-feature', 'add-relief', '<words>-<ending>']) {
    assert.ok(two.includes(part), `step 2 holds ${part}`);
  }
  for (const label of STEP_LABELS.filter((l) => l !== '2. Changes:')) {
    assert.ok(!stepBlock(section, label).includes('ending.mjs'), `${label} does not hold ending.mjs`);
  }
  const ending = ruleLine(section, '- Ending:');
  for (const word of ['Developer', 'Incubation', 'change', 'keeps']) assert.ok(ending.includes(word), `- Ending: holds ${word}`);
  const failure = ruleLine(section, '- Ending failure:');
  for (const word of ['ending.mjs', 'stop', 'retry']) assert.ok(failure.includes(word), `- Ending failure: holds ${word}`);
});

test('[R188-24] the same words on two branches give two Entries with different names, written as given', () => {
  withRepo((repo) => {
    repo.queue({ features: [EXPORT] });
    repo.commit('queue: export');
    for (const branch of ['one', 'two']) repo.git('branch', branch, 'main');

    const names = {};
    const add = (branch, change) => {
      names[branch] = `fix-total-${newEnding(repo)}`;
      repo.git('checkout', '-q', branch);
      const input = JSON.stringify([{ ...change, name: names[branch] }]);
      const res = spawnSync(process.execPath, [SCRIPT, 'apply'], { cwd: repo.dir, input, encoding: 'utf8' });
      assert.equal(res.status, 0, `apply on ${branch}: exit code; stderr: ${res.stderr}`);
      return JSON.parse(repo.git('show', `${branch}:${QUEUE_FILE}`));
    };
    const one = add('one', { op: 'add-relief', product: 'calc', route: 'defect', focus: 'total ignores negative rows' });
    const two = add('two', { op: 'add-feature', products: ['calc'], focus: 'better totals' });

    assert.equal(one.relief.name, names.one);
    assert.deepEqual(one.features.map((f) => f.name), ['export']);
    assert.equal(two.relief, null);
    assert.deepEqual(two.features.map((f) => f.name), ['export', names.two]);
    assert.notEqual(names.one, names.two);
  });
});
