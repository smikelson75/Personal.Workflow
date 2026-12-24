// The Lint Exceptions a branch adds, and which of them its phase files plan: the file and process work around
// lint-record-core.mjs. Writes nothing.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { foldPath } from './gate-core.mjs';
import { cardSection, newOnes, readExceptionPlan } from './lint-exception-core.mjs';
import { ignoresCase, pathsAtRef } from './lint-paths.mjs';
import { markPlanned, phaseRecords, readLintRecord } from './lint-record-core.mjs';
import { lintSetup, runLint } from './lint-run.mjs';
import { parseCards } from './own-tests-core.mjs';

const PHASE_FILE = /^\.workflow\/plans\/[^/]+\/phase-\d+\.md$/;
const MUTATION_CARD = /^## S\d+ - Kill P\d+ mutation survivors, round \d+\s*$/m;
const MAX_BUFFER = 64 * 1024 * 1024;

// The paths that differ between `base` and HEAD; a rename gives both of its paths.
export function branchPaths(root, base) {
  const args = ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD'];
  const res = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (res.status !== 0) throw new Error(`git diff failed: ${res.error?.message ?? res.stderr.trim()}`);
  return res.stdout.split('\0').filter((path) => path !== '');
}

// The Cards of a phase file on disk, each with the text of its section; none without the file.
export function phaseCards(root, path) {
  const file = join(root, path);
  if (!existsSync(file)) return [];
  const text = readFileSync(file, 'utf8');
  return parseCards(text).map((card) => ({ ...card, section: cardSection(text, card.id) ?? '' }));
}

// The Cards of each phase file that differs between `base` and HEAD, one list per file.
export const changedPhaseCards = (root, base) =>
  branchPaths(root, base)
    .filter((path) => PHASE_FILE.test(path))
    .map((path) => phaseCards(root, path));

// The `add` lines and the records of the changed phase files.
function planFacts(root, base, ignoreCase) {
  const files = changedPhaseCards(root, base);
  const adds = files.flat().flatMap((card) => readExceptionPlan(card.section).adds ?? []);
  const records = files.flatMap((cards) => {
    const held = cards.map((card) => ({
      mutation: MUTATION_CARD.test(card.section),
      records: readLintRecord(card.section).unplanned,
    }));
    return phaseRecords(held, ignoreCase);
  });
  return { adds, records };
}

// The paths that name a file now, each file once.
function existing(root, paths, ignoreCase) {
  const files = paths.filter((path) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile());
  return [...new Map(files.map((path) => [foldPath(path, ignoreCase), path])).values()];
}

// Returns null without a Lint Config, else { stopped: <cause>, addon } or { entries }: each Lint Exception that
// `paths` hold now and that is new against commit `base`, sorted by file, then line, with `planned`.
export function branchExceptions(root, base, paths) {
  const setup = lintSetup(root);
  if (setup === null || setup.stopped !== undefined) return setup;

  const ignoreCase = ignoresCase(root);
  const now = existing(root, paths, ignoreCase);
  // Without a path no lint script starts.
  if (now.length === 0) return { entries: [] };
  const outcome = runLint(root, 'check', now);
  if (outcome.stopped !== undefined) return outcome;
  const { files, exceptions } = outcome.result;
  if (!exceptions.some((exception) => files.includes(exception.file))) return { entries: [] };

  const basePaths = pathsAtRef(root, base, paths, ignoreCase);
  let before = [];
  if (basePaths.length > 0) {
    const held = runLint(root, 'check', basePaths, { at: base });
    if (held.stopped !== undefined) return held;
    before = held.result.exceptions;
  }
  const added = newOnes({ files, exceptions, before, ignoreCase });
  const entries = added.map(({ file, line, rules, scope, reason }) => ({ file, line, rules, scope, reason }));
  return { entries: markPlanned({ entries, ...planFacts(root, base, ignoreCase), ignoreCase }) };
}
