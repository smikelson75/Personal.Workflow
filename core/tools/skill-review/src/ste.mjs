// The STE check (Simplified Technical English limits) of the text an Observation Review shows and records. Pure:
// it reads the locked report, the Review Record, and the Developer's changes, and returns what fails. Locked text
// is never rewritten; the S09 record text of new or changed entries and the Developer's reasons can be rewritten by
// rewrites.json.
import { maskSecrets } from './secrets.mjs';

export const STE_REWRITES = 3;
export const STE_SKILL = 'skill-review';
export const STE_STEP = 'STE check';
export const STE_SENTENCE = 'The run does not keep its text within the STE limits.';
export const STE_BEHAVIOR = 'The run wrote text that failed the STE check.';
export const STE_OUTCOME = {
  impact: 'Low',
  outcome: 'Some review text is hard to read.',
  reason: 'A wording rule was broken with no other effect.',
};
export const STE_FIX = { fixType: 'clarified rule', fixReason: 'A check already finds the failure.' };

const WORDS = 25;
const SHORT_WORDS = 20;
const SENTENCES = 6;
const SHORT_SENTENCES = 3;

// The sentences of a text once its quoted "..." text is removed; each is split after `.`, `!`, or `?`.
export function sentencesOf(text) {
  const plain = text.replace(/"[^"]*"/g, ' ').trim();
  if (plain === '') return [];
  return plain
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

// The words of one sentence, split on whitespace.
export const wordsIn = (sentence) => sentence.split(/\s+/).filter((w) => w !== '').length;

// Every failure of one text field as {where, rewritable, kind, count, limit, text}: one `sentences` failure when the
// field has too many sentences, and one `words` failure for each sentence with too many words.
function failuresOf(where, rewritable, text, words, sentences) {
  if (typeof text !== 'string') return [];
  const list = sentencesOf(text);
  const out = [];
  if (list.length > sentences) out.push({ where, rewritable, kind: 'sentences', count: list.length, limit: sentences, text });
  for (const s of list) {
    const n = wordsIn(s);
    if (n > words) out.push({ where, rewritable, kind: 'words', count: n, limit: words, text: s });
  }
  return out;
}

// The new or changed entries of one list, compared with the stored list by ID.
function changedEntries(list, stored) {
  const before = new Map((stored ?? []).map((e) => [e.id, JSON.stringify(e)]));
  return (list ?? []).filter((e) => before.get(e.id) !== JSON.stringify(e));
}

// The lines of a summary text the STE check reads: it skips every line of the `## Unknown Record Types` section
// and every line that starts with `notice: `.
export function steCheckedLines(lines) {
  const kept = [];
  let skipping = false;
  for (const line of lines) {
    if (line.startsWith('## ')) skipping = line === '## Unknown Record Types';
    if (!skipping && !line.startsWith('notice: ')) kept.push(line);
  }
  return kept;
}

// Every failing STE field as {where, rewritable, kind, count, limit, text}. `locked` is locked-report.json; `record`
// is the rewritten and masked draft Review Record; `stored` is the Review Record before the review; `changes` is the
// Developer's changes.json or null.
export function steProblems({ locked, record, stored, changes }) {
  const problems = [];
  const add = (where, rewritable, text, words, sentences) => {
    problems.push(...failuresOf(where, rewritable, text, words, sentences));
  };

  for (const [i, o] of (locked.observations ?? []).entries()) {
    const id = o.id ?? `W${i + 1}`;
    add(`${id} behavior`, false, o.behavior, WORDS, SHORT_SENTENCES);
    (o.outcomes ?? []).forEach((out, k) => {
      add(`${id} outcomes.${k + 1}.outcome`, false, out?.outcome, WORDS, SENTENCES);
      add(`${id} outcomes.${k + 1}.reason`, false, out?.reason, SHORT_WORDS, SENTENCES);
    });
    add(`${id} rule.rule`, false, o.rule?.rule, WORDS, SENTENCES);
    (o.causes ?? []).forEach((c, k) => add(`${id} causes.${k + 1}.sentence`, false, c?.sentence, WORDS, SENTENCES));
    add(`${id} change`, false, o.change, SHORT_WORDS, SENTENCES);
  }
  (locked.wentWell ?? []).forEach((w, i) => add(`wentWell ${i + 1} text`, false, w?.text, WORDS, SENTENCES));
  (locked.notChecked ?? []).forEach((n, i) => add(`notChecked ${i + 1}`, false, n, WORDS, SENTENCES));
  add('verdict text', false, locked.verdict?.text, WORDS, SHORT_SENTENCES);

  // The S09 record text fields of new or changed entries; `name` is not checked.
  // A record change is checked only when no locked Observation has that same change text.
  const lockedChanges = new Set((locked.observations ?? []).map((o) => o.change));
  for (const o of changedEntries(record.observations, stored.observations)) {
    add(`${o.id} description`, true, o.description, WORDS, SHORT_SENTENCES);
    if (typeof o.change === 'string' && !lockedChanges.has(o.change)) {
      add(`${o.id} change`, true, o.change, SHORT_WORDS, SENTENCES);
    }
    (o.outcomes ?? []).forEach((out, k) => {
      add(`${o.id} outcomes.${k + 1}.outcome`, true, out?.outcome, WORDS, SENTENCES);
      add(`${o.id} outcomes.${k + 1}.reason`, true, out?.reason, SHORT_WORDS, SENTENCES);
    });
  }
  for (const c of changedEntries(record.causes, stored.causes)) {
    add(`${c.id} description`, true, c.description, WORDS, SENTENCES);
    add(`${c.id} outcomeReason`, true, c.outcomeReason, WORDS, SENTENCES);
    add(`${c.id} fixReason`, true, c.fixReason, WORDS, SENTENCES);
  }

  for (const name of ['observations', 'recheck']) {
    const group = changes?.[name];
    if (!group || typeof group !== 'object') continue;
    for (const [key, change] of Object.entries(group)) {
      if (typeof change?.reason === 'string') {
        add(`changes ${key} reason`, true, maskSecrets(change.reason).text, WORDS, SENTENCES);
      }
    }
  }
  return problems;
}

// The notice line for the failing STE fields, or none. `n` counts the over-long sentences and the fields with too
// many sentences; the same text failing twice (a record copy of failing locked text) counts once.
export function steNotice(problems) {
  const longSentences = new Set();
  const manySentences = new Set();
  for (const p of problems) {
    if (p.kind === 'words') longSentences.add(`${p.limit}|${p.text}`);
    else manySentences.add(`${p.limit}|${p.text}`);
  }
  const n = longSentences.size + manySentences.size;
  return n === 0 ? [] : [`notice: ste-check-failed: ${n} sentences`];
}
