// `fix-plan <plan file>` (R69, R64-43, Q-ste-09, Q-ste-10): validates the model-written picks and prints the Checkpoint
// lines of each pick. Nothing here writes a file; the plan file is read, and both repos are left as they are.
import { readFileSync } from 'node:fs';
import { fixPreflight, offeredCauses } from './fix.mjs';
import { maskLines } from './secrets.mjs';
import { sentencesOf, steNotice, wordsIn } from './ste.mjs';

const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const TYPES = ['build', 'chore', 'ci', 'docs', 'feat', 'fix', 'perf', 'refactor', 'revert', 'style', 'test'];
const WORDS = 25;
const SHORT_WORDS = 20;
const SENTENCES = 6;
const HEADER = 100;
const WITHIN = 20;

const masked = (lines) => maskLines(lines.join('\n')).text.split('\n');

// The one-line result of a plan that fails validation.
const invalid = (problem) => ({ lines: masked([`fix-cause: plan-invalid: ${problem}`]), code: 1 });

// Thrown by the validation; `where` names the field and `problem` says what is wrong with it.
class PlanProblem extends Error {
  constructor(where, problem) {
    super(`${where}: ${problem}`);
  }
}

const bad = (where, problem) => {
  throw new PlanProblem(where, problem);
};

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The problem with one entry of `files`, or null when it is a repo-relative path with / separators.
function pathProblem(file) {
  if (!isText(file)) return 'must be a path';
  if (/[\r\n]/.test(file)) return 'must be one line';
  if (file.includes('\\')) return 'use / between folders, not \\';
  if (file.startsWith('/') || /^[A-Za-z]:/.test(file)) return 'must be relative to the repo';
  if (file.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    return 'must not contain an empty, ., or .. folder name';
  }
  if (['.github', '.claude', '.codex'].includes(file.split('/')[0].toLowerCase())) {
    return 'must not be under .github/, .claude/, or .codex/; Workflow Core source is in core/';
  }
  return null;
}

// Throws unless `text` is one line: a line break would split the Checkpoint line it is printed on.
const oneLine = (where, text) => {
  if (/[\r\n]/.test(text)) bad(where, 'must be one line');
};

// The commit subject of a pick: `<type>(<part, spaces as ->): <subject> (<id>)`.
export function subjectOf(pick, cause) {
  return `${pick.type}(${cause.part.replaceAll(' ', '-')}): ${pick.subject} (${cause.id})`;
}

// Checks the picks against the offered Causes and returns the checked picks; throws PlanProblem on the first failure.
// With `only`, just the picks whose Cause is `only` are checked; the other entries are skipped.
function checkPicks(data, record, only) {
  const picks = data?.picks;
  if (!Array.isArray(picks) || picks.length === 0) bad('plan', 'picks must be a non-empty list');
  const offered = new Map(offeredCauses(record).map((c) => [c.id, c]));
  const listed = new Set();
  const checked = [];

  picks.forEach((pick, i) => {
    const where = `picks.${i + 1}`;
    if (only !== undefined && !(isObject(pick) && pick.cause === only)) return;
    if (!isObject(pick)) bad(where, 'must be an object');

    const cause = offered.get(pick.cause);
    if (!cause) bad(`${where}.cause`, 'not an offered Cause');
    if (listed.has(cause.id)) bad(`${where}.cause`, `${cause.id} is listed twice`);
    listed.add(cause.id);

    if (!Array.isArray(pick.files) || pick.files.length === 0) bad(`${where}.files`, 'needs at least one path');
    pick.files.forEach((file, k) => {
      const problem = pathProblem(file);
      if (problem) bad(`${where}.files.${k + 1}`, problem);
    });

    if (!isText(pick.change)) bad(`${where}.change`, 'must be text');
    oneLine(`${where}.change`, pick.change);

    if (cause.gapArea) {
      if (pick.confidence !== undefined || pick.other !== undefined) {
        bad(`${where}.confidence`, 'a question gap pick has no confidence or other');
      }
    } else {
      if (!Number.isInteger(pick.confidence) || pick.confidence < 0 || pick.confidence > 100) {
        bad(`${where}.confidence`, 'must be a whole number from 0 to 100');
      }
      if (!isText(pick.other)) bad(`${where}.other`, 'must be text');
      oneLine(`${where}.other`, pick.other);
    }

    if (!Array.isArray(pick.canGoWrong) || pick.canGoWrong.length === 0) {
      bad(`${where}.canGoWrong`, 'needs at least one outcome');
    }
    pick.canGoWrong.forEach((wrong, k) => {
      const at = `${where}.canGoWrong.${k + 1}`;
      if (!isObject(wrong)) bad(at, 'must be an object');
      if (!isText(wrong.behavior)) bad(`${at}.behavior`, 'must be text');
      if (!IMPACTS.includes(wrong.impact)) bad(`${at}.impact`, `must be one of ${IMPACTS.join(', ')}`);
      if (!isText(wrong.outcome)) bad(`${at}.outcome`, 'must be text');
      oneLine(`${at}.behavior`, wrong.behavior);
      oneLine(`${at}.outcome`, wrong.outcome);
    });

    if (!isText(pick.canGoRight)) bad(`${where}.canGoRight`, 'must be text');
    oneLine(`${where}.canGoRight`, pick.canGoRight);
    if (!TYPES.includes(pick.type)) bad(`${where}.type`, `must be one of ${TYPES.join(', ')}`);
    if (!isText(pick.subject) || !/^[a-z]/.test(pick.subject) || pick.subject.endsWith('.')) {
      bad(`${where}.subject`, 'must start lowercase and must not end in a period');
    }
    oneLine(`${where}.subject`, pick.subject);
    const length = subjectOf(pick, cause).length;
    if (length > HEADER) bad(`${where}.subject`, `the header is ${length} characters, limit ${HEADER}`);
    checked.push(pick);
  });
  return checked;
}

// The picks of the plan file, checked (only those of the Cause `only` when given); or {problem} with
// `where: problem` for the first failure.
export function readFixPlan(file, record, only) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { problem: 'plan: not a readable JSON file' };
  }
  try {
    return { picks: checkPicks(data, record, only) };
  } catch (err) {
    if (err instanceof PlanProblem) return { problem: err.message };
    throw err;
  }
}

// The track record line: the applied fixes of every Cause, overall and (with a numeric confidence) within 20 points.
function trackOf(record, pick) {
  const counted = [];
  for (const c of record.causes ?? []) {
    const applied = new Set((c.applied ?? []).map((a) => a.commit));
    for (const fix of c.fixes ?? []) {
      if (applied.has(fix.commit)) counted.push(fix);
    }
  }
  const tally = (list) => ({
    improved: list.filter((f) => f.result === 'improved').length,
    unchanged: list.filter((f) => f.result === 'unchanged').length,
  });
  const all = tally(counted);
  if (all.improved + all.unchanged === 0) return 'Track record: none yet';

  let line = `Track record: ${all.improved} improved, ${all.unchanged} unchanged`;
  if (Number.isInteger(pick.confidence)) {
    const near = tally(
      counted.filter((f) => typeof f.confidence === 'number' && Math.abs(f.confidence - pick.confidence) <= WITHIN),
    );
    line += `; within ${WITHIN} points of ${pick.confidence}%: ${near.improved} improved, ${near.unchanged} unchanged`;
  }
  return line;
}

// The Correlation line of a question gap pick, which has no confidence.
function correlationOf(record, cause) {
  const own = cause.observations ?? [];
  const asking =
    (record.observations ?? []).find((o) => own.includes(o.id) && o.askingSkill)?.askingSkill ?? 'an unknown skill';
  return `Correlation: ${own.length} requirements misses in Area ${cause.gapArea} followed questions from ${asking}; the questions may not cause them.`;
}

// The R69 lines of one pick, in order.
function blockOf(pick, cause, record) {
  const own = cause.observations ?? [];
  const scored = Number.isInteger(pick.confidence)
    ? `Confidence: ${pick.confidence}% that ${cause.part} step "${cause.step}" causes this. ${otherSentence(pick)}`
    : correlationOf(record, cause);
  return [
    cause.id,
    `Part: ${pick.files.join(', ')} - Step "${cause.step}"`,
    `Change: ${pick.change}`,
    `Cause: ${cause.id}, ${cause.impact}, ${own.length} Observations: ${cause.description ?? ''}`,
    scored,
    trackOf(record, pick),
    ...pick.canGoWrong.map((w) => `Can go wrong: ${w.behavior} - ${w.impact}: ${w.outcome}`),
    `Can go right: ${pick.canGoRight}`,
  ];
}

// The sentence of the other share of confidence, with one final period.
function otherSentence(pick) {
  return `The other ${100 - pick.confidence}%: ${pick.other.trim().replace(/\.+$/, '')}.`;
}

// Every STE failure of one text as {where, kind, count, limit, text}.
function failuresOf(where, text, words) {
  const list = sentencesOf(text);
  const out = [];
  if (list.length > SENTENCES) out.push({ where, kind: 'sentences', count: list.length, limit: SENTENCES, text });
  for (const s of list) {
    const n = wordsIn(s);
    if (n > words) out.push({ where, kind: 'words', count: n, limit: words, text: s });
  }
  return out;
}

// The STE failures of the text one pick prints, numbered by the pick's place in the plan file.
function steFailuresOf(index, pick, cause) {
  const where = `picks.${index}`;
  const texts = [
    [`${where}.change`, pick.change, WORDS],
    [`${where}.cause description`, cause.description ?? '', WORDS],
    ...(pick.confidence === undefined ? [] : [[`${where}.other`, otherSentence(pick), WORDS]]),
    ...pick.canGoWrong.flatMap((w, k) => [
      [`${where}.canGoWrong.${k + 1}.behavior`, w.behavior, WORDS],
      [`${where}.canGoWrong.${k + 1}.outcome`, w.outcome, SHORT_WORDS],
    ]),
    [`${where}.canGoRight`, pick.canGoRight, WORDS],
  ];
  return texts.flatMap(([name, text, words]) => failuresOf(name, text, words));
}

// The detail line of one STE failure.
const detailOf = (p) =>
  p.kind === 'words'
    ? `- ${p.where}: ${p.count} words, limit ${p.limit}`
    : `- ${p.where}: ${p.count} sentences, limit ${p.limit}`;

// `fix-plan`: the Checkpoint lines of each valid pick, in the order the Causes are offered.
export function fixPlanCommand(args, env, cwd) {
  const { record, failure } = fixPreflight(env, cwd);
  if (failure) return failure;

  const file = args[0];
  if (!file) return invalid('plan: no plan file given');
  const read = readFixPlan(file, record);
  if (read.problem) return invalid(read.problem);

  const indexed = read.picks.map((pick, i) => ({ pick, index: i + 1 }));
  const ordered = offeredCauses(record).flatMap((cause) => {
    const hit = indexed.find((x) => x.pick.cause === cause.id);
    return hit ? [{ ...hit, cause }] : [];
  });

  const lines = ordered.flatMap((x, i) => {
    const block = blockOf(x.pick, x.cause, record);
    return i === 0 ? block : ['', ...block];
  });
  const problems = ordered.flatMap((x) => steFailuresOf(x.index, x.pick, x.cause));
  if (problems.length === 0) return { lines: masked(lines), code: 0 };

  return {
    lines: masked([...lines, '', ...steNotice(problems), ...problems.map(detailOf)]),
    code: 1,
  };
}
