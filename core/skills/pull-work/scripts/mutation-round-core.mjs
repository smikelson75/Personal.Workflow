// Pure parts of the mutation fix round: the `Mutation stopped:` lines of a mutation-run.mjs run, the record of the
// step, its unit suites, and its summary lines. Reads no argv, env, file, or network.
import { posix } from 'node:path';
import { foldPath, globRegex, scan } from './gate-core.mjs';
import { scoreText } from './mutation-score-core.mjs';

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

// The line of a mutation step that runs no gate script, from the value of the Gate's mutation line.
export function skippedLine(value) {
  if (value === 'none') return 'Mutation: none';
  if (value.startsWith('skipped - ')) return `Mutation: ${value}`;
  if (value.startsWith('unsupported for ')) return `Mutation: skipped - ${value}`;
  return 'Mutation: skipped - Mutation Config is none';
}

// The `Mutation:` line of a recorded step that ran the gate script. `files` is the number of mutated files.
export function mutationLine({ addon, files, killed, score, unproven }) {
  if (files === 0) return `Mutation: ${addon} - nothing to mutate`;
  const start = `Mutation: ${addon} - ${files} files`;
  if (score === null) return `${start}, nothing to score on changed lines`;
  return `${start}, ${killed} killed, ${unproven.length} unproven survivors, ${scoreText(score)}`;
}

// The summary lines of a recorded step. `log` and `waivers` are the run's log path and `Mutation waivers:` line, or
// null; `equivalents` are the newly confirmed `{ id, reason }`.
export function summaryLines(mutation, { log = null, waivers = null, equivalents = [] } = {}) {
  const lines = [mutationLine(mutation)];
  if (log !== null) lines.push(`Mutation log: ${log}`);
  if (waivers !== null) lines.push(waivers);
  if (mutation.targets !== null) {
    const { closed, targets } = mutation;
    lines.push(`Mutation fix round: closed ${closed} of ${targets} survivors, ${equivalents.length} equivalents`);
  }
  return [...lines, ...equivalents.map(({ id, reason }) => `Equivalent: ${id} - ${reason}`)];
}

// A reason is one line.
export const oneLine = (text) => text.replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run)).trim();

// The id and the text of an `<id>=<text>` value, or null when it has no id.
function idValue(value) {
  const eq = value.indexOf('=');
  return eq <= 0 ? null : { id: value.slice(0, eq), text: oneLine(value.slice(eq + 1)) };
}

function addConfirmed(options, value) {
  const claim = idValue(value);
  if (claim === null) return { problem: null };
  if (claim.text === '') return { problem: `no reason for ${claim.id}` };
  options.confirmed.push([claim.id, claim.text]);
  return null;
}

function addRejected(options, value) {
  const claim = idValue(value);
  const parts = claim?.text.split(/\s+\|\s+/) ?? [];
  if (parts.length !== 3 || parts.includes('')) return { problem: null };
  const [input, code, mutant] = parts;
  options.rejected.push({ id: claim.id, input, code, mutant });
  return null;
}

function addTakenBack(options, value) {
  const text = oneLine(value);
  if (!/^.+? - ./.test(text)) return { problem: null };
  options.tookBack.push(text);
  return null;
}

const VERDICT_OPTIONS = new Map([
  ['--confirmed', addConfirmed],
  ['--rejected', addRejected],
  ['--took-back', addTakenBack],
]);

// The options of `verdict` as { confirmed, rejected, tookBack }, or { problem }: a text, or null for a usage error.
export function parseVerdict(args) {
  const options = { confirmed: [], rejected: [], tookBack: [] };
  for (let i = 0; i < args.length; i += 2) {
    const add = VERDICT_OPTIONS.get(args[i]);
    if (add === undefined || args[i + 1] === undefined) return { problem: null };
    const problem = add(options, args[i + 1]);
    if (problem !== null) return problem;
  }
  const confirmed = new Set(options.confirmed.map(([id]) => id));
  return options.rejected.some(({ id }) => confirmed.has(id)) ? { problem: null } : options;
}

export const settleLine = ({ id, input, code, mutant }) =>
  `Settle: ${id} - input: ${input} - code: ${code}; mutant: ${mutant}`;

const SETTLE_WORDS = ['fixed', 'needs-test', 'dropped', 'open'];

// The `--result` options of `settle` as [{ id, word, reason }], or { problem }: a text, or null for a usage error.
export function parseSettle(args) {
  const results = [];
  for (let i = 0; i < args.length; i += 2) {
    const eq = args[i] === '--result' && args[i + 1] !== undefined ? args[i + 1].indexOf('=') : -1;
    if (eq <= 0) return { problem: null };
    const id = args[i + 1].slice(0, eq);
    const text = oneLine(args[i + 1].slice(eq + 1));
    const dash = text.indexOf(' - ');
    const word = dash === -1 ? text : text.slice(0, dash);
    const reason = dash === -1 ? '' : text.slice(dash + 3);
    if (!SETTLE_WORDS.includes(word)) return { problem: `${id} result is not one of ${SETTLE_WORDS.join(', ')}` };
    if (word === 'dropped' && reason === '') return { problem: `no reason for ${id}` };
    results.push({ id, word, reason });
  }
  return { results };
}

// The unproven survivors and the questions of a step after its settled claims. `claims` are the step's rejected
// claims; `fixed` and `dropped` settle every target a claim covers, `open` asks a question about the claim.
export function applySettle({ unproven, questions }, claims, results) {
  const byId = new Map(claims.map((claim) => [claim.id, claim]));
  const gone = new Set();
  const dropped = [];
  let asked = questions;
  for (const { id, word, reason } of results) {
    const claim = byId.get(id);
    if (word === 'fixed' || word === 'dropped') for (const target of claim.covers) gone.add(target);
    if (word === 'dropped') dropped.push({ id, reason });
    if (word === 'open') {
      const { path, line, input, code, mutant } = claim;
      asked = [...asked.filter((q) => q.id !== id), { id, path, line, input, code, mutant }];
    }
  }
  return { unproven: unproven.filter((id) => !gone.has(id)), questions: asked, dropped };
}

// The line of a rerun that did not complete, from the stdout of its mutation-run.mjs run.
export function rerunFailedLine(stdout) {
  const cause = stoppedLines(stdout)[0]?.slice(STOPPED_PREFIX.length) ?? 'no result';
  return `Mutation rerun failed: ${cause} - the round's tests were reverted`;
}

const bare = (path) => path.replace(/^\.\//, '').replace(/\/+$/, '');

// Whether `path` is one of the `oracles` paths or lies in one.
export function underOracle(path, oracles, ignoreCase) {
  const target = foldPath(bare(path), ignoreCase);
  return oracles.some((oracle) => {
    const root = foldPath(bare(oracle), ignoreCase);
    return target === root || target.startsWith(`${root}/`);
  });
}

// The `tests` that the entry of `unitSuites` holds, when it is a glob or a folder; else the entry itself.
function heldBy(entry, tests, ignoreCase) {
  const wanted = foldPath(entry.replace(/^\.\//, ''), ignoreCase);
  if (/[*?]/.test(wanted)) {
    const pattern = globRegex(wanted);
    return tests.filter((path) => pattern.test(foldPath(path, ignoreCase)));
  }
  const folder = `${bare(wanted)}/`;
  const inside = tests.filter((path) => foldPath(path, ignoreCase).startsWith(folder));
  return inside.length > 0 || entry.endsWith('/') ? inside : [entry];
}

// The entries of `unitSuites` that a fix round may edit: none holds a file of a path of `oracles`.
function editable(unitSuites, { oracles, tests, ignoreCase }) {
  const entries = unitSuites.flatMap((entry) => {
    if (underOracle(entry, oracles, ignoreCase)) return [];
    const held = heldBy(entry, tests, ignoreCase);
    const open = held.filter((path) => !underOracle(path, oracles, ignoreCase));
    return open.length === held.length ? [entry] : open;
  });
  return [...new Set(entries)];
}

// The first free path for a new unit suite of `phase`, with the extension of the `source` file. The suite goes under
// `unlocked/tests/unit` when `tests/unit` lies in an Oracle.
function newSuite({ tests, source, phase, oracles, ignoreCase }) {
  const taken = new Set(tests.map((path) => foldPath(path, ignoreCase)));
  const folder = underOracle('tests/unit', oracles, ignoreCase) ? 'unlocked/tests/unit' : 'tests/unit';
  const stem = `${folder}/${phase.toLowerCase()}-survivors`;
  const end = `.test${posix.extname(source)}`;
  let path = `${stem}${end}`;
  for (let n = 2; taken.has(foldPath(path, ignoreCase)); n += 1) path = `${stem}-${n}${end}`;
  return path;
}

// The unit suites of a fix round as { edit, create }: the entries it may edit, and, only when there is none, the path of
// the suite it creates, else null. `tests` are the files that exist, `source` is the first target's file.
export function roundSuites({ unitSuites, oracles, tests, source, phase, ignoreCase }) {
  const edit = editable(unitSuites, { oracles, tests, ignoreCase });
  return { edit, create: edit.length > 0 ? null : newSuite({ tests, source, phase, oracles, ignoreCase }) };
}

// `commands` without the word that names `path`, a new suite that was not created. `empty` is the runner's command with
// no suite: a command left like that is dropped, because the runner would discover its whole default suite.
export function withoutSuite(commands, path, empty) {
  const words = (command) => scan(command).map(({ raw }) => raw);
  const bareRunner = words(empty).join(' ');
  return commands.flatMap((command) => {
    const all = words(command);
    const kept = all.filter((word) => word.replace(/^['"]|['"]$/g, '') !== path);
    if (kept.length === all.length) return [command];
    const left = kept.join(' ');
    return left === bareRunner ? [] : [left];
  });
}

// The record after its mutation step ended with `mutation`. A step that ends covers every earlier Late Fix.
export function endedRecord(record, mutation) {
  const late = record.late ? { ...record.late, survivors: [], notMeasured: [] } : record.late;
  return { ...record, mutation: { ...mutation, state: 'ended' }, late };
}
