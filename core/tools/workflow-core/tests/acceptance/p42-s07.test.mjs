// P42 S07: the /queue skill triage section, the single writer of the Feature Queue file, and preview in both layouts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../support/harness.mjs';
import { queueRepo } from '../support/queue-repo.mjs';

const SKILL_FILE = join(repoRoot, 'core/skills/queue/SKILL.md');
const BASE = 'node .github/skills/queue/scripts/queue.mjs';

function textLines(text) {
  return text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
}

function skillLines() {
  assert.ok(existsSync(SKILL_FILE), 'core/skills/queue/SKILL.md exists');
  return textLines(readFileSync(SKILL_FILE, 'utf8'));
}

// The lines of the `## Triage` section, without its heading.
function triage() {
  const all = skillLines();
  const start = all.indexOf('## Triage');
  assert.ok(start >= 0, 'SKILL.md holds a `## Triage` heading');
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

const STEP_LABELS = ['1. Status:', '2. Changes:', '3. Products:', '4. Preview:', '5. Question:'];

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

function filesUnder(dir) {
  const out = [];
  const go = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const p = join(abs, entry.name);
      if (entry.isDirectory()) go(p);
      else out.push(p);
    }
  };
  if (existsSync(dir)) go(dir);
  return out.sort();
}

test('[R188-09] the skill has the pinned frontmatter and the five ordered Triage steps', () => {
  const all = skillLines();
  assert.equal(all[0], '---', 'SKILL.md starts with a frontmatter fence');
  const end = all.indexOf('---', 1);
  assert.ok(end > 0, 'frontmatter has a closing fence');
  const front = all.slice(1, end);
  assert.ok(front.some((l) => l.startsWith('argument-hint:')), 'frontmatter holds argument-hint:');
  assert.ok(!all.join('\n').includes('not available yet'), 'the file holds no `not available yet`');

  const section = triage();
  const positions = STEP_LABELS.map((label) => section.findIndex((l) => l.startsWith(label)));
  positions.forEach((p, i) => assert.ok(p >= 0, `the Triage section holds a line that starts ${STEP_LABELS[i]}`));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'the five steps come in order');

  assert.ok(stepBlock(section, '1. Status:').includes(`${BASE} status`), `step 1 holds ${BASE} status`);
  assert.ok(stepBlock(section, '4. Preview:').includes(`| ${BASE} preview`), `step 4 holds | ${BASE} preview`);
  const five = stepBlock(section, '5. Question:');
  assert.ok(five.includes(`| ${BASE} apply`), `step 5 holds | ${BASE} apply`);
  assert.ok(five.includes('`approve`, `change`, `cancel`'), 'step 5 holds `approve`, `change`, `cancel`');
});

test('[R188-10] Never writes names Session, spec, and Plan, and Drop keeps its Sessions, specs, Plans, and branches', () => {
  const section = triage();
  const never = ruleLine(section, '- Never writes:');
  for (const word of ['Session', 'spec', 'Plan']) assert.ok(never.includes(word), `- Never writes: names ${word}`);
  const drop = ruleLine(section, '- Drop:');
  assert.ok(drop.includes('keeps its Sessions, specs, Plans, and branches'), '- Drop: holds the keep phrase');
});

test('[R191-20] only the queue skill writes the Feature Queue file, and no other skill or agent names it or apply', () => {
  const section = triage();
  const writes = ruleLine(section, '- Writes:');
  assert.ok(writes.includes('apply'), '- Writes: names apply');
  assert.ok(writes.includes('approve'), '- Writes: names approve');

  const skillsDir = join(repoRoot, 'core/skills');
  const others = filesUnder(skillsDir).filter((p) => /[\\/]SKILL\.md$/.test(p) && p !== SKILL_FILE);
  assert.ok(others.length > 0, 'core/skills holds other SKILL.md files');
  const agents = filesUnder(join(repoRoot, 'core/agents'));
  assert.ok(agents.length > 0, 'core/agents holds files');
  for (const file of [...others, ...agents]) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!text.includes('feature-queue.json'), `${file} names feature-queue.json`);
    assert.ok(!text.includes('queue.mjs apply'), `${file} names queue.mjs apply`);
  }
});

test('[R191-21] preview gives the same bytes from the copy layout and the Home layout', () => {
  const repo = queueRepo();
  const home = mkdtempSync(join(tmpdir(), 'wfhome-'));
  try {
    repo.queue({ features: [{ name: 'alpha', products: ['acme-calc'], focus: 'build the calculator' }] });
    for (const name of ['queue', 'pull-work']) {
      cpSync(join(repoRoot, 'core/skills', name), join(repo.dir, '.github/skills', name), { recursive: true });
      cpSync(join(repoRoot, 'core/skills', name), join(home, '.claude/skills', name), { recursive: true });
    }
    repo.commit('docs: queue with copy layout');

    const copyScript = join(repo.dir, '.github/skills/queue/scripts/queue.mjs');
    const homeScript = join(home, '.claude/skills/queue/scripts/queue.mjs');
    const unset = { ...process.env };
    delete unset.WORKFLOW_HOME;
    const withHome = { ...process.env, WORKFLOW_HOME: home };
    const change = JSON.stringify([{ op: 'add-feature', name: 'dark-mode', products: ['acme-calc'], focus: 'dark theme' }]);
    const runs = [
      ['copy, unset', copyScript, unset],
      ['copy, set', copyScript, withHome],
      ['home, unset', homeScript, unset],
      ['home, set', homeScript, withHome],
    ].map(([label, script, env]) => {
      const res = spawnSync(process.execPath, [script, 'preview'], { cwd: repo.dir, env, input: change, encoding: 'utf8' });
      return { label, status: res.status, stdout: res.stdout, stderr: res.stderr };
    });
    for (const r of runs) assert.equal(r.status, 0, `${r.label}: exit status 0 expected, stderr: ${r.stderr}`);
    assert.ok(runs[0].stdout.startsWith('Preview: nothing is written.\n'), 'stdout starts with the Preview line');
    for (const r of runs.slice(1)) assert.equal(r.stdout, runs[0].stdout, `${r.label}: stdout equals ${runs[0].label}`);
  } finally {
    repo.cleanup();
    rmSync(home, { recursive: true, force: true });
  }
});

test('[Q-cheap-triage] triage reads only matching spec sections and asks one question', () => {
  const section = triage();
  const three = stepBlock(section, '3. Products:');
  assert.ok(three.includes('## Product Interfaces'), 'step 3 holds ## Product Interfaces');
  assert.ok(three.includes('.workflow/specs/*.md'), 'step 3 holds .workflow/specs/*.md');
  const reads = ruleLine(section, '- Spec reads:');
  assert.ok(reads.includes('0 whole Behavior Specs'), '- Spec reads: holds 0 whole Behavior Specs');
  assert.ok(stepBlock(section, '5. Question:').includes('one question'), 'step 5 holds one question');
});
