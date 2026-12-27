// preToolUse hook: denies file edits to locked acceptance tests outside the
// workflow modes allowed to change them (Fixture Repair and Phase Review),
// and denies the engineers' shell calls that wait or copy the repository.
// Any internal error allows the call: command preToolUse hooks fail closed,
// and a broken guard must not block every edit.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const PHASE_REVIEW = /^phase review\b/;
const FIXTURE_REPAIR = /^fixture repair (S\d+)/;
const EDIT_TOOL = /edit|create|write|patch|replace|insert/i;

function allow() {
  process.stdout.write('{}');
  process.exit(0);
}

function targetPaths(toolArgs) {
  const paths = [];
  const visit = (value, key) => {
    if (typeof value === 'string') {
      if (/^(path|filePath|file_path|notebook_path)$/.test(key ?? '')) paths.push(value);
      if (key === 'input') {
        for (const m of value.matchAll(/^\*\*\* (?:(?:Update|Delete|Add) File|Move to): ([^\n]+)/gm))
          paths.push(m[1].trim());
      }
    } else if (Array.isArray(value)) {
      value.forEach((v) => visit(v));
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) visit(v, k);
    }
  };
  visit(toolArgs);
  return paths;
}

function git(root, args) {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function isTrackedAt(root, ref, rel) {
  try {
    execFileSync('git', ['-C', root, 'cat-file', '-e', `${ref}:${rel}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// Code spans per CommonMark: a run of N backticks closes only on a run of exactly N (ADR 0006).
// Copy of gate-core.mjs codeSpans; this hook imports only Node built-ins.
function codeSpans(text) {
  const runs = [...text.matchAll(/`+/g)];
  const spans = [];
  for (let open = 0; open < runs.length; open += 1) {
    const [fence] = runs[open];
    const close = runs.findIndex(([run], index) => index > open && run.length === fence.length);
    if (close === -1) continue;
    const content = text.slice(runs[open].index + fence.length, runs[close].index);
    const padded = content.startsWith(' ') && content.endsWith(' ') && /[^ ]/.test(content);
    spans.push(padded ? content.slice(1, -1) : content);
    open = close;
  }
  return spans;
}

function backticked(text) {
  return codeSpans(text).map((span) => span.replace(/\/+$/, ''));
}

// Paths the card being repaired may change, read from the newest phase file.
function repairPaths(planDir, cardId) {
  const phases = readdirSync(planDir)
    .filter((n) => /^phase-\d+\.md$/.test(n))
    .sort();
  if (phases.length === 0) return [];
  const text = readFileSync(join(planDir, phases[phases.length - 1]), 'utf8');
  const card = text.split(/(?<![^\n])(?=## S\d+ )/).find((c) => c.startsWith(`## ${cardId} `));
  const line = card?.match(/^- \*\*Acceptance tests:\*\* ([^\n]*)/m)?.[1];
  return line ? backticked(line) : [];
}

const under = (rel, roots) => roots.some((o) => rel === o || rel.startsWith(`${o}/`));

function isDirectory(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// Repository containing abs, found from its nearest existing ancestor folder.
// Null means the path is outside any repository.
function repoRootOf(abs) {
  let dir = abs;
  while (!isDirectory(dir)) {
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  try {
    return git(dir, ['rev-parse', '--show-toplevel']);
  } catch {
    return null;
  }
}

// abs with its existing part spelled as on disk; segments below the nearest
// existing ancestor keep the spelling they were given.
function onDiskSpelling(abs) {
  let existing = abs;
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return abs;
    existing = parent;
  }
  try {
    return join(realpathSync.native(existing), relative(existing, abs));
  } catch {
    return abs;
  }
}

function readLocks(root) {
  const plansDir = join(root, '.workflow', 'plans');
  if (!existsSync(plansDir)) return [];
  const locks = [];
  for (const slug of readdirSync(plansDir)) {
    const planPath = join(plansDir, slug, 'plan.md');
    if (!existsSync(planPath)) continue;
    const plan = readFileSync(planPath, 'utf8');
    const ref = plan.match(/^- Tests locked: `([0-9a-f]{7,40})`/m)?.[1];
    const next = plan.match(/^- Next: ([^\n]*)/m)?.[1] ?? '';
    const oracle = backticked(plan.match(/^- Oracle: ([^\n]*)/m)?.[1] ?? '');
    if (!ref || oracle.length === 0 || PHASE_REVIEW.test(next)) continue;
    const repair = next.match(FIXTURE_REPAIR)?.[1];
    const allowed = repair ? repairPaths(join(plansDir, slug), repair) : [];
    locks.push({ slug, ref, oracle, allowed, repair });
  }
  return locks;
}

const locksByRoot = new Map();
function locksFor(root) {
  if (!locksByRoot.has(root)) locksByRoot.set(root, readLocks(root));
  return locksByRoot.get(root);
}

const WAIVER_FILE = '.workflow/mutation-waivers.json';

function denyWith(reason) {
  process.stdout.write(
    JSON.stringify({
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
}

function deny(rel, slug, ref, repair) {
  const scope = repair
    ? `Fixture Repair ${repair} may change only its own Acceptance tests.`
    : 'Only Fixture Repair or Phase Review may change it.';
  denyWith(
    `${rel} is a locked acceptance test (plan ${slug}, Tests locked ${ref}). ` +
      `${scope} Stop and report instead of editing it.`,
  );
}

const ENGINEERS = new Set(['senior-engineer', 'junior-engineer']);
const SHELL_TOOL = /^(?:bash|powershell)$/i;
const WAIT_ADVICE =
  'Run the command with a timeout above its expected length, ' +
  "or start it in the background and wait for the Harness's completion notice.";
const COPY_ADVICE =
  'Do not compare with a copy of the repository: ' +
  "run only the tests of the Card's Done when, and name other tests at risk in your report.";
const DENIED_WORDS = new Map([
  ['sleep', 'sleep'],
  ['sleep.exe', 'sleep'],
  ['start-sleep', 'Start-Sleep'],
]);
const COPY_COMMANDS = new Set(['archive', 'clone']);
// Lower case, so -c also stands for -C.
const GIT_VALUE_OPTIONS = new Set([
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--super-prefix',
  '--config-env',
  '--attr-source',
]);

// Sticky patterns, each tried at one position of the text.
const HERE_STRING = /@(["'])(?=[ \t\r]*(?:\n|$))/y;
const HERE_DOCUMENT = /<<(-?)[ \t]*(?:'([A-Za-z_][^'\n]*)'|"([A-Za-z_][^"\n]*)"|\\?([A-Za-z_][^\s;&|()<>'"`\\]*))/y;
const LINE_JOIN = /\\\r?\n/y;
const COMMENT = /[^\n]*/y;
// A backtick pair also ends its comment.
const BACKTICK_COMMENT = /[^\n`]*/y;
const POWERSHELL_ESCAPE = /`["'`]/y;

function matchAt(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

// Position after the single quote that closes the one opened before `from`, or -1.
function quoteEnd(text, from, escapes) {
  for (let i = from; i < text.length; i += 1) {
    if (escapes && text[i] === '\\') i += 1;
    else if (text[i] === "'") return i + 1;
  }
  return -1;
}

// Position of the line end that follows the here-document's delimiter line.
function bodyEnd(text, from, { delimiter, stripTabs }) {
  let start = from;
  while (start < text.length) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    const line = text.slice(start, end).replace(/\r$/, '');
    if ((stripTabs ? line.replace(/^\t+/, '') : line) === delimiter) return end;
    start = end + 1;
  }
  return text.length;
}

// Replaces the text up to `end` with one filler character per character.
function hide(scan, end, filler = '_') {
  scan.out.push(filler.repeat(end - scan.at));
  scan.at = end;
}

function keep(scan, length) {
  scan.out.push(scan.text.slice(scan.at, scan.at + length));
  scan.at += length;
}

// `${#name}` is a length, not a comment.
function startsWord(scan) {
  const [before = '', previous] = [scan.text[scan.at - 2], scan.out.at(-1)?.at(-1)];
  if (previous === undefined) return true;
  if (previous === '{') return before !== '$';
  return /[\s;&|()<>}`]/.test(previous);
}

// One level of nesting: the whole text, a double-quoted string, or a `$( )`,
// backtick pair or `${ }` inside one. `type` is the character that names it.
const newFrame = (type) => ({ type, parens: 0, depth: 0, pending: [] });

function openFrame(scan, type, length) {
  scan.frames.push(newFrame(type));
  keep(scan, length);
}

// Ends the innermost level. All of the outermost string is then hidden.
function closeFrame(scan) {
  keep(scan, 1);
  const { type } = scan.frames.pop();
  if (type === '"' && scan.frames.length === 1) hideString(scan, scan.at);
}

function hideString(scan, end) {
  scan.out.length = scan.string.mark;
  scan.at = scan.string.at;
  hide(scan, end);
}

function maskQuote(scan) {
  const { text, at, bash } = scan;
  if (text[at] === '"') {
    if (scan.frames.length === 1) scan.string = { at, mark: scan.out.length };
    openFrame(scan, '"', 1);
    return true;
  }
  const ansi = text.startsWith("$'", at);
  if (!ansi && text[at] !== "'") return false;
  const end = quoteEnd(text, at + (ansi ? 2 : 1), bash && ansi);
  hide(scan, end === -1 ? text.length : end);
  return true;
}

function maskHereString(scan) {
  const match = matchAt(HERE_STRING, scan.text, scan.at);
  if (!match) return false;
  const close = scan.text.indexOf(`\n${match[1]}@`, scan.at + 2);
  hide(scan, close === -1 ? scan.text.length : close + 3);
  return true;
}

// A backslash before `;` stays: a PowerShell path can end in one.
function maskBackslash(scan) {
  const { text, at, bash } = scan;
  if (!bash || text[at] !== '\\' || text[at + 1] === ';') return false;
  const lineJoin = matchAt(LINE_JOIN, text, at);
  if (lineJoin) hide(scan, at + lineJoin[0].length, ' ');
  else hide(scan, Math.min(at + 2, text.length));
  return true;
}

// PowerShell's backtick makes a quote or backtick after it an ordinary character.
function maskBacktick(scan) {
  if (scan.bash || !matchAt(POWERSHELL_ESCAPE, scan.text, scan.at)) return false;
  hide(scan, scan.at + 2);
  return true;
}

function maskComment(scan) {
  if (scan.text[scan.at] !== '#' || !startsWord(scan)) return false;
  const pattern = scan.frames.at(-1).type === '`' ? BACKTICK_COMMENT : COMMENT;
  hide(scan, scan.at + matchAt(pattern, scan.text, scan.at)[0].length, ' ');
  return true;
}

// Counts the parentheses inside `((` and `))`, where `<<` is a shift.
function maskArithmetic(scan) {
  const char = scan.text[scan.at];
  const frame = scan.frames.at(-1);
  if (frame.depth === 0) {
    if (!scan.text.startsWith('((', scan.at)) return false;
    frame.depth = 2;
    keep(scan, 2);
    return true;
  }
  if (char !== '(' && char !== ')') return false;
  frame.depth += char === '(' ? 1 : -1;
  keep(scan, 1);
  return true;
}

function maskHereDocument(scan) {
  if (!scan.text.startsWith('<<', scan.at)) return false;
  // `<<<` is a here-string of one word, not a here-document.
  if (scan.text[scan.at + 2] === '<') {
    keep(scan, 3);
    return true;
  }
  const frame = scan.frames.at(-1);
  const match = frame.depth === 0 ? matchAt(HERE_DOCUMENT, scan.text, scan.at) : null;
  if (!match) {
    keep(scan, 2);
    return true;
  }
  const [whole, dash, single, double, bare] = match;
  const end = scan.at + whole.length;
  frame.pending.push({ delimiter: single ?? double ?? bare, stripTabs: dash === '-' });
  keep(scan, 2);
  hide(scan, end);
  return true;
}

// The bodies of a line's here-documents start after its line end.
function maskBodies(scan) {
  const frame = scan.frames.at(-1);
  if (scan.text[scan.at] !== '\n' || frame.pending.length === 0) return false;
  keep(scan, 1);
  let end = scan.at;
  for (const [index, document] of frame.pending.entries()) {
    end = bodyEnd(scan.text, index === 0 ? end : end + 1, document);
  }
  frame.pending = [];
  hide(scan, Math.min(end, scan.text.length));
  return true;
}

const MASKS = [
  maskBodies,
  maskHereString,
  maskQuote,
  maskBackslash,
  maskBacktick,
  maskComment,
  maskArithmetic,
  maskHereDocument,
];

// One step where commands can stand: the whole text, a `$( )` or a backtick pair.
function scanCode(scan, frame) {
  const { text, at } = scan;
  if (frame.type === '`' && text[at] === '`') {
    closeFrame(scan);
    return;
  }
  const mask = MASKS.find((tried) => tried(scan));
  if (!mask) keep(scan, 1);
  // Parentheses that a quote, comment or escape hides do not count.
  if (frame.type !== '(' || (mask && mask !== maskArithmetic)) return;
  for (const char of text.slice(at, scan.at)) {
    if (char === '(') frame.parens += 1;
    else if (char === ')') frame.parens -= 1;
  }
  if (frame.parens === 0) scan.frames.pop();
}

// Two characters that open and close nothing.
function isPair({ text, at, bash }) {
  if (text.startsWith('$$', at)) return true;
  if (bash) return text[at] === '\\';
  return text[at] === '`' || text.startsWith('""', at);
}

// One step inside a double-quoted string or a `${ }`.
function scanString(scan, frame) {
  const { text, at, bash } = scan;
  if (text[at] === (frame.type === '"' ? '"' : '}')) closeFrame(scan);
  else if (text.startsWith('$(', at)) openFrame(scan, '(', 1);
  else if (bash && text.startsWith('${', at)) openFrame(scan, '{', 2);
  else if (bash && text[at] === '`') openFrame(scan, '`', 1);
  else if (frame.type === '{' && text[at] === '"') openFrame(scan, '"', 1);
  else keep(scan, isPair(scan) ? 2 : 1);
}

// One reading of the text, by Bash rules or by PowerShell rules.
function maskPass(text, bash) {
  const scan = { text, bash, at: 0, out: [], frames: [newFrame('')], string: null };
  while (scan.at < text.length) {
    const frame = scan.frames.at(-1);
    if (frame.type === '"' || frame.type === '{') scanString(scan, frame);
    else scanCode(scan, frame);
  }
  const openDouble = scan.frames.length > 1;
  if (openDouble) hideString(scan, text.length);
  return { masked: scan.out.join(''), openDouble };
}

// The command text with all that cannot start a command hidden. In a Bash call, a
// double quote with no end means the text was PowerShell's.
function maskShell(text, powershell) {
  if (powershell) return maskPass(text, false).masked;
  const first = maskPass(text, true);
  return first.openDouble ? maskPass(text, false).masked : first.masked;
}

// Newlines, separators, braces and redirects one by one, or a whole word.
const TOKEN = /\n|[;&|()<>{}`]|[^\s;&|()<>{}`]+/g;
const NEXT_WORD = /[^\S\n]*([^\s;&|()<>{}`]+)/y;

// The denied `git` command named by the words after `git`, past its global options.
function gitCopyCommand(masked, from) {
  let at = from;
  let isValue = false;
  for (let match = matchAt(NEXT_WORD, masked, at); match; match = matchAt(NEXT_WORD, masked, at)) {
    at += match[0].length;
    const word = match[1].toLowerCase();
    if (isValue) isValue = false;
    else if (GIT_VALUE_OPTIONS.has(word)) isValue = true;
    else if (!word.startsWith('-')) return COPY_COMMANDS.has(word) ? `git ${word}` : null;
  }
  return null;
}

function deniedAt(masked, word, end) {
  if (word === 'git' || word === 'git.exe') return gitCopyCommand(masked, end);
  return DENIED_WORDS.get(word) ?? null;
}

function deniedCommand(text, powershell) {
  const masked = maskShell(text, powershell);
  let atStart = true;
  for (const { 0: token, index } of masked.matchAll(TOKEN)) {
    if (/^[\n;&|(`]$/.test(token)) atStart = true;
    else if (token === '{') atStart = masked[index - 1] !== '$';
    else if (/^[)<>}]$/.test(token)) atStart = false;
    else if (atStart) {
      const word = token.toLowerCase();
      const denied = deniedAt(masked, word, index + token.length);
      if (denied) return denied;
      atStart = word === 'do' || word === 'then' || word === 'else';
    }
  }
  return null;
}

function denyShell(agent, toolName, toolArgs) {
  if (!ENGINEERS.has(agent) || !SHELL_TOOL.test(toolName) || typeof toolArgs?.command !== 'string') return;
  const command = deniedCommand(toolArgs.command, toolName.toLowerCase() === 'powershell');
  if (!command) return;
  const advice = command.startsWith('git ') ? COPY_ADVICE : WAIT_ADVICE;
  denyWith(`${command} is not allowed for ${agent}. ${advice} This is not a stop: continue the Card.`);
}

try {
  const event = JSON.parse(readFileSync(0, 'utf8'));
  const toolName = event.toolName ?? event.tool_name ?? '';
  let toolArgs = event.toolArgs ?? event.tool_input ?? {};
  if (typeof toolArgs === 'string') toolArgs = JSON.parse(toolArgs);
  denyShell(event.agent_type, toolName, toolArgs);
  if (!EDIT_TOOL.test(toolName)) allow();

  const cwd = event.cwd ?? process.cwd();
  for (const p of targetPaths(toolArgs)) {
    const abs = onDiskSpelling(isAbsolute(p) ? p : resolve(cwd, p));
    const root = repoRootOf(abs);
    if (!root) continue;
    const rel = relative(root, abs).split(sep).join('/');
    if (rel === '' || rel === '..' || rel.startsWith('../')) continue;
    if (rel.toLowerCase() === WAIVER_FILE) {
      denyWith(
        `${WAIVER_FILE} is the Waiver File; only the Gate's mutation step (mutation-round.mjs) writes it. ` +
          'Stop and report instead of editing it.',
      );
    }
    for (const { slug, ref, oracle, allowed, repair } of locksFor(root)) {
      if (under(rel, oracle) && !under(rel, allowed) && isTrackedAt(root, ref, rel)) {
        deny(rel, slug, ref, repair);
      }
    }
  }
  allow();
} catch {
  allow();
}
