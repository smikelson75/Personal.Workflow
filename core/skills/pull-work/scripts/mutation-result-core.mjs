// Pure decisions about one gate result and its Waivers; reads no argv, env, file, or network.

export const WAIVER_FILE = '.workflow/mutation-waivers.json';

// Returns the breach detail for survivors with no diff or an empty unitSuites, else null.
function resultBreach({ survivors, unitSuites }) {
  for (const survivor of survivors) {
    if (typeof survivor?.diff !== 'string' || survivor.diff === '') {
      return `survivor ${survivor?.id} has no diff`;
    }
  }
  if (survivors.length > 0 && unitSuites.length === 0) return 'unitSuites is empty with survivors';
  return null;
}

const WAIVER_KEYS = ['file', 'mutator', 'source', 'diff', 'occurrences', 'reason', 'approvedBy'];
const APPROVERS = ['mutation-reviewer', 'developer'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isLineList = (value) => Array.isArray(value) && value.every((n) => Number.isInteger(n) && n >= 1);

// Returns the breach detail of a result's optional killedLines, else null; `files` and `counts` must be valid.
function killedLinesBreach({ files, counts, killedLines }) {
  if (killedLines === undefined) return null;
  const valid =
    isObject(killedLines) &&
    Object.entries(killedLines).every(([file, lines]) => files.includes(file) && isLineList(lines)) &&
    Object.values(killedLines).flat().length === counts.killed + (counts.timeout ?? 0);
  return valid ? null : 'result field killedLines is invalid';
}

function isRepoRelative(path) {
  if (typeof path !== 'string' || path.includes('\\') || /^[A-Za-z]:/.test(path)) return false;
  // An empty path or a leading slash gives an empty segment.
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function occurrencesBreach(value) {
  if (!Array.isArray(value) || value.length === 0 || !value.every((n) => Number.isInteger(n) && n >= 1)) {
    return 'is not a non-empty array of integers >= 1';
  }
  return value.every((n, i) => i === 0 || n > value[i - 1]) ? null : 'is not ascending';
}

function fieldBreach(key, value) {
  if (key === 'file') return isRepoRelative(value) ? null : 'is not a repo-relative path';
  if (key === 'occurrences') return occurrencesBreach(value);
  if (key === 'approvedBy') return APPROVERS.includes(value) ? null : 'is not mutation-reviewer or developer';
  if (typeof value !== 'string' || value === '') return 'is not a non-empty string';
  if (key === 'source' && value.includes('\n')) return 'holds a line break';
  if (key === 'reason' && /[\r\n]/.test(value)) return 'holds a line break';
  return null;
}

// Returns the first broken rule of one Waiver, without its `waivers[<i>]` prefix, else null.
function waiverBreach(waiver) {
  if (!isObject(waiver)) return ' is not an object';
  const unknown = Object.keys(waiver).find((key) => !WAIVER_KEYS.includes(key));
  if (unknown !== undefined) return ` has unknown key "${unknown}"`;
  const missing = WAIVER_KEYS.find((key) => !Object.hasOwn(waiver, key));
  if (missing !== undefined) return `.${missing} is missing`;
  for (const key of WAIVER_KEYS) {
    const detail = fieldBreach(key, waiver[key]);
    if (detail !== null) return `.${key} ${detail}`;
  }
  return null;
}

export function waiverKey({ file, mutator, source, diff }) {
  return JSON.stringify([file, mutator, source, diff]);
}

// Returns the breach detail of a parsed Waiver File, else null.
function waiverFileBreach(data) {
  if (!isObject(data)) return 'not one JSON object';
  const unknown = Object.keys(data).find((key) => key !== 'waivers');
  if (unknown !== undefined) return `unknown key "${unknown}"`;
  if (!Object.hasOwn(data, 'waivers')) return 'waivers is missing';
  if (!Array.isArray(data.waivers)) return 'waivers is not an array';
  for (const [i, waiver] of data.waivers.entries()) {
    const detail = waiverBreach(waiver);
    if (detail !== null) return `waivers[${i}]${detail}`;
  }
  const seen = new Map();
  for (const [j, waiver] of data.waivers.entries()) {
    const key = waiverKey(waiver);
    if (seen.has(key)) return `waivers[${j}] has the same key as waivers[${seen.get(key)}]`;
    seen.set(key, j);
  }
  return null;
}

// The Waivers of the Waiver File's text, null when there is no file, as { waivers } or { breach: <detail> }.
export function parseWaivers(text) {
  if (text === null) return { waivers: [] };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { breach: 'not one JSON object' };
  }
  const breach = waiverFileBreach(data);
  return breach === null ? { waivers: data.waivers } : { breach };
}

// The Waiver that would cover one survivor: its line's text and which copy of that text it is; null when none can.
export function survivorWaiver({ file, line, mutator, diff }, lines) {
  if (lines === null || !Number.isInteger(line) || line < 1 || line > lines.length) return null;
  const source = lines[line - 1];
  const occurrence = lines.slice(0, line).filter((text) => text === source).length;
  const waiver = { file, mutator, source, diff, occurrences: [occurrence] };
  return waiverBreach({ ...waiver, reason: 'x', approvedBy: 'developer' }) === null ? waiver : null;
}

// Splits survivors into { open, waived }, both in input order; linesOf(file) gives a file's lines or null.
export function splitWaived(survivors, waivers, linesOf) {
  const covered = new Map(waivers.map((waiver) => [waiverKey(waiver), waiver.occurrences]));
  const open = [];
  const waived = [];
  for (const survivor of survivors) {
    const own = survivorWaiver(survivor, linesOf(survivor.file));
    const isWaived = own !== null && (covered.get(waiverKey(own))?.includes(own.occurrences[0]) ?? false);
    (isWaived ? waived : open).push(survivor);
  }
  return { open, waived };
}

function inCodeUnitOrder(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// Merges `added` into `existing` by key, then prunes occurrences the source lines no longer hold; sorted.
export function mergeWaivers(existing, added, linesOf) {
  const byKey = new Map(existing.map((waiver) => [waiverKey(waiver), waiver]));
  for (const waiver of added) {
    const key = waiverKey(waiver);
    const union = new Set([...(byKey.get(key)?.occurrences ?? []), ...waiver.occurrences]);
    byKey.set(key, { ...waiver, occurrences: [...union].sort((a, b) => a - b) });
  }
  const kept = [];
  for (const waiver of byKey.values()) {
    const lines = linesOf(waiver.file);
    if (lines === null) continue;
    const copies = lines.filter((text) => text === waiver.source).length;
    const occurrences = waiver.occurrences.filter((n) => n <= copies);
    if (occurrences.length > 0) kept.push({ ...waiver, occurrences });
  }
  return kept.sort(
    (a, b) =>
      inCodeUnitOrder(a.file, b.file) ||
      inCodeUnitOrder(a.mutator, b.mutator) ||
      inCodeUnitOrder(a.source, b.source) ||
      inCodeUnitOrder(a.diff, b.diff),
  );
}

// The Waiver File's text: each Waiver with its keys in WAIVER_KEYS order.
export function waiverFileText(waivers) {
  const ordered = waivers.map((waiver) => Object.fromEntries(WAIVER_KEYS.map((key) => [key, waiver[key]])));
  return `${JSON.stringify({ waivers: ordered }, null, 2)}\n`;
}

export function waiversLine(persisted, matched, added) {
  return `Mutation waivers: ${persisted} persisted, ${matched} matched this run, ${added} new`;
}

// The lines naming paths a gate run changed, in ascending order; [] when there are none.
function changedLines(paths, slug) {
  if (paths.length === 0) return [];
  return [
    ...[...paths].sort().map((path) => `Changed during the mutation run: ${path}`),
    `If another session made these changes, commit or move them, then rerun /pull-work ${slug}.`,
  ];
}

function malformedStop(detail, slug) {
  const lines = [
    `Mutation stopped: Waiver File is malformed - ${detail}`,
    `Continue: repair ${WAIVER_FILE} by hand or restore it from git, then rerun /pull-work ${slug}.`,
  ];
  return { code: 1, lines, facts: null };
}

function breachStop(detail, { addon, slug, logExists }, { log, added }) {
  const lines = [`Mutation stopped: gate script broke the Mutation Contract - ${detail}`];
  if (typeof log === 'string' && logExists(log)) lines.push(`Log: ${log}`);
  lines.push(...changedLines(added, slug));
  lines.push(`Continue: run /${addon} in a fresh Conversation.`);
  return { code: 1, lines, facts: null };
}

const isStrings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');

// Returns the name of the first invalid result field, or null.
function badField(result) {
  if (!isStrings(result.files)) return 'files';
  if (!isStrings(result.unitSuites)) return 'unitSuites';
  const c = result.counts;
  if (c === null || typeof c !== 'object' || Array.isArray(c)) return 'counts';
  if (!Number.isInteger(c.killed)) return 'counts.killed';
  if (!Number.isInteger(c.survived)) return 'counts.survived';
  if (!Array.isArray(result.survivors)) return 'survivors';
  if (!(result.cause === null || (typeof result.cause === 'string' && result.cause !== ''))) return 'cause';
  if (!(result.log === undefined || result.log === null || typeof result.log === 'string')) return 'log';
  return null;
}

// The one JSON object line of the gate script's stdout as { line, result }, or null.
function parseOutput(stdout) {
  const outLines = stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (outLines.length !== 1) return null;
  try {
    const result = JSON.parse(outLines[0]);
    if (result === null || typeof result !== 'object' || Array.isArray(result)) return null;
    return { line: outLines[0], result };
  } catch {
    return null;
  }
}

// The breach detail of a result with valid fields against the exit code, else null.
function exitBreach(status, result, logExists) {
  if (status === 0 && result.survivors.length > 0) return 'exit 0 with survivors';
  if (status === 2 && result.survivors.length === 0) return 'exit 2 with no survivors';
  if (status === 1 && result.cause === null) return 'exit 1 with no cause';
  const detail = resultBreach(result);
  if (detail !== null) return detail;
  if (typeof result.log === 'string' && !logExists(result.log)) return `log ${result.log} does not exist`;
  return null;
}

// The exit code and lines of a result that broke no contract rule.
function gateLines(addon, { status, line, result }, { open, waived }, persisted) {
  if (status === 1) {
    const lines = [`Mutation stopped: ${result.cause}`];
    if (typeof result.log === 'string') lines.push(`Log: ${result.log}`);
    lines.push(`Continue: run /${addon} in a fresh Conversation.`);
    return { code: 1, lines };
  }
  let matched = 0;
  if (status === 2) {
    if (waived.length === 0) return { code: 2, lines: [`Mutation result: ${line}`] };
    if (open.length > 0) {
      const rest = JSON.stringify({ ...result, survivors: open });
      return { code: 2, lines: [`Mutation result: ${rest}`, `Waived: ${waived.length}`] };
    }
    matched = waived.length;
  }

  const lines = passLines(addon, result);
  if (persisted > 0) lines.push(waiversLine(persisted, matched, 0));
  return { code: 0, lines };
}

function passLines(addon, result) {
  const files = result.files;
  if (files.length === 0) return [`Mutation: ${addon} - nothing to mutate`];
  const c = result.counts ?? {};
  const [killed, timeout, survived, noCoverage] = [c.killed, c.timeout, c.survived, c.noCoverage].map((n) => n ?? 0);
  const denom = killed + timeout + survived + noCoverage;
  const score = denom === 0 ? '100.0' : (((killed + timeout) / denom) * 100).toFixed(1);
  const lines = [
    `Mutation: ${addon} - ${files.length} files, ${killed} killed, ${survived} survived, ${noCoverage} no coverage, score ${score}%`,
  ];
  if (result.log) lines.push(`Mutation log: ${result.log}`);
  return lines;
}

// Decides one gate run as { code, lines, facts }: the exit code and stdout lines, and { status, result, waived } of a
// result that breaks no contract rule, else null. `waivers` is what parseWaivers returns; runGate() returns
// { status, stdout, added } and is not called when the Waiver File is malformed.
export function gateStep({ addon, slug, waivers, linesOf, logExists }, runGate) {
  if (waivers.breach !== undefined) return malformedStop(waivers.breach, slug);
  const { status, stdout, added } = runGate();

  let log = null;
  const breach = (detail) => breachStop(detail, { addon, slug, logExists }, { log, added });
  if (status !== 0 && status !== 1 && status !== 2) return breach(`exit code ${status}`);
  const output = parseOutput(stdout);
  if (output === null) return breach('stdout is not one JSON line');
  const { line, result } = output;
  log = result.log;
  const bad = badField(result);
  if (bad !== null) return breach(`result field ${bad} is invalid`);
  const detail = killedLinesBreach(result) ?? exitBreach(status, result, logExists);
  if (detail !== null) return breach(detail);
  if (added.length > 0) return breach('run changed the working tree');

  const split = splitWaived(result.survivors, waivers.waivers, linesOf);
  const waived = split.waived.map((survivor) => survivor.id);
  const { code, lines } = gateLines(addon, { status, line, result }, split, waivers.waivers.length);
  return { code, lines, facts: { status, result, waived } };
}
