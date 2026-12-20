import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const TOOL = join(repoRoot, '.github/skills/pull-work/scripts/tracked-docs.mjs');
const SLUG = 'skill-review';

// The Workflow Core docs live under core/ once core/skills/skill-review/ exists, and under .github/ before.
function docPaths(root) {
  const moved = existsSync(join(root, 'core/skills/skill-review'));
  return {
    readme: 'README.md',
    agents: moved ? 'core/agents/README.md' : '.github/agents/README.md',
    review: moved ? 'core/skills/skill-review/README.md' : '.github/skills/skill-review/README.md',
  };
}

function tool(root, ...args) {
  const res = spawnSync(process.execPath, [TOOL, ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(res.error, undefined);
  return res;
}

function slugsByPath(stdout) {
  const map = new Map();
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^(.*?): (.*)$/.exec(line);
    if (m) map.set(m[1], m[2].split(', '));
  }
  return map;
}

// The one doc check: returns the paths of the three docs that fail, and the find map.
function docCheck(root) {
  const docs = Object.values(docPaths(root));
  const found = tool(root, 'find', SLUG);
  assert.equal(found.status, 0, found.stderr);
  const map = slugsByPath(found.stdout);
  const checked = tool(root, 'check');
  const failing = new Set();
  for (const path of docs) {
    if (!(map.get(path) ?? []).includes(SLUG)) failing.add(path);
    if (checked.stdout.split(/\r?\n/).some((l) => l.startsWith(`${path}:`))) failing.add(path);
  }
  return { failing: [...failing].sort(), map };
}

function stubSpecs(repo) {
  for (const s of ['workflow-core', 'home-repo-workflow', SLUG]) {
    repo.write(`.workflow/specs/${s}-spec.md`, `# ${s} spec\n`);
  }
}

test('[R144-01] the three docs are tracked under skill-review and check names none of them', () => {
  const { failing, map } = docCheck(repoRoot);
  const p = docPaths(repoRoot);
  assert.deepEqual(failing, [], `docs failing the doc check: ${failing.join(', ')}`);
  for (const s of ['workflow-core', 'home-repo-workflow', SLUG]) {
    assert.ok((map.get(p.readme) ?? []).includes(s), `${p.readme} lists ${s}`);
  }
  for (const s of ['workflow-core', SLUG]) {
    assert.ok((map.get(p.agents) ?? []).includes(s), `${p.agents} lists ${s}`);
  }
  assert.ok((map.get(p.review) ?? []).includes(SLUG), `${p.review} lists ${SLUG}`);
});

function fixture(reviewBody) {
  const repo = tempRepo();
  stubSpecs(repo);
  const p = docPaths(repo.dir);
  repo.write(p.readme, '# Title\n\n<!-- tracked-doc: workflow-core, home-repo-workflow, skill-review -->\n');
  repo.write(p.agents, '# Agents\n\n<!-- tracked-doc: workflow-core, skill-review -->\n');
  repo.write(p.review, reviewBody);
  repo.commit('docs');
  return { repo, p };
}

test('[R144-02] a skill-review README with no tag line is reported by its path', () => {
  const { repo, p } = fixture('# Skill review\n\nSome text.\n');
  try {
    assert.deepEqual(docCheck(repo.dir).failing, [p.review]);
  } finally {
    repo.cleanup();
  }
});

test('[R144-02] a skill-review README with two tag lines naming skill-review is reported by its path', () => {
  const tag = '<!-- tracked-doc: skill-review -->';
  const { repo, p } = fixture(`# Skill review\n\n${tag}\n\nMore.\n\n${tag}\n`);
  try {
    assert.deepEqual(docCheck(repo.dir).failing, [p.review]);
  } finally {
    repo.cleanup();
  }
});
