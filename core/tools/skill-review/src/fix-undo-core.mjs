// The rules of an undo (R72, R73-05): choose the commit to revert, set the undone Cause, and name the files that an
// undo of a commit from before the move to `core/` cannot change. Pure: nothing here reads or writes.
import { compareIds } from './ids.mjs';

// The latest change commit of a Cause: its changeCommit, else its fixes[] newest first, skipping reverted commits.
function latestChangeCommit(cause) {
  const reverted = new Set(cause.reverted ?? []);
  const candidates = [cause.changeCommit, ...[...(cause.fixes ?? [])].reverse().map((f) => f.commit)];
  return candidates.find((sha) => sha && !reverted.has(sha)) ?? null;
}

// The IDs of the other Causes, in any state, that hold `sha` as a change commit, a fix, or an applied entry.
function holdersOf(record, id, sha) {
  return (record.causes ?? [])
    .filter(
      (c) =>
        c.id !== id &&
        (c.changeCommit === sha ||
          (c.fixes ?? []).some((f) => f.commit === sha) ||
          (c.applied ?? []).some((a) => a.commit === sha)),
    )
    .map((c) => c.id)
    .sort(compareIds);
}

// The shared checks of both undo commands after the preflight: the Cause is known, it has a commit to revert, and
// no other Cause holds that commit. Returns {cause, sha} or {problem: {category, detail}}.
export function undoTarget(record, id) {
  const cause = (record.causes ?? []).find((c) => c.id === id);
  if (!cause) return { problem: { category: 'unknown-cause', detail: id } };

  const sha = latestChangeCommit(cause);
  if (!sha) return { problem: { category: 'not-applied', detail: id } };

  const holders = holdersOf(record, id, sha);
  if (holders.length) {
    return { problem: { category: 'shared-commit', detail: `${sha} is shared with ${holders.join(', ')}` } };
  }
  return { cause, sha };
}

// The subject of the commit that reverts a change of the Cause.
export function undoSubject(cause) {
  return `revert(${cause.part.replaceAll(' ', '-')}): undo ${cause.id}`;
}

// A copy of the Cause as it is after `sha` is reverted: confirmed again, with no change commit.
export function undoneCause(cause, sha) {
  return {
    ...cause,
    state: 'confirmed',
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    dismissed: null,
    chances: [],
    reverted: [...(cause.reverted ?? []), sha],
  };
}

const presentPath = (p) => (p.startsWith('.github/') ? `core/${p.slice('.github/'.length)}` : p);

// Split the changed files of a commit from before the move into the ones to merge at their present path and the
// paths that cannot be changed: a file that was not only modified, or whose present path is not at HEAD.
export function movedPaths(files, headNames, ignoreCase) {
  const fold = (p) => (ignoreCase ? p.toLowerCase() : p);
  const inHead = new Map();
  for (const name of headNames) if (!inHead.has(fold(name))) inHead.set(fold(name), name);

  const merges = [];
  const conflicts = [];
  for (const file of files) {
    const present = presentPath(file.path);
    const headPath = inHead.get(fold(present));
    if (file.status !== 'M' || headPath === undefined) conflicts.push(headPath ?? present);
    else merges.push({ file, headPath });
  }
  return { merges, conflicts };
}
