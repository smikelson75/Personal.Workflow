// Pure rules of an autonomous fix Card, one that `/pull-work` added: which misses of its lint check `HEAD` lacks.
import { foldPath } from './gate-core.mjs';
import { addedErrors } from './lint-core.mjs';

const FIX_KIND = /^- \*\*Kind:\*\*\s*fix\s*$/;
const PRE_FIX = /^- \*\*Pre-fix:\*\*\s*`?([^\s`]+)`?\s*$/;

// True when the Card section is a `fix` Card with a `Pre-fix:` line.
export function isAutonomousFix(sectionText) {
  const lines = sectionText.split(/\r?\n/);
  return [FIX_KIND, PRE_FIX].every((pattern) => lines.some((line) => pattern.test(line)));
}

const pathKey = (path, ignoreCase) => foldPath(path.replace(/^(?:\.\/+)+/, ''), ignoreCase);
const oneSpace = ({ message }) => message.replace(/\s+/g, ' ');

// The errors to print of one path and rule: as many as were added, first those with a message that `held` lacks,
// inside each part the highest line numbers.
function printed(current, held, ignoreCase) {
  const messages = new Set(held.map(oneSpace));
  const isHeld = (error) => Number(messages.has(oneSpace(error)));
  const ranked = [...current].sort((a, b) => isHeld(a) - isHeld(b) || b.line - a.line);
  return ranked.slice(0, addedErrors(current, held, ignoreCase).length);
}

// { files, errors, unformatted } of the lint `result` without what the `head` result already holds, for `missLines`.
export function addedMisses(result, head, ignoreCase = false) {
  const groupKey = ({ file, rule }) => JSON.stringify([pathKey(file, ignoreCase), rule]);
  const held = Map.groupBy(head.errors, groupKey);
  const groups = [...Map.groupBy(result.errors, groupKey)];
  const unformatted = new Set(head.unformatted.map((path) => pathKey(path, ignoreCase)));
  return {
    files: result.files,
    errors: groups.flatMap(([key, current]) => printed(current, held.get(key) ?? [], ignoreCase)),
    unformatted: result.unformatted.filter((path) => !unformatted.has(pathKey(path, ignoreCase))),
  };
}
