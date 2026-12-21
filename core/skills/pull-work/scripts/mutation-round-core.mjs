// Pure reading of the `Mutation stopped:` lines a mutation-run.mjs rerun printed.

const STOPPED_PREFIX = 'Mutation stopped: ';

// The prefix of the line mutation-run.mjs prints when the gate script itself misbehaved.
export const BREACH_PREFIX = 'Mutation stopped: gate script broke the Mutation Contract - ';

// The prefix of the line mutation-run.mjs prints when the Waiver File cannot be trusted.
export const MALFORMED_PREFIX = 'Mutation stopped: Waiver File is malformed - ';

// The Feature Queue, which another session may change and commit while a fix round runs.
export const QUEUE_FILE = '.workflow/feature-queue.json';

// Whether `path` is the Feature Queue; with `ignoreCase`, a path that differs only in letter case is the same path.
export function isQueueFile(path, ignoreCase) {
  if (path === QUEUE_FILE) return true;
  return ignoreCase === true && path.toLowerCase() === QUEUE_FILE.toLowerCase();
}

export function stoppedLines(stdout) {
  return stdout.split(/\r?\n/).filter((line) => line.startsWith(STOPPED_PREFIX));
}

// A breach cannot be fixed by another fix round, so it stops the Gate.
export function isBreach(lines) {
  return lines.some((line) => line.startsWith(BREACH_PREFIX) || line.startsWith(MALFORMED_PREFIX));
}

const GUARDRAILS_HEADING = '## Fix-round guardrails';

// The column-0 `- ` and `* ` bullets of an add-on's `## Fix-round guardrails` section, verbatim; [] when absent.
export function guardrailBullets(skillText) {
  const lines = skillText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trimEnd() === GUARDRAILS_HEADING);
  if (start === -1) return [];
  const bullets = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith('# ') || lines[i].startsWith('## ')) break;
    const match = /^[-*] (.*)$/s.exec(lines[i]);
    if (match) bullets.push(match[1]);
  }
  return bullets;
}
