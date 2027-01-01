import { newestFirst, sameSkillText } from './version-match-core.mjs';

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

// The names to look up in one commit, in the order that placeIn() reads them.
function namesIn(sha, skill, addon) {
  const names = [
    `${sha}:core/skills`,
    `${sha}:core/skills/${skill}/SKILL.md`,
    `${sha}:.github/skills/${skill}/SKILL.md`,
    `${sha}:core/user-interaction.md`,
    `${sha}:.github/user-interaction.md`,
  ];
  if (addon) names.push(`${sha}:${addon}`);
  return names;
}

const blobOid = (object) => (object?.type === 'blob' ? object.oid : null);

// The place is core/ when <commit>:core/skills is a tree, else .github/. An add-on skill has its own path.
function placeIn(sha, [coreDir, coreSkill, githubSkill, coreUi, githubUi, addonSkill], addon) {
  const core = coreDir?.type === 'tree';
  const placed = core ? coreSkill : githubSkill;
  return {
    sha,
    skillOid: blobOid(addon ? addonSkill : placed),
    uiOid: blobOid(core ? coreUi : githubUi),
  };
}

// Per commit: { sha, skillOid, uiOid }, or null when Git fails. One call of repo.objects.
function inspectCommits(shas, { skill, addon, repo }) {
  const perCommit = shas.map((sha) => namesIn(sha, skill, addon));
  const objects = repo.objects(perCommit.flat());
  if (!objects) return null;
  let next = 0;
  return shas.map((sha, k) => {
    const own = objects.slice(next, next + perCommit[k].length);
    next += perCommit[k].length;
    return placeIn(sha, own, addon);
  });
}

// The first commit whose skill text is readable and accepted, as the result; or null.
function firstVersion(infos, from, accepts, repo) {
  for (const info of infos) {
    if (!info.skillOid) continue;
    const skillText = repo.text(info.skillOid);
    if (skillText === null || !accepts(skillText)) continue;
    const uiText = info.uiOid ? repo.text(info.uiOid) : null;
    return { version: info.sha.slice(0, 7), from, skillText, uiText };
  }
  return null;
}

function installVersion(logged, install, places) {
  // Only a commit hash is passed on; a record value starting with `-` is never read as an option.
  if (!install || !COMMIT.test(install.source)) return null;
  const infos = inspectCommits([install.source], places) ?? [];
  const accepts = (text) => !logged || sameSkillText(logged.text, text);
  return firstVersion(infos, 'install', accepts, places.repo);
}

function loggedVersion(logged, places) {
  const commits = places.repo.commits();
  if (!commits) return null;
  const candidates = newestFirst(commits, Date.parse(logged.at));
  if (!candidates.length) return null;
  const infos = inspectCommits(
    candidates.map((c) => c.sha),
    places,
  );
  if (!infos) return null;
  return firstVersion(infos, 'skill-text', (text) => sameSkillText(logged.text, text), places.repo);
}

// {version, from, skillText, uiText} for the skill at the install in effect at `start`, or at the main commit the logged text came from; or null.
export function findSkillVersion({ record, start, logged, skill, addon, repo }) {
  const places = { skill, addon, repo };
  const installed = installVersion(logged, installAt(record, start), places);
  if (installed) return installed;
  return logged ? loggedVersion(logged, places) : null;
}
