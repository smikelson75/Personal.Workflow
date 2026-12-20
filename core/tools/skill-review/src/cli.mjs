import { spawnSync } from 'node:child_process';
import { approveCommand } from './approve.mjs';
import { knownSkills, poolCommand } from './pool.mjs';
import { pickCommand } from './pick.mjs';
import { reviewInputCommand } from './review-input.mjs';
import { searchInputCommand, searchShowCommand } from './search.mjs';
import { lockCommand } from './lock.mjs';
import { recheckCommand, recheckLockCommand } from './recheck.mjs';
import { observationReviewCommand } from './review.mjs';
import { setupApproveCommand, setupDraftCommand, setupInputCommand } from './setup.mjs';
import { recordInstall } from './installs.mjs';
import { fixListCommand } from './fix.mjs';
import { fixPlanCommand } from './fix-plan.mjs';
import { fixCommitCommand } from './fix-commit.mjs';
import { fixFinishCommand } from './fix-finish.mjs';
import { fixUndoCheckCommand, fixUndoCommand } from './fix-undo.mjs';


const USAGE = 'skill-review <command>';

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

export { knownSkills };

export function main(argv, env, cwd) {
  const [command, ...rest] = argv;
  if (command === 'record-install') return recordInstall(rest, env, cwd);
  if (command === 'pool') return poolCommand(rest, env, cwd);
  if (command === 'pick') return pickCommand(rest, env, cwd);
  if (command === 'review-input') return reviewInputCommand(rest, env, cwd);
  if (command === 'search-input') return searchInputCommand(rest, env, cwd);
  if (command === 'search-show') return searchShowCommand(rest, env, cwd);
  if (command === 'lock') return lockCommand(rest, env);
  if (command === 'recheck') return recheckCommand(rest, env);
  if (command === 'recheck-lock') return recheckLockCommand(rest, env);
  if (command === 'observation-review') return observationReviewCommand(rest, env);
  if (command === 'approve') return approveCommand(rest, env);
  if (command === 'setup-input') return setupInputCommand(rest, env, cwd);
  if (command === 'setup-draft') return setupDraftCommand(rest, env, cwd);
  if (command === 'setup-approve') return setupApproveCommand(rest, env, cwd);
  if (command === 'fix-list') return fixListCommand(rest, env, cwd);
  if (command === 'fix-plan') return fixPlanCommand(rest, env, cwd);
  if (command === 'fix-commit') return fixCommitCommand(rest, env, cwd);
  if (command === 'fix-finish') return fixFinishCommand(rest, env, cwd);
  if (command === 'fix-undo-check') return fixUndoCheckCommand(rest, env, cwd);
  if (command === 'fix-undo') return fixUndoCommand(rest, env, cwd);
  return fail('usage', USAGE);
}
