import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { newestFirst, sameSkillText } from './version-match-core.mjs';

// The Personal.Workflow source repo whose history holds the install's skill text, or null.
export function sourceRoot({ env, record, projectRoot }) {
  if (env.SKILL_REVIEW_SOURCE) return env.SKILL_REVIEW_SOURCE;
  if (typeof record?.source === 'string') return record.source;
  if (projectRoot && existsSync(join(projectRoot, 'scripts', 'update-home.mjs')) && existsSync(join(projectRoot, 'language-addons'))) {
    return projectRoot;
  }
  return null;
}


const COMMIT = /^[0-9a-f]{7,40}$/;

// The install in effect at `start`: the record in record.installs with the greatest `at` that is <= start.
function installAt(record, start) {
  const startMs = Date.parse(start);
  if (Number.isNaN(startMs)) return null;
  let best = null;
  let bestMs = -Infinity;
  for (const inst of record?.installs ?? []) {
    const ms = Date.parse(inst?.at);
    if (Number.isNaN(ms) || ms > startMs || typeof inst.source !== 'string') continue;
    if (ms > bestMs) {
      best = inst;
      bestMs = ms;
    }
  }
  return best;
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
  for (const stack of readdirSync(stacksDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    if (existsSync(join(stacksDir, stack, skill, 'SKILL.md'))) {
      return { addon: `language-addons/${stack}/${skill}/SKILL.md` };
    }
  }
  return null;
}

// Per commit: { sha, skillOid, uiOid }. Place is core/ when <commit>:core/skills is a tree, else .github/. One git process.
function inspectCommits(root, shas, loc, skill) {
  const names = [];
  for (const sha of shas) {
    names.push(`${sha}:core/skills`);
    names.push(`${sha}:core/skills/${skill}/SKILL.md`, `${sha}:.github/skills/${skill}/SKILL.md`);
    names.push(`${sha}:core/user-interaction.md`, `${sha}:.github/user-interaction.md`);
    if (loc.addon) names.push(`${sha}:${loc.addon}`);
  }
  const out = git(root, ['cat-file', '--batch-check'], `${names.join('\n')}\n`);
  if (out === null) return null;
  const rows = out.split(/\r?\n/);
  if (rows.length < names.length) return null;
  const found = (i) => {
    const parts = rows[i].split(' ');
    return parts[1] === 'blob' || parts[1] === 'tree' ? { oid: parts[0], type: parts[1] } : null;
  };
  const per = loc.addon ? 6 : 5;
  return shas.map((sha, k) => {
    const b = k * per;
    const core = found(b)?.type === 'tree';
    let skillObj = loc.addon ? found(b + 5) : found(b + (core ? 1 : 2));
    const uiObj = found(b + (core ? 3 : 4));
    if (skillObj?.type !== 'blob') skillObj = null;
    return { sha, skillOid: skillObj ? skillObj.oid : null, uiOid: uiObj?.type === 'blob' ? uiObj.oid : null };
  });
}

// {version, from, skillText, uiText} for the skill at the install in effect at `start`, or at the main commit the logged text came from; or null.
export function skillAtVersion({ root, record, skill, home, start, logged }) {
  if (!root) return null;
  const loc = skillLocation(home, skill);
  if (!loc) return null;
  const blobs = new Map();
  const blob = (oid) => {
    if (!blobs.has(oid)) blobs.set(oid, git(root, ['cat-file', 'blob', oid]));
    return blobs.get(oid);
  };
  const result = (info, from) => {
    const skillText = blob(info.skillOid);
    if (skillText === null) return null;
    const uiText = info.uiOid ? blob(info.uiOid) : null;
    return { version: info.sha.slice(0, 7), from, skillText, uiText };
  };

  // Only a commit hash is passed on; a record value starting with `-` is never read as an option.
  const install = installAt(record, start);
  if (install && COMMIT.test(install.source)) {
    const [info] = inspectCommits(root, [install.source], loc, skill) ?? [];
    if (info?.skillOid) {
      const text = blob(info.skillOid);
      if (text !== null && (!logged || sameSkillText(logged.text, text))) return result(info, 'install');
    }
  }

  if (!logged) return null;
  const listing = git(root, ['log', 'refs/heads/main', '--format=%H%x09%ct']);
  if (listing === null) return null;
  const commits = listing
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => {
      const [sha, ct] = l.split('\t');
      return { sha, timeMs: Number(ct) * 1000 };
    });
  const candidates = newestFirst(commits, Date.parse(logged.at));
  if (!candidates.length) return null;
  const infos = inspectCommits(root, candidates.map((c) => c.sha), loc, skill);
  if (!infos) return null;
  for (const info of infos) {
    if (!info.skillOid) continue;
    const text = blob(info.skillOid);
    if (text !== null && sameSkillText(logged.text, text)) return result(info, 'skill-text');
  }
  return null;
}
