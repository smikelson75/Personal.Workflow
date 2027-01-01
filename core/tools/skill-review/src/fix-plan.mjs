// `fix-plan <plan file>`: reads the plan file and prints the result of fix-plan-core.mjs with secrets masked. Nothing
// here writes a file; the plan file is read, and both repos are left as they are.
import { readFileSync } from 'node:fs';
import { checkPlan, planReport } from './fix-plan-core.mjs';
import { fixPreflight } from './fix.mjs';
import { maskLines } from './secrets.mjs';

const masked = (lines) => maskLines(lines.join('\n')).text.split('\n');

// The one-line result of a plan that fails validation.
const invalid = (problem) => ({ lines: masked([`fix-cause: plan-invalid: ${problem}`]), code: 1 });

// The text of the plan file, or null when it cannot be read.
function textOf(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

// The checked picks of the plan file, or {problem}; see checkPlan.
export function readFixPlan(file, record, only) {
  return checkPlan(textOf(file), record, only);
}

// `fix-plan`: the Checkpoint lines of each valid pick.
export function fixPlanCommand(args, env, cwd) {
  const { record, failure } = fixPreflight(env, cwd);
  if (failure) return failure;

  const file = args[0];
  if (!file) return invalid('plan: no plan file given');
  const { lines, code } = planReport(textOf(file), record);
  return { lines: masked(lines), code };
}
