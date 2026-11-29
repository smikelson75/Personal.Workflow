import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// The Personal.Workflow source repo whose history holds the install's skill text, or null.
export function sourceRoot({ env, record, projectRoot }) {
  if (env.SKILL_REVIEW_SOURCE) return env.SKILL_REVIEW_SOURCE;
  if (typeof record?.source === 'string') return record.source;
  if (projectRoot && existsSync(join(projectRoot, 'scripts', 'update-home.mjs')) && existsSync(join(projectRoot, 'language-addons'))) {
    return projectRoot;
  }
  return null;
}

function gitShow(root, ref) {
  const res = spawnSync('git', ['-C', root, 'show', ref], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout : null;
}

// Repo path of the skill's SKILL.md: .github/skills/<skill> or language-addons/<a>/<b> for a language addon role.
function skillRepoPath(home, skill) {
  if (existsSync(join(home, '.claude', 'skills', skill, 'SKILL.md'))) {
    return `.github/skills/${skill}/SKILL.md`;
  }
  const stacksDir = join(home, '.workflow-core', 'language-addons');
  if (!existsSync(stacksDir)) return null;
  for (const stack of readdirSync(stacksDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    if (existsSync(join(stacksDir, stack, skill, 'SKILL.md'))) {
      return `language-addons/${stack}/${skill}/SKILL.md`;
    }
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

// {version, skillText, uiText} for the skill at the install in effect at `start`, or null.
export function skillAtVersion({ root, record, skill, home, start }) {
  if (!root) return null;
  const install = installAt(record, start);
  // Only a commit hash reaches `git show`; a record value starting with `-` would be read as an option.
  if (!install || !COMMIT.test(install.source)) return null;
  const path = skillRepoPath(home, skill);
  if (!path) return null;
  const skillText = gitShow(root, `${install.source}:${path}`);
  if (skillText === null) return null;
  const uiText = gitShow(root, `${install.source}:.github/user-interaction.md`) ?? '';
  return { version: install.source.slice(0, 7), skillText, uiText };
}
