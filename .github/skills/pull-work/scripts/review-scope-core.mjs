// Pure reading of a plan's Oracle paths and a Phase file's Cards, for review-scope.mjs.
import { codeSpans } from './gate-core.mjs';

const CODE_KIND = /^- \*\*Kind:\*\*\s*`?(build|fix|setup)\b/;
const FILES_LABEL = '- **Files:**';

const backticked = (text) => codeSpans(text);

// The backticked paths on the plan's `- Oracle:` line.
export function oraclePaths(planText) {
  const line = planText.split(/\r?\n/).find((l) => l.startsWith('- Oracle:'));
  return line === undefined ? [] : backticked(line);
}

// True for a path under `.workflow/` or equal to or under an Oracle path.
export function excluded(path, oracle) {
  if (path.startsWith('.workflow/')) return true;
  return oracle.some((root) => {
    const base = root.replace(/\/+$/, '');
    return path === base || path.startsWith(`${base}/`);
  });
}

// The paths a `- **Files:**` line creates or edits, backticked or bare.
function writtenPaths(filesLine) {
  return filesLine
    .slice(FILES_LABEL.length)
    .split(';')
    .flatMap((part) => {
      const match = /^\s*(?:create|edit)\s+(.+)$/s.exec(part);
      if (match === null) return [];
      const quoted = backticked(match[1]);
      if (quoted.length > 0) return quoted;
      return match[1].split(',').map((item) => item.trim().split(/\s+/)[0]).filter(Boolean);
    });
}

// True when a build, fix, or setup Card creates or edits a path that is not excluded.
export function codePhase(phaseText, oracle) {
  return phaseText
    .split(/(?<![^\n])(?=## )/)
    .filter((section) => /^## S\d+\b/.test(section))
    .some((section) => {
      const lines = section.split(/\r?\n/);
      if (!lines.some((line) => CODE_KIND.test(line))) return false;
      return lines
        .filter((line) => line.startsWith(FILES_LABEL))
        .flatMap(writtenPaths)
        .some((path) => !excluded(path, oracle));
    });
}
