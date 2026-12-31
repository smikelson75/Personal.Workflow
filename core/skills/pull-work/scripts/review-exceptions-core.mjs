// Every decision of `review-exceptions.mjs`: which Lint Exceptions of a `Review` scope a round judges, and the lines
// it prints. No file, Git, or process access: the repository is read only through the `port` object that the caller
// passes. hasConfig() -> whether the Lint Config is on disk; scope(args) -> `{ status, stdout, stderr }` of
// review-scope.mjs; branchExceptions(base, paths); mergeBase(); commitOf(ref); commits() -> `{ sha, subject, body }`
// of main..HEAD, newest first; holdsConfig(sha); subjectOf(sha); textAt(sha, path) -> text or null;
// diff(sha, path) -> the `-U0` diff text from `sha` to HEAD.
import { REVIEW, SCOPE } from './landing-audit-core.mjs';
import { cardSection } from './lint-exception-core.mjs';
import { fromRoot } from './lint-paths-core.mjs';
import { stopLines } from './lint-stop-core.mjs';
import { hunksOf, oldLine, touches } from './review-scope-core.mjs';

const USAGE = 'usage: node review-exceptions.mjs <sweep <slug> <PNN>|refix <slug> <pre-fix>|merge <slug> <merge>>';

// The newest commit of the branch that carries a `Review` trailer of the Phase under the Product's scope, or null.
function lastRound(port, slug, phase) {
  for (const { sha, subject, body } of port.commits()) {
    if (SCOPE.exec(subject)?.[1] !== slug) continue;
    if (body.split(/\r?\n/).some((line) => REVIEW.exec(line)?.[1] === phase)) return sha;
  }
  return null;
}

// The commit that the last round saw, or null when no round judged the exceptions.
function judgedCommit(port, { verb, slug, target }) {
  let sha;
  if (verb === 'sweep') sha = lastRound(port, slug, target);
  else sha = port.commitOf(verb === 'refix' ? target : `${target}^1`);
  if (sha === null || !port.holdsConfig(sha)) return null;
  return sha;
}

// The section of the Card that the `judged` commit of a sweep blocked, or '': the exceptions that the round before
// that commit reported were neither fixed nor kept.
function blockedSection(port, judged, { slug, target: phase }) {
  const subject = port.subjectOf(judged);
  const card = new RegExp(`^docs\\(${slug}\\): block (S\\d+)$`).exec(subject)?.[1];
  if (card === undefined) return '';
  const phaseText = port.textAt(judged, `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`);
  return phaseText === null ? '' : (cardSection(phaseText, card) ?? '');
}

// Whether `section` names `<file>:<line>` with no digit after it.
function names(section, file, line) {
  const literal = `${file}:${line}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`${literal}(?!\\d)`).test(section);
}

// The entries that changed since the `judged` commit or that the blocked Card names; all without that commit.
function unjudged(port, entries, round) {
  const judged = judgedCommit(port, round);
  if (judged === null) return entries;
  const section = round.verb === 'sweep' ? blockedSection(port, judged, round) : '';
  return entries.filter((entry) => {
    const file = fromRoot(entry.file);
    const hunks = hunksOf(port.diff(judged, file));
    return touches(hunks, entry) || names(section, file, oldLine(hunks, entry.line));
  });
}

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

function exceptionLine({ file, line, rules, reason }) {
  const named = rules.length > 0 ? rules.join(',') : '(no rule)';
  return `Lint Exception: ${fromRoot(file)}:${line} - ${named} - ${oneLine(reason ?? '') || '(no reason)'}`;
}

const textOf = (lines) => lines.map((line) => `${line}\n`).join('');
const result = (code, stdout = '', stderr = '') => ({ code, stdout, stderr });

// Runs one command line of `review-exceptions.mjs` (the words after the script name) against `port`, and returns the
// exit code and the whole stdout and stderr text.
export function reviewExceptions(args, port) {
  if (!port.hasConfig()) return result(0);
  const [verb, slug, target] = args;
  const slugOk = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '');
  const targetOk =
    verb === 'sweep' ? /^P\d{2,}$/.test(target ?? '') : (verb === 'refix' || verb === 'merge') && Boolean(target);
  if (!(args.length === 3 && slugOk && targetOk)) return result(2, '', `${USAGE}\n`);

  const scope = port.scope(args);
  if (scope.status !== 0) return result(scope.status ?? 1, scope.stdout, scope.stderr);
  const paths = scope.stdout
    .split('\n')
    .flatMap((line) => (line.startsWith('file: ') ? [line.slice('file: '.length)] : []));

  const outcome = port.branchExceptions(port.mergeBase(), paths);
  if (outcome === null) return result(0);
  if (outcome.stopped !== undefined) return result(3, textOf(stopLines(outcome, 'pull-work', slug)));
  const unplanned = outcome.entries.filter((entry) => !entry.planned);
  return result(0, textOf(unjudged(port, unplanned, { verb, slug, target }).map(exceptionLine)));
}
