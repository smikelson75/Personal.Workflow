import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { gitToplevel } from './pool.mjs';
import { homeFor } from './home.mjs';

const USAGE = 'skill-review pick <skill> <answer> [--pool <file>]';

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function parsePickArgs(args) {
  const out = { skill: null, answer: null, poolFile: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pool') out.poolFile = args[++i] ?? null;
    else if (args[i].startsWith('--')) continue;
    else if (out.skill === null) out.skill = args[i];
    else if (out.answer === null) out.answer = args[i];
  }
  return out;
}

// Pool file contents when it is readable JSON for `skill`, else null.
function readPool(file, skill) {
  if (!existsSync(file)) return null;
  try {
    const pool = JSON.parse(readFileSync(file, 'utf8'));
    return pool && pool.skill === skill ? pool : null;
  } catch {
    return null;
  }
}

// Rewrites the pool file with the picked Conversation and where it came from.
function writePicked(file, pool, picked) {
  writeFileSync(file, JSON.stringify({ ...pool, picked }, null, 2) + '\n');
}

// The printed question for a bad answer: a search list has no R.
function badAnswer(searched) {
  const line = searched ? 'Answer with a number or none.' : 'Answer with a number, R, or none.';
  return { lines: [line], code: 1 };
}

// `pick <skill> <answer> [--pool <file>]`. Checks, in order: Home layout, pool file for the skill, answer.
export function pickCommand(args, env, cwd) {
  const { skill, answer, poolFile: poolArg } = parsePickArgs(args);
  if (!homeFor(env)) return fail('home-layout-required', 'start the Harness with the Launch Script');
  if (skill === null || answer === null) return fail('usage', USAGE);

  const projectRoot = gitToplevel(cwd);
  const poolFile = resolve(poolArg ?? join(tmpdir(), `skill-review-pool-${basename(projectRoot ?? cwd)}-${skill}.json`));
  const pool = readPool(poolFile, skill);
  if (pool === null) return fail('pool-missing', 'run pool incubate first');

  const choice = answer.toLowerCase();
  if (choice === 'none') {
    return { lines: ['skill-review: no Conversation picked; nothing reviewed'], code: 0 };
  }

  // A pool file that `search-show` wrote holds a `search` key: its list is the search results, and it has no random pick.
  const searched = Object.prototype.hasOwnProperty.call(pool, 'search');
  if (/^\d+$/.test(answer) && Object.prototype.hasOwnProperty.call(pool.entries ?? {}, answer)) {
    const { harness, id } = pool.entries[answer];
    const n = Number(answer);
    const from = searched ? 'search' : n <= 3 ? `triage ${n}` : `tokens ${n}`;
    writePicked(poolFile, pool, { harness, id, from });
    return { lines: [`picked: ${harness} ${id}`], code: 0 };
  }

  if (choice === 'r' && searched) return badAnswer(true);
  if (choice === 'r') {
    const members = pool.pool ?? [];
    const r = Number(env.SKILL_REVIEW_RANDOM);
    const value = env.SKILL_REVIEW_RANDOM !== undefined && env.SKILL_REVIEW_RANDOM !== '' && r >= 0 && r < 1 ? r : Math.random();
    const index = Math.min(Math.floor(value * members.length), members.length - 1);
    const member = members[index];
    if (!member) return fail('pool-missing', 'run pool incubate first');
    writePicked(poolFile, pool, { harness: member.harness, id: member.id, from: 'random' });
    return { lines: [`picked: ${member.harness} ${member.id} (random)`, `R. ${member.text}`], code: 0 };
  }

  return badAnswer(searched);
}
