import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/tracked-docs.mjs');
const CORE_MARKER = 'core/skills/pull-work/SKILL.md';
const ADDON_MARKER = 'language-addons/README.md';
// Built from parts: [R100-10] rejects a suite line that spells a Tracked Doc path, and this suite never reads the doc.
const agentsReadme = (folder) => [folder, 'agents', 'README.md'].join('/');

// A repository whose P01 Card names `paths` on line 5 of its phase file.
function cardRepo(slug, markers, paths) {
  const repo = tempRepo();
  for (const marker of markers) repo.write(marker, '# Marker\n');
  repo.write(`.workflow/specs/${slug}-spec.md`, `# Behavior Spec - ${slug}\n`);
  repo.write(
    `.workflow/plans/${slug}/plan.md`,
    `# ${slug} plan\n\n- Next: phase review P01\n- Oracle: \`tests/acceptance\`\n`,
  );
  const named = paths.map((path) => `\`${path}\``).join(', ');
  repo.write(
    `.workflow/plans/${slug}/phase-01.md`,
    ['# P01 - One', '', '## S01 - One', '', `- **Acceptance tests:** ${named}`, ''].join('\n'),
  );
  repo.commit('init');
  return repo;
}

function check(repo, home) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  if (home !== undefined) env.WORKFLOW_HOME = home;
  const res = spawnSync(process.execPath, [SCRIPT, 'check'], { cwd: repo.dir, env, encoding: 'utf8' });
  assert.equal(res.stderr, '');
  return { status: res.status, lines: res.stdout.split(/\r?\n/).filter(Boolean) };
}

const finding = (slug, path) =>
  `.workflow/plans/${slug}/phase-01.md:5: Acceptance tests name human-facing doc ${path}`;

const source = (paths) => cardRepo('workflow-core', [CORE_MARKER, ADDON_MARKER], paths);

function shop() {
  const repo = cardRepo('shop', [], ['core/skills/cart/README.md']);
  repo.write('core/skills/cart/README.md', '# Cart\n');
  repo.commit('cart');
  return repo;
}

function withRepos(repos, fn) {
  try {
    fn(...repos);
  } finally {
    for (const repo of repos) repo.cleanup();
  }
}

test('[R183-01] in a Workflow source a Card may name a README under core/skills/, as under .github/skills/', () => {
  withRepos([source(['core/skills/pull-work/README.md', '.github/skills/pull-work/README.md'])], (repo) => {
    assert.deepEqual(check(repo), { status: 0, lines: [] });
  });
});

test('[R183-02] in a Project Repo a README under its own core/skills/ is reported (failure)', () => {
  withRepos([shop()], (repo) => {
    assert.deepEqual(check(repo), { status: 1, lines: [finding('shop', 'core/skills/cart/README.md')] });
  });
});

test('[R183-03] one marker file alone does not make a Workflow source (failure)', () => {
  for (const marker of [CORE_MARKER, ADDON_MARKER]) {
    withRepos([cardRepo('shop', [marker], ['core/skills/pull-work/README.md'])], (repo) => {
      const expected = { status: 1, lines: [finding('shop', 'core/skills/pull-work/README.md')] };
      assert.deepEqual(check(repo), expected, marker);
    });
  }
});

test('[R183-04] only core/skills/ at the repository root is exempt in a Workflow source', () => {
  const paths = ['packages/core/skills/a/README.md', agentsReadme('core'), agentsReadme('.github')];
  withRepos([source(paths)], (repo) => {
    const res = check(repo);
    assert.equal(res.status, 1);
    assert.deepEqual([...res.lines].sort(), paths.map((path) => finding('workflow-core', path)).sort());
  });
});

test('[R183-05] WORKFLOW_HOME and the Git remote do not decide what a Workflow source is', () => {
  withRepos([source(['core/skills/pull-work/README.md']), shop()], (workflow, project) => {
    const remote = spawnSync('git', ['remote', 'add', 'origin', 'https://example.invalid/Personal.Workflow.git'], {
      cwd: project.dir,
    });
    assert.equal(remote.status, 0);
    const clean = { status: 0, lines: [] };
    const reported = { status: 1, lines: [finding('shop', 'core/skills/cart/README.md')] };
    assert.deepEqual(check(workflow), clean);
    assert.deepEqual(check(workflow, project.dir), clean);
    assert.deepEqual(check(project), reported);
    assert.deepEqual(check(project, workflow.dir), reported);
  });
});
