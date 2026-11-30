import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { gitToplevel, nowOf } from './pool.mjs';
import { homeFor } from './record.mjs';
import { readReviewRecord } from './review-record.mjs';

export const HAND_REVIEWS = 'docs/research/incubate-session-review.md';
const USAGE = 'skill-review setup-input [--out <dir>]';

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

// The preconditions every setup command shares. Returns {home, record, projectRoot}, or
// {result} holding the lines and exit code that end the command.
function setupChecks(env, cwd) {
  const home = homeFor(env);
  if (!home) return { result: fail('home-layout-required', 'start the Harness with the Launch Script') };

  const projectRoot = gitToplevel(cwd);
  if (!projectRoot || !existsSync(join(projectRoot, 'scripts', 'update-home.mjs')) || !existsSync(join(projectRoot, 'language-addons'))) {
    return { result: fail('not-personal-workflow', 'run setup in Personal.Workflow') };
  }

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return { result: fail(err.category, err.detail) };
    throw err;
  }
  if (record.setup) return { result: { lines: ['skill-review: setup already done'], code: 0 } };
  if (!existsSync(join(projectRoot, HAND_REVIEWS))) return { result: fail('hand-reviews-missing', HAND_REVIEWS) };
  return { home, record, projectRoot };
}

// True when <dir> holds the meta.json an earlier setup-input wrote.
function isEarlierSetup(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))?.kind === 'setup';
  } catch {
    return false;
  }
}

function parseOut(args) {
  if (!args.length) return { outDir: null };
  if (args.length === 2 && args[0] === '--out') return { outDir: args[1] };
  return null;
}

// `setup-input [--out <dir>]`: checks that setup can run and makes the setup folder.
export function setupInputCommand(args, env, cwd) {
  const parsed = parseOut(args);
  if (!parsed) return fail('usage', USAGE);
  const checked = setupChecks(env, cwd);
  if (checked.result) return checked.result;
  const { projectRoot } = checked;

  const outDir = resolve(parsed.outDir ?? join(tmpdir(), `skill-review-setup-${basename(projectRoot)}`));
  // Replace only a folder this command made earlier; never delete anything else.
  if (existsSync(outDir)) {
    if (!statSync(outDir).isDirectory()) return fail('out-not-empty', outDir);
    if (readdirSync(outDir).length && !isEarlierSetup(outDir)) return fail('out-not-empty', outDir);
    rmSync(outDir, { recursive: true, force: true });
  }
  mkdirSync(outDir, { recursive: true });
  const meta = { kind: 'setup', projectRoot, file: HAND_REVIEWS, createdAt: new Date(nowOf(env)).toISOString() };
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

  return { lines: [`skill-review: setup folder: ${outDir}`, `skill-review: read: ${HAND_REVIEWS}`], code: 0 };
}
