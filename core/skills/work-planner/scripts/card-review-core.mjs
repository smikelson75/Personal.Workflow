// Pure core of card-review: reads Card fields, validates a card-reviewer report, and merges saved state.
// It reads no file and runs no git; the shell hands it text and a `linesOf` callback.

const FIELDS = ['Goal', 'Scenarios', 'Restores', 'Files', 'Patterns', 'Decisions', 'Public functions', 'Do not'];
const FIELD_RE = FIELDS.join('|');

const trimEnd = (line) => line.replace(/\s+$/, '');

// The lines of one Card, from its `## <id> - ` heading to the next `## ` heading; null with no such Card.
export function cardLines(phaseText, id) {
  const lines = phaseText.split('\n').map((l) => l.replace(/\r$/, ''));
  const start = lines.findIndex((l) => l.startsWith(`## ${id} - `));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end);
}

// The checked fields of a Card as a map from field name to text; null with no such Card.
export function cardFields(phaseText, id) {
  const lines = cardLines(phaseText, id);
  if (lines === null) return null;
  const fields = Object.fromEntries(FIELDS.map((f) => [f, '']));
  let current = null;
  let buffer;
  const flush = () => {
    if (current !== null) fields[current] = buffer.map(trimEnd).join('\n');
  };
  for (const line of lines) {
    const head = /^- \*\*([^*]+):\*\*/.exec(line);
    if (head || line.startsWith('- **')) {
      flush();
      current = head && FIELDS.includes(head[1]) ? head[1] : null;
      buffer = [line];
    } else if (current !== null) buffer.push(line);
  }
  flush();
  return fields;
}

// The text that is hashed to tell whether a Card changed. A Card without `Public functions` leaves that name out, so
// the hash saved for it before the field existed still matches.
export function checkedText(fields) {
  const present = FIELDS.filter((f) => f !== 'Public functions' || fields[f]);
  return present.map((f) => `${f}\n${fields[f] ?? ''}`).join('\n');
}

// Every path in the code spans of Files, and the path before `:<line>` of each code span of Patterns.
export function namedPaths(fields) {
  const out = [];
  const add = (p) => {
    if (p && !out.includes(p)) out.push(p);
  };
  for (const m of fields.Files.matchAll(/`([^`]+)`/g)) add(m[1].trim());
  for (const m of fields.Patterns.matchAll(/`([^`]+)`/g)) {
    const span = m[1].trim();
    const at = /^(\S+?):\d/.exec(span);
    add(at ? at[1] : span.split(/\s/)[0]);
  }
  return out;
}

const normLine = (raw) => raw.replace(/^ +/, '').replace(/^- /, '');
const normPath = (p) => p.replaceAll('\\', '/');

// Every index where `marker` starts in `text`.
function* indexesOf(text, marker) {
  for (let i = text.indexOf(marker); i !== -1; i = text.indexOf(marker, i + 1)) yield i;
}

// Every way to read `<q2>" - <why>` with both parts filled.
function* tailSplits(tail) {
  for (const j of indexesOf(tail, '" - ')) {
    const q2 = tail.slice(0, j);
    const why = tail.slice(j + 4);
    if (q2 !== '' && why !== '') yield { q2, why };
  }
}

// Every way to split `rest` at `marker` into a filled first quote, the matched source, and the tail after it.
function* sourceSplits(rest, marker, sourceRe) {
  for (const i of indexesOf(rest, marker)) {
    const q1 = rest.slice(0, i);
    const after = rest.slice(i + marker.length);
    const m = sourceRe.exec(after);
    if (q1 !== '' && m) yield { q1, m, tail: after.slice(m[0].length) };
  }
}

const FAULT_SOURCES = { spec: /^([^"]+) line (\d+) "/, file: /^([^"\s]+):(\d+) "/ };

// Every way to read a Fault: line: { id, field, kind, source, n, path, q1, q2, why }.
function faultSplits(line) {
  const head = new RegExp(`^Fault: (S\\d{2,}) (${FIELD_RE}) - card: "`).exec(line);
  if (!head) return [];
  const rest = line.slice(head[0].length);
  const out = [];
  for (const [kind, sourceRe] of Object.entries(FAULT_SOURCES)) {
    for (const { q1, m, tail } of sourceSplits(rest, `" - ${kind}: `, sourceRe)) {
      for (const { q2, why } of tailSplits(tail)) {
        out.push({ id: head[1], field: head[2], kind, source: m[1], n: Number(m[2]), q1, q2, why });
      }
    }
  }
  return out;
}

function contradictionSplits(line) {
  const head = /^Contradiction: (S\d{2,}(?:, S\d{2,})*) - spec: line (\d+) "/.exec(line);
  if (!head) return [];
  const rest = line.slice(head[0].length);
  const out = [];
  for (const { q1, m, tail } of sourceSplits(rest, '" - spec: line ', /^(\d+) "/)) {
    for (const { q2, why } of tailSplits(tail)) {
      out.push({ ids: head[1], n1: Number(head[2]), q1, n2: Number(m[1]), q2, why });
    }
  }
  return out;
}

// The line number that holds the quote: the stated one when it does, else the first that does.
function fixNumber(lines, n, quote) {
  if (lines[n - 1]?.includes(quote)) return n;
  const at = lines.findIndex((l) => l.includes(quote));
  return at === -1 ? null : at + 1;
}

const byLongest = (a, b) => b.q1.length - a.q1.length || b.q2.length - a.q2.length;
const byShortest = (a, b) => a.q1.length - b.q1.length;

// Checks the quotes of one finding; returns { line } or { cause }.
function resolveFinding(splits, targets, build) {
  // targets(split) returns [{ quote, name, lines, n }] left to right; the quote numbers are fixed by build.
  const sorted = [...splits].sort(byLongest);
  for (const split of sorted) {
    const checks = targets(split);
    const numbers = checks.map((c) => (c.lines === null ? null : fixNumber(c.lines, c.n, c.quote)));
    if (numbers.every((n) => n !== null)) return { line: build(split, numbers) };
  }
  const first = [...splits].sort(byShortest)[0];
  const checks = targets(first);
  const bad = checks.find((c) => c.lines === null || !c.lines.some((l) => l.includes(c.quote)));
  return { cause: `quote not in ${bad.name}: "${bad.quote}"` };
}

// Why the Checked: line does not cover every ID; null when it does.
function checkedCause(lines, ids) {
  const checked = lines.find((l) => l.startsWith('Checked:'));
  if (checked === undefined) return 'no Checked: line';
  const named = checked.slice('Checked:'.length).split(/[,\s]/);
  const missing = ids.find((id) => !named.includes(id));
  return missing === undefined ? null : `Checked: does not name ${missing}`;
}

// Reads one Fault: line; returns { line }, { ignored }, or { cause }.
function readFault(line, { ids, get, specPath }) {
  const who = /^Fault: (S\d{2,}) /.exec(line);
  if (who && !ids.includes(who[1])) return { ignored: `Ignored: ${who[1]} was not given` };
  const splits = faultSplits(line);
  if (splits.length === 0) return { cause: `cannot read "${line}"` };
  return resolveFinding(
    splits,
    (s) => [
      { quote: s.q1, name: s.id, lines: get({ card: s.id }), n: Infinity },
      s.kind === 'spec'
        ? { quote: s.q2, name: specPath, lines: get({ spec: true }), n: s.n }
        : { quote: s.q2, name: normPath(s.source), lines: get({ path: normPath(s.source) }), n: s.n },
    ],
    (s, [, n]) =>
      s.kind === 'spec'
        ? `Fault: ${s.id} ${s.field} - card: "${s.q1}" - spec: ${s.source} line ${n} "${s.q2}" - ${s.why}`
        : `Fault: ${s.id} ${s.field} - card: "${s.q1}" - file: ${s.source}:${n} "${s.q2}" - ${s.why}`,
  );
}

// Reads one Contradiction: line; returns { line }, { ignored }, or { cause }.
function readContradiction(line, { ids, get, specPath }) {
  const splits = contradictionSplits(line);
  if (splits.length === 0) return { cause: `cannot read "${line}"` };
  const list = splits[0].ids.split(', ');
  if (!list.some((id) => ids.includes(id))) return { ignored: `Ignored: ${list.join(', ')} was not given` };
  const specLines = () => get({ spec: true });
  return resolveFinding(
    splits,
    (s) => [
      { quote: s.q1, name: specPath, lines: specLines(), n: s.n1 },
      { quote: s.q2, name: specPath, lines: specLines(), n: s.n2 },
    ],
    (s, [a, b]) => `Contradiction: ${s.ids} - spec: line ${a} "${s.q1}" - spec: line ${b} "${s.q2}" - ${s.why}`,
  );
}

const FINDING_READERS = [
  ['Fault:', readFault],
  ['Contradiction:', readContradiction],
];

// Reads a card-reviewer report: { ok: true, findings, ignored } or { ok: false, cause }.
export function readReport(reportText, { ids, linesOf, specPath = 'the spec' }) {
  const lines = reportText.split('\n').map((l) => normLine(l.replace(/\r$/, '')));
  const uncovered = checkedCause(lines, ids);
  if (uncovered !== null) return { ok: false, cause: uncovered };
  const findings = [];
  const ignored = [];
  const cache = new Map();
  const get = (source) => {
    const key = JSON.stringify(source);
    if (!cache.has(key)) cache.set(key, linesOf(source));
    return cache.get(key);
  };
  for (const line of lines) {
    const reader = FINDING_READERS.find(([prefix]) => line.startsWith(prefix));
    if (!reader) continue;
    const result = reader[1](line, { ids, get, specPath });
    if (result.cause) return { ok: false, cause: result.cause };
    if (result.ignored) ignored.push(result.ignored);
    else findings.push(result.line);
  }
  const none = lines.some((l) => l.startsWith('Faults: none'));
  if (findings.length === 0 && ignored.length === 0 && !none)
    return { ok: false, cause: 'no finding and no Faults: none' };
  return { ok: true, findings, ignored };
}

// The Card IDs a finding line names.
function namedIds(line) {
  const m = /^(?:Fault: (S\d{2,})|Contradiction: (S\d{2,}(?:, S\d{2,})*)) /.exec(line);
  if (!m) return [];
  return m[1] ? [m[1]] : m[2].split(', ');
}

const emptyState = () => ({ version: 1, cards: {}, findings: [] });

// Merges a usable report into the saved state: update is { ids, cards, findings }.
export function mergeState(state, update) {
  const keep = state.findings.filter((line) => {
    const named = namedIds(line);
    return !(named.length > 0 && named.every((id) => update.ids.includes(id)));
  });
  return {
    version: 1,
    cards: { ...state.cards, ...update.cards },
    findings: [...keep, ...update.findings],
  };
}

// Reads the saved state; missing, unreadable, or another version reads as empty.
export function readState(text) {
  try {
    const data = JSON.parse(text);
    if (data && data.version === 1 && data.cards && typeof data.cards === 'object' && Array.isArray(data.findings)) {
      return { version: 1, cards: data.cards, findings: data.findings };
    }
  } catch {
    // fall through to empty
  }
  return emptyState();
}

// The IDs of the `planned` rows of the `## <phase> slices` table, in table order; null with no such table.
export function plannedCards(planText, phase) {
  const lines = planText.split('\n').map((l) => l.replace(/\r$/, ''));
  const start = lines.findIndex((l) => l.trim() === `## ${phase} slices`);
  if (start === -1) return null;
  const ids = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break;
    const m = /^\|\s*(S\d+)\s*\|.*\|\s*planned\s*\|\s*$/.exec(line);
    if (m) ids.push(m[1]);
  }
  return ids;
}

// True when the Card has no saved entry or its text, spec, files, or set of named paths differs from now.
export function isDue(saved, now) {
  if (!saved || typeof saved !== 'object') return true;
  if (saved.text !== now.text || saved.spec !== now.spec) return true;
  const was = saved.files && typeof saved.files === 'object' ? saved.files : {};
  const nowKeys = Object.keys(now.files);
  if (Object.keys(was).length !== nowKeys.length) return true;
  return nowKeys.some((k) => !Object.hasOwn(was, k) || was[k] !== now.files[k]);
}

const header = (phaseText) => {
  const lines = phaseText.split('\n').map((l) => l.replace(/\r$/, ''));
  const end = lines.findIndex((l) => l.startsWith('## '));
  return end === -1 ? lines : lines.slice(0, end);
};

// The sub-bullets that follow header line `at`.
function subBullets(lines, at) {
  const subs = [];
  for (const line of lines.slice(at + 1)) {
    if (!line.startsWith('  - ')) break;
    subs.push(line.slice(4));
  }
  return subs;
}

// The header line `- **<label>:**` and the text of its sub-bullets; null with no such line.
export function headerLine(phaseText, label) {
  const lines = header(phaseText);
  const at = lines.findIndex((l) => l.startsWith(`- **${label}:**`));
  return at === -1 ? null : { line: lines[at], subs: subBullets(lines, at) };
}

// The `Card Check` line of the phase header and the text of its sub-bullets; null with no such line.
export function headerCheck(phaseText) {
  return headerLine(phaseText, 'Card Check');
}

// Every Card ID that Card `id` depends on, directly or through other Cards.
export function allDepends(cards, id) {
  const seen = new Set();
  const visit = (from) => {
    for (const next of cards.find((card) => card.id === from)?.depends ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      visit(next);
    }
  };
  visit(id);
  return [...seen];
}

const SWEEP_LABELS = ['Locked tests', 'Sibling rules', 'Path case'];
// True when the Card's line for the field `name` holds exactly `value`.
const fieldIs = (lines, name, value) => {
  const label = `- **${name}:**`;
  return lines.some((l) => l.startsWith(label) && l.slice(label.length).trim() === value);
};

// The problem of the sub-bullet labels when one is unknown, repeated, or out of order.
function orderProblems(parsed) {
  const order = parsed.map((p) => SWEEP_LABELS.indexOf(p.label));
  if (!order.includes(-1) && !order.some((o, i) => o <= order[i - 1])) return [];
  return ['Planning sweeps: sub-bullets must be Locked tests, Sibling rules, Path case'];
}

const unreadable = (label, hit) => [`Planning sweeps: cannot read ${label}: ${hit}`];

const missingCard = (phaseText, id) => (cardLines(phaseText, id) === null ? [`Planning sweeps: no Card ${id}`] : []);

function lockedTestProblems(phaseText, hit) {
  const m = /^\[([^\]\s]+)\] (\S+) - (?:owned by (\S+)|(S\d{2,}))$/.exec(hit);
  if (!m) return unreadable('Locked tests', hit);
  const id = m[4];
  if (!id) return [];
  const missing = missingCard(phaseText, id);
  if (missing.length > 0) return missing;
  const card = cardLines(phaseText, id);
  const isFix = fieldIs(card, 'Kind', 'test-fix') && fieldIs(card, 'Scope', 'assertion');
  return isFix ? [] : [`Planning sweeps: ${id} is not a test-fix Card with Scope: assertion`];
}

function siblingRuleProblems(phaseText, hit) {
  const m = /^(\S+?):(\d+) - (S\d{2,})$/.exec(hit);
  if (!m) return unreadable('Sibling rules', hit);
  const missing = missingCard(phaseText, m[3]);
  if (missing.length > 0) return missing;
  const listed = [...cardFields(phaseText, m[3]).Files.matchAll(/`([^`]+)`/g)].map((x) => normPath(x[1].trim()));
  return listed.includes(normPath(m[1])) ? [] : [`Planning sweeps: ${m[3]} does not list ${m[1]} in Files`];
}

const pathCaseProblems = (phaseText, hit) =>
  /^S\d{2,}$/.test(hit) ? missingCard(phaseText, hit) : unreadable('Path case', hit);

const HIT_CHECKS = {
  'Locked tests': lockedTestProblems,
  'Sibling rules': siblingRuleProblems,
  'Path case': pathCaseProblems,
};

// The problems of the sub-bullet of one sweep label.
function labelProblems(phaseText, label, parsed) {
  const sub = parsed.find((p) => p.label === label);
  if (!sub || sub.value === '') return [`Planning sweeps: ${label}: is missing or empty`];
  if (sub.value === 'none' || /^not applicable - \S/.test(sub.value)) return [];
  return sub.value.split('; ').flatMap((hit) => HIT_CHECKS[label](phaseText, hit));
}

// The problems of the `Planning sweeps` line, one text per problem; [] when whole.
export function sweepProblems(phaseText) {
  const lines = header(phaseText);
  const at = lines.findIndex((l) => l.startsWith('- **Planning sweeps:**'));
  const subs = at === -1 ? [] : subBullets(lines, at);
  const parsed = subs.map((s) => {
    const m = /^([^:]+):(.*)$/.exec(s);
    return m ? { label: m[1].trim(), value: m[2].trim() } : { label: s, value: '' };
  });
  return [...orderProblems(parsed), ...SWEEP_LABELS.flatMap((label) => labelProblems(phaseText, label, parsed))];
}

// Gives each fix text of each Card the first untaken entry that it names, in table order; `entry` is null with none.
function takeEntries(entries, cards) {
  const left = new Set(entries);
  const named = cards.map((card) => ({
    card,
    fixes: card.fixes.map((text) => {
      const names = (e) => text === e.key || text.startsWith(`${e.key} - `);
      const entry = [...left].find(names) ?? null;
      left.delete(entry);
      return { text, entry };
    }),
  }));
  return { left: [...left], named };
}

function oldLintLine(entries, named) {
  const label = '- **Old lint errors:**';
  if (entries.length === 0) return `${label} none`;
  const inCards = [];
  const cleanups = [];
  for (const { card, fixes } of named) {
    const taken = fixes.filter((f) => f.entry !== null);
    if (taken.length === 0) continue;
    if (card.cleanup) cleanups.push(`${card.id} (${taken[0].entry.path}, ${taken.length})`);
    else inCards.push(`${card.id} (${taken.length})`);
  }
  const list = (items) => items.join(', ') || 'none';
  const files = new Set(entries.map((e) => e.path)).size;
  return `${label} ${entries.length} in ${files} files; in Cards: ${list(inCards)}; cleanup Cards: ${list(cleanups)}`;
}

// The problems of the old lint errors: unnamed and wrongly named ones, missing cleanup dependencies, and the header
// line. `entries` are `{ key, path }`; `cards` are `{ id, paths, fixes, cleanup, depends }` in table order.
export function oldLintProblems(phaseText, { entries, cards }) {
  const { left, named } = takeEntries(entries, cards);
  const problems = left.map((e) => `Old lint errors: ${e.key} is in no Card's Old lint fixes`);
  for (const { card, fixes } of named) {
    for (const { text, entry } of fixes) {
      if (entry === null) {
        problems.push(
          `Old lint errors: ${card.id} names ${text.split(' - ')[0]}, which the lint check does not report`,
        );
      } else if (!card.paths.includes(entry.path)) {
        problems.push(`Old lint errors: ${card.id} names ${entry.key} but does not edit ${entry.path}`);
      }
    }
  }
  for (const cleanup of cards.filter((c) => c.cleanup)) {
    for (const card of cards.filter((c) => !c.cleanup && !c.depends.includes(cleanup.id))) {
      const path = card.paths.find((p) => cleanup.paths.includes(p));
      if (path !== undefined)
        problems.push(`Old lint errors: ${card.id} edits ${path} and must depend on ${cleanup.id}`);
    }
  }
  const line = oldLintLine(entries, named);
  const found = header(phaseText).find((l) => l.startsWith('- **Old lint errors:**'));
  if (found === undefined || trimEnd(found) !== line) problems.push(`Old lint errors: header line must be "${line}"`);
  return problems;
}

const IDS = 'S\\d{2,}(?:, S\\d{2,})*';
const CHECK_RE = new RegExp(
  `^- \\*\\*Card Check:\\*\\* (\\d+) Cards checked \\((${IDS})\\); (\\d+) faults fixed \\((none|${IDS})\\); (\\d+) unresolved$`,
);

// The problems of a readable `Card Check` match against the presented Cards and its sub-bullets.
function countProblems(m, subs, presented) {
  const problems = [];
  const listed = m[2].split(', ');
  const same =
    listed.length === presented.length &&
    presented.every((id) => listed.includes(id)) &&
    new Set(listed).size === listed.length;
  if (!same || Number(m[1]) !== listed.length)
    problems.push(`Card Check: Cards checked must be ${presented.join(', ')}`);
  if ((Number(m[3]) === 0) !== (m[4] === 'none'))
    problems.push('Card Check: 0 faults fixed goes with (none) and only with it');
  if (Number(m[5]) !== subs.length) problems.push(`Card Check: ${m[5]} unresolved but ${subs.length} sub-bullets`);
  return problems;
}

// The problems of the `Card Check` line and its sub-bullets.
function lineProblems(phaseText, { presented, lineAt }) {
  const lines = header(phaseText);
  const at = lines.findIndex((l) => l.startsWith('- **Card Check:**'));
  if (at === -1) return ['Card Check: line is missing'];
  const m = CHECK_RE.exec(lines[at]);
  if (!m) return ['Card Check: cannot read the line'];
  const subs = subBullets(lines, at);
  return [...countProblems(m, subs, presented), ...subs.flatMap((sub) => subProblems(sub, lineAt))];
}

// The problems of the `Card Check` line, its sub-bullets, and the unchecked Cards; [] when whole.
export function checkProblems(phaseText, { presented, unchecked, lineAt }) {
  return [
    ...lineProblems(phaseText, { presented, lineAt }),
    ...unchecked.map((id) => `Card Check: ${id} has no saved check of its current text`),
  ];
}

// The two `<path>:<line> "<quote>"` sides of a contradiction, from the first ` vs ` that reads; null with none.
function quoteSides(rest) {
  for (const i of indexesOf(rest, '" vs ')) {
    const a = /^(\S+?):(\d+) "(.+)$/.exec(rest.slice(0, i));
    const b = /^(\S+?):(\d+) "(.+)$/.exec(rest.slice(i + 5));
    const bq = b && b[3].endsWith('"') ? b[3].slice(0, -1) : null;
    if (!a || !b || bq === null || bq === '') continue;
    return [
      [a[1], a[2], a[3]],
      [b[1], b[2], bq],
    ];
  }
  return null;
}

function subProblems(sub, lineAt) {
  if (new RegExp(`^S\\d{2,}: disputed - \\S`).test(sub)) return [];
  const head = new RegExp(`^${IDS}: contradiction - `).exec(sub);
  const sides = head && quoteSides(sub.slice(head[0].length));
  if (!sides) return [`Card Check: cannot read sub-bullet ${sub}`];
  return sides
    .filter(([p, n, q]) => !(lineAt(p, Number(n)) ?? '').includes(q))
    .map(([p, n]) => `Card Check: quote not at ${p}:${n}`);
}
