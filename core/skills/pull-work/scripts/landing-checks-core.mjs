// Pure formatting of the final-check lines of R207 from the local records of the Phases completed on the Working
// Branch, for landing-checks.mjs. Reads no argv, env, file, or network.
import { scoreText } from './mutation-score-core.mjs';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (list) => (Array.isArray(list) ? list.length : 0);

// Why a part of a record cannot be read, or null when every part is valid.
export function recordFault(record) {
  const { mutation, late } = record;
  if (mutation !== null && mutation !== undefined && !(isObject(mutation) && typeof mutation.head === 'string')) {
    return 'mutation record is not valid';
  }
  if (late !== null && late !== undefined && !isObject(late)) return 'late record is not valid';
  return null;
}

const prefixed = (multi, slug, card) => (multi ? `${slug} ${card}` : card);

// Whether a Gate mutation line starts a gate script: with backticks removed and outer spaces trimmed, an empty value,
// `none`, `skipped - ...`, and `unsupported for ...` do not; every other value does.
export function gateEnabled(value) {
  const text = value.replace(/`/g, '').trim();
  return text !== '' && text !== 'none' && !text.startsWith('skipped - ') && !text.startsWith('unsupported for ');
}

// Whether a step is an ended run with a score, which is what the Mutation line shows.
const isScored = (record) =>
  record.state.mutation.state === 'ended' &&
  record.state.mutation.addon !== null &&
  record.state.mutation.score != null;

// The record whose step head is nearest to HEAD in first-parent order, or null when no record has such a step.
// `headAt` is the index of the head in the first-parent history, newest first. When two steps ended on the same
// commit, a scored step beats a skipped or `none` step; otherwise the first-listed record wins.
function lastStep(records) {
  const steps = records.filter((record) => isObject(record.state.mutation) && record.headAt >= 0);
  return steps.length === 0
    ? null
    : steps.reduce((best, record) => {
        if (record.headAt !== best.headAt) return record.headAt < best.headAt ? record : best;
        return isScored(record) && !isScored(best) ? record : best;
      });
}

// The records whose `Late Fix`es follow the last step; every record with a `late` entry when there is no step.
function lateRecords(records, last) {
  return records.filter(
    (record) =>
      isObject(record.state.late) && (last === null || (record.measuredAt >= 0 && record.measuredAt < last.headAt)),
  );
}

// The Mutation line, or none when the step has no score to show and no `Late Fix` left survivors or was not measured.
function mutationLines({ multi, records, last, late }) {
  if (last === null) {
    const missing = records.some(
      (record) => record.state.mutation == null && record.enabled && record.lane === 'standard',
    );
    return missing ? ['Mutation: not available - no saved result'] : [];
  }
  const step = last.state.mutation;
  if (step.state !== 'ended' || step.addon === null) return [];
  const fromLate = late.reduce((sum, record) => sum + count(record.state.late.survivors), 0);
  const notMeasured = late.flatMap((record) =>
    Array.isArray(record.state.late.notMeasured)
      ? record.state.late.notMeasured.map((card) => prefixed(multi, record.slug, card))
      : [],
  );
  const score = step.score ?? null;
  if (score === null && fromLate === 0 && notMeasured.length === 0) return [];
  const head = score === null ? 'no score on changed lines' : `${scoreText(score)} - ${score.verdict}`;
  const parts = [];
  if (step.targets !== null && step.targets !== undefined) {
    parts.push(`fix round closed ${step.closed} of ${step.targets} survivors`);
  }
  const unproven = count(step.unproven) + fromLate;
  parts.push(`${unproven} unproven${fromLate > 0 ? `, ${fromLate} of them from Late Fixes` : ''}`);
  if (notMeasured.length > 0) parts.push(`${notMeasured.join(', ')} not measured`);
  return [`Mutation: ${head}; ${parts.join('; ')}`];
}

// The final-check lines in R207's order, or one `Final checks` line when a record cannot be read.
// `records` holds one entry per completed Phase: `{ slug, lane, enabled, cards, state, headAt, measuredAt }`, where
// `state` is the parsed record, `cards` the ids of its Phase's `Late Fix` Cards in Card order, `enabled` whether the
// Gate has a mutation step, and `headAt` / `measuredAt` the first-parent index of the step head and of the late
// measurement (-1 when absent).
export function finalLines({ multi, records }) {
  const fault = records.map((record) => recordFault(record.state)).find((text) => text !== null) ?? null;
  if (fault !== null) return [`Final checks: not available - ${fault}`];
  const last = lastStep(records);
  const late = lateRecords(records, last);
  const alone = records.reduce((sum, record) => sum + count(record.state.suite?.alone), 0);
  const fixes = records.flatMap((record) => record.cards.map((card) => prefixed(multi, record.slug, card)));
  const questions = records.flatMap((record) =>
    isObject(record.state.mutation) && Array.isArray(record.state.mutation.questions)
      ? record.state.mutation.questions
      : [],
  );
  return [
    ...mutationLines({ multi, records, last, late }),
    ...(alone > 0 ? [`Tests that passed only by themselves: ${alone}`] : []),
    ...(fixes.length > 0 ? [`Late Fixes: ${fixes.length} (${fixes.join(', ')})`] : []),
    ...(questions.length > 0 ? [`Open spec questions: ${questions.length}`] : []),
    ...questions.map(
      (question) =>
        `- ${question.path}:${question.line} - input: ${question.input} - code: ${question.code}; mutant: ${question.mutant}`,
    ),
  ];
}
