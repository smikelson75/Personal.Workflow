// `fix-finish [<C<nn>>...]` (R71, R70-14, R73-04): runs the Update Script once, records the install of the new
// Workflow version, rewrites the view, and commits only the Review Record and the view of the Home Repo.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { commitPaths, replaceFile } from './approve.mjs';
import { fixFail, fixPreflight } from './fix.mjs';
import { writeRecord } from './home.mjs';
import { recordInstall } from './installs.mjs';
import { readReviewRecord } from './review-record.mjs';
import { maskLines } from './secrets.mjs';
import { renderView } from './view.mjs';

const FOLDER = 'skill-review';
const MAX_BUFFER = 64 * 1024 * 1024;
const VERSION_LINE = /Workflow version:\s+\S+\s+->\s+([0-9a-f]{7})/m;
const NOTHING = 'fix-cause: nothing committed; Update Script not run';

// The non-empty lines of `text`, masked.
const lineList = (text) => maskLines(text).text.split(/\r?\n/).filter((l) => l !== '');

function git(cwd, env, args) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env });
}

// True when the Cause is changed and its change commit is among its applied entries.
function isApplied(record, id) {
  const cause = (record.causes ?? []).find((c) => c.id === id);
  return cause?.state === 'changed' && Boolean(cause.changeCommit)
    && (cause.applied ?? []).some((a) => a.commit === cause.changeCommit);
}

// Runs the Update Script once, records the install when it reports a version, rewrites the view, and commits the
// Review Record and the view. Returns {lines, code}.
export function installAndCommit({ env, root, home, subject }) {
  const script = spawnSync(process.execPath, [join(root, 'scripts', 'update-home.mjs'), home], {
    cwd: root,
    encoding: 'utf8',
    env,
    maxBuffer: MAX_BUFFER,
  });
  const lines = [...lineList(script.stdout ?? ''), ...lineList(script.stderr ?? '')];
  const scriptFailed = script.status !== 0;
  const match = scriptFailed ? null : VERSION_LINE.exec(script.stdout ?? '');

  let installFailed = false;
  if (match) {
    const head = git(root, env, ['rev-parse', '--short=7', 'HEAD']).stdout.trim();
    const install = recordInstall([match[1], head], env, root);
    lines.push(...install.lines);
    installFailed = install.code !== 0;
  }

  // The record and the view are rewritten whatever the script did: a Cause changed by fix-commit stays changed.
  const now = env.SKILL_REVIEW_NOW || new Date().toISOString();
  const record = readReviewRecord(home);
  record.source = root;
  writeRecord(home, record);
  replaceFile(join(home, FOLDER, 'ledger.md'), maskLines(renderView(record, now)).text);

  const committed = commitPaths(home, env, [`${FOLDER}/ledger.md`, `${FOLDER}/review-record.json`], subject);
  if (committed.problem) {
    return { lines: [...lines, ...fixFail('commit-failed', committed.problem).lines], code: 1 };
  }

  if (scriptFailed) {
    return { lines: [...lines, ...fixFail('update-home-failed', `exit ${script.status}`).lines], code: 1 };
  }
  if (!match) {
    return { lines: [...lines, ...fixFail('update-home-failed', 'no workflow version').lines], code: 1 };
  }
  return { lines, code: installFailed ? 1 : 0 };
}

export function fixFinishCommand(args, env, cwd) {
  const pre = fixPreflight(env, cwd);
  if (pre.failure) return pre.failure;
  const { home, root, record } = pre;

  if (args.length === 0) return { lines: [NOTHING], code: 0 };

  const notApplied = args.filter((id) => !isApplied(record, id));
  if (notApplied.length) return fixFail('not-applied', notApplied.join(', '));

  // The commit subject keeps the order of the arguments.
  const subject = `docs(${FOLDER}): fix ${args.join(', ')}`;
  return installAndCommit({ env, root, home, subject });
}
