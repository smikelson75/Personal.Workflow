import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { findSkillVersion } from './skill-version-core.mjs';

// The Personal.Workflow source repo whose history holds the install's skill text, or null.
export function sourceRoot({ env, record, projectRoot }) {
  if (env.SKILL_REVIEW_SOURCE) return env.SKILL_REVIEW_SOURCE;
  if (typeof record?.source === 'string') return record.source;
  if (
    projectRoot &&
    existsSync(join(projectRoot, 'scripts', 'update-home.mjs')) &&
    existsSync(join(projectRoot, 'language-addons'))
  ) {
    return projectRoot;
  }
  return null;
}

const MAX_BUFFER = 64 * 1024 * 1024;

function git(root, args, input) {
  const res = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', input, maxBuffer: MAX_BUFFER });
  return res.status === 0 && !res.error ? res.stdout : null;
}

// Where the skill lives: `{ addon }` with the addon repo path or null for the place-based path; null when the Home Repo has no such skill.
function skillLocation(home, skill) {
  if (existsSync(join(home, '.claude', 'skills', skill, 'SKILL.md'))) return { addon: null };
  const stacksDir = join(home, '.workflow-core', 'language-addons');
  if (!existsSync(stacksDir)) return null;
  for (const stack of readdirSync(stacksDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()) {
    if (existsSync(join(stacksDir, stack, skill, 'SKILL.md'))) {
      return { addon: `language-addons/${stack}/${skill}/SKILL.md` };
    }
  }
  return null;
}

// The type and id of each blob or tree name, null for every other name; null when Git fails. One git process.
function objectsIn(root, names) {
  const out = git(root, ['cat-file', '--batch-check'], `${names.join('\n')}\n`);
  if (out === null) return null;
  const rows = out.split(/\r?\n/);
  if (rows.length < names.length) return null;
  return names.map((_, i) => {
    const [oid, type] = rows[i].split(' ');
    return type === 'blob' || type === 'tree' ? { oid, type } : null;
  });
}

// The commits of main in the order of `git log`, or null when Git fails.
function mainCommits(root) {
  const listing = git(root, ['log', 'refs/heads/main', '--format=%H%x09%ct']);
  if (listing === null) return null;
  return listing
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => {
      const [sha, ct] = l.split('\t');
      return { sha, timeMs: Number(ct) * 1000 };
    });
}

function gitRepo(root) {
  const blobs = new Map();
  return {
    objects: (names) => objectsIn(root, names),
    text: (oid) => {
      if (!blobs.has(oid)) blobs.set(oid, git(root, ['cat-file', 'blob', oid]));
      return blobs.get(oid);
    },
    commits: () => mainCommits(root),
  };
}

// {version, from, skillText, uiText} for the skill at the install in effect at `start`, or at the main commit the logged text came from; or null.
export function skillAtVersion({ root, record, skill, home, start, logged }) {
  if (!root) return null;
  const loc = skillLocation(home, skill);
  if (!loc) return null;
  return findSkillVersion({ record, start, logged, skill, addon: loc.addon, repo: gitRepo(root) });
}
