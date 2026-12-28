// `fix-undo-check <C<nn>>` and `fix-undo <C<nn>>` (R72, R73-05): state what an undo reverts, and for `fix-undo`
// revert the latest change commit of one fixed Cause, confirm the Cause, and install. A commit that another Cause
// also holds is refused, and so is a revert that conflicts; nothing changes in either case.
import { spawnSync } from 'node:child_process';
import { fixFail, fixPreflight } from './fix.mjs';
import { installAndCommit } from './fix-finish.mjs';
import { compareIds } from './ids.mjs';
import { writeRecord } from './home.mjs';
import { revertMoved } from './revert-moved.mjs';
import { maskLines } from './secrets.mjs';

const USAGE = 'fix-undo-check <C<nn>>';

const masked = (lines) => maskLines(lines.join('\n')).text.split('\n');

function git(cwd, env, args) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env });
}

// The first non-empty line git printed, for a failed commit.
const firstLine = (res) =>
  `${res.stderr ?? ''}\n${res.stdout ?? ''}`.split(/\r?\n/).find((l) => l.trim() !== '') ??
  res.error?.message ??
  'git failed';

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

// The check lines of an undo: the Part and Step, the commit, and the Cause.
function checkLines(root, env, cause, sha) {
  const subject = git(root, env, ['log', '--no-show-signature', '-1', '--format=%s', sha]).stdout.trim();
  return masked([
    `Part: ${cause.part} - Step "${cause.step}"`,
    `Commit to revert: ${sha} ${subject}`,
    `Cause: ${cause.id}, ${cause.impact}: ${cause.description}`,
  ]);
}

// The shared checks of both commands after the preflight: the Cause is known, it has a commit to revert, and
// no other Cause holds that commit. Returns {cause, sha} or {failure}.
function undoTarget(record, id) {
  const cause = (record.causes ?? []).find((c) => c.id === id);
  if (!cause) return { failure: fixFail('unknown-cause', id) };

  const sha = latestChangeCommit(cause);
  if (!sha) return { failure: fixFail('not-applied', id) };

  const holders = holdersOf(record, id, sha);
  if (holders.length) return { failure: fixFail('shared-commit', `${sha} is shared with ${holders.join(', ')}`) };
  return { cause, sha };
}

export function fixUndoCheckCommand(args, env, cwd) {
  const [id] = args;
  if (!id) return fixFail('usage', USAGE);

  const pre = fixPreflight(env, cwd, { checkTestFolders: true });
  if (pre.failure) return pre.failure;
  const { root, record } = pre;

  const target = undoTarget(record, id);
  if (target.failure) return target.failure;
  return { lines: checkLines(root, env, target.cause, target.sha), code: 0 };
}

export function fixUndoCommand(args, env, cwd) {
  const [id] = args;
  if (!id) return fixFail('usage', 'fix-undo <C<nn>>');

  const pre = fixPreflight(env, cwd, { checkTestFolders: true });
  if (pre.failure) return pre.failure;
  const { home, root, record } = pre;

  const target = undoTarget(record, id);
  if (target.failure) return target.failure;
  const { cause, sha } = target;

  const tree = git(root, env, ['ls-tree', '-r', '--name-only', sha]).stdout.split(/\r?\n/);
  if (tree.some((p) => p.startsWith('core/skills'))) {
    const reverted = git(root, env, ['revert', '--no-commit', sha]);
    if (reverted.status !== 0) {
      const files = git(root, env, ['diff', '--name-only', '--diff-filter=U']).stdout.split(/\r?\n/).filter(Boolean);
      git(root, env, ['reset', '-q', '--hard', 'HEAD']);
      return fixFail('revert-conflict', files.join(', '));
    }
  } else {
    let moved;
    try {
      moved = revertMoved({ root, env, sha });
    } catch (err) {
      git(root, env, ['reset', '-q', '--hard', 'HEAD']);
      return fixFail('revert-conflict', err.message);
    }
    if (moved.conflicts.length) return fixFail('revert-conflict', moved.conflicts.join(', '));
  }

  const part = cause.part.replaceAll(' ', '-');
  const committed = git(root, env, ['commit', '-m', `revert(${part}): undo ${id}`, '-m', `Refs: ${sha}`]);
  if (committed.status !== 0) {
    git(root, env, ['reset', '-q', '--hard', 'HEAD']);
    return fixFail('commit-failed', firstLine(committed));
  }

  const live = record.causes.find((c) => c.id === id);
  Object.assign(live, {
    state: 'confirmed',
    changeCommit: null,
    trackerCommitAt: null,
    confidence: null,
    dismissed: null,
    chances: [],
    reverted: [...(live.reverted ?? []), sha],
  });
  record.source = root;
  writeRecord(home, record);

  return installAndCommit({ env, root, home, subject: `docs(skill-review): undo ${id}` });
}
