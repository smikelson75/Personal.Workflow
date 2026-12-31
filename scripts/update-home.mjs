import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIPPED_DIRS = new Set(['tests', 'node_modules', '.git', 'reports', '.stryker-tmp']);
const SKIPPED_FILES = new Set([
  'package.json',
  'package-lock.json',
  'mutation.workflow.json',
  'stryker-config.json',
  'lint.workflow.json',
  '.prettierignore',
  '.editorconfig',
]);
const USAGE = 'usage: node scripts/update-home.mjs <home-repo-path>';
const REQUIRED_SOURCE = [
  'core/skills',
  'core/agents',
  'core/hooks',
  'core/tools',
  'core/user-interaction.md',
  'core/claude-settings.json',
  'language-addons',
];
const SETTINGS_SOURCE = 'core/claude-settings.json';
const SETTINGS_HOME = '.workflow-core/claude-settings.json';
const PROJECT_STACK_LINE = /^\s*(?:[-*]\s+)?Stack:/m;
const CASE_INSENSITIVE = process.platform === 'win32';

// Claude Code form of an agent file: the source keeps a `model` list of Copilot display names and `reasoning-effort`;
// the Claude form replaces both with `model: <alias>` and `effort: <level>`.
const KNOWN_FAMILIES = new Set(['opus', 'sonnet', 'haiku', 'fable']);
const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const DEFAULT_MODEL = 'sonnet';
const DEFAULT_EFFORT = 'medium';
const TOP_LEVEL_KEY = /^([A-Za-z][A-Za-z0-9_-]*):(?:\s(.*))?$/;

function unquote(value) {
  const text = value.trim();
  const quote = text[0];
  if ((quote === '"' || quote === "'") && text.length >= 2 && text.endsWith(quote)) return text.slice(1, -1);
  return text;
}

// Splits a source into its frontmatter lines and the text from the closing `---` line on.
function splitFrontmatter(text) {
  const eol = text.startsWith('---\r\n') ? '\r\n' : '\n';
  const lines = text.split(/(?<=\n)/);
  if (lines.length === 0 || lines[0].replace(/\r?\n$/, '') !== '---') return null;
  const close = lines.findIndex((line, i) => i > 0 && line.replace(/\r?\n$/, '') === '---');
  if (close < 0) return null;
  return {
    eol,
    front: lines.slice(1, close).map((line) => line.replace(/\r?\n$/, '')),
    rest: lines.slice(close).join(''),
  };
}

function readModelEntries(front) {
  const start = front.findIndex((line) => /^model:/.test(line));
  if (start < 0) return { entries: [], start: -1, end: -1 };
  let end = start + 1;
  while (end < front.length && !TOP_LEVEL_KEY.test(front[end])) end += 1;
  const inline = front[start].slice('model:'.length).trim();
  let entries = [];
  if (inline.startsWith('[')) {
    entries = inline
      .replace(/^\[|\]\s*$/g, '')
      .split(',')
      .map(unquote)
      .filter(Boolean);
  } else if (inline !== '') {
    entries = [unquote(inline)];
  } else {
    for (const line of front.slice(start + 1, end)) {
      const item = /^\s*-\s+(.+)$/.exec(line);
      if (item) entries.push(unquote(item[1]));
    }
  }
  return { entries, start, end };
}

// The word after `Claude` in a Claude entry, lower-cased; empty when there is no next word.
function claudeFamily(entry) {
  return (/^claude\s+(\S+)/i.exec(entry)?.[1] ?? '').toLowerCase();
}

function pickAlias(entries) {
  for (const entry of entries) {
    if (!/^claude\b/i.test(entry)) continue;
    const family = claudeFamily(entry);
    if (KNOWN_FAMILIES.has(family)) return family;
  }
  return null;
}

// Returns { level, raw }: the Claude effort level (null when unusable) and the value as read, quotes removed.
function pickEffort(front) {
  const line = front.find((l) => /^reasoning-effort:/.test(l));
  if (line === undefined) return { level: null, raw: '' };
  const raw = unquote(line.slice('reasoning-effort:'.length));
  const value = raw.toLowerCase();
  if (value === 'none' || value === 'minimal') return { level: 'low', raw };
  return { level: EFFORTS.has(value) ? value : null, raw };
}

// Returns the Claude Code form of an agent file plus its notices in print order: skip notices in list order,
// then the model default, then the effort default. Both pins are always written, falling back to sonnet and medium.
function renderClaudeForm(text, agent) {
  const parts = splitFrontmatter(text);
  if (!parts) return { text, notices: [] };

  const { entries, start, end } = readModelEntries(parts.front);
  const alias = pickAlias(entries);
  const { level, raw } = pickEffort(parts.front);

  const notices = entries
    .filter((entry) => /^claude\b/i.test(entry) && !KNOWN_FAMILIES.has(claudeFamily(entry)))
    .map((entry) => `Agent pin: ${agent}: skipped "${entry.replace(/"/g, '')}" (not a Claude Code model family)`);

  const model = alias ?? DEFAULT_MODEL;
  if (alias === null) notices.push(`Agent default: ${agent}: model ${DEFAULT_MODEL} (no Claude model in list)`);

  const effort = level ?? DEFAULT_EFFORT;
  if (level === null) {
    const reason = raw === '' ? 'no reasoning-effort' : `unrecognized reasoning-effort "${raw}"`;
    notices.push(`Agent default: ${agent}: effort ${DEFAULT_EFFORT} (${reason})`);
  }

  const kept = parts.front.filter(
    (line, i) => !(i >= start && i < end && start >= 0) && !/^reasoning-effort:/.test(line),
  );
  kept.push(`model: ${model}`, `effort: ${effort}`);

  const body = ['---', ...kept].map((line) => line + parts.eol).join('') + parts.rest;
  return { text: body, notices };
}

// Returns null when an agent file's frontmatter can be read, else the reason it cannot.
function validateAgent(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== '---') return 'no frontmatter';
  const close = lines.findIndex((line, i) => i > 0 && line === '---');
  if (close < 0) return 'no closing ---';
  for (const line of lines.slice(1, close)) {
    if (line.trim() === '' || /^\s*#/.test(line) || /^\s+\S/.test(line) || /^-\s/.test(line)) continue;
    const key = TOP_LEVEL_KEY.exec(line);
    if (!key) return `bad line: ${line}`;
    const value = (key[2] ?? '').trim();
    if (value.startsWith('[') && !value.includes(']')) return `unclosed list: ${line}`;
    if ((value[0] === '"' || value[0] === "'") && !(value.length >= 2 && value.endsWith(value[0]))) {
      return `unclosed quote: ${line}`;
    }
  }
  return null;
}

// Dev-setup files (package manifests, Stryker configs, lint and format settings files) never ship to the Home Repo.
function isExcludedFile(name) {
  return (
    SKIPPED_FILES.has(name) ||
    /^stryker\.config\./.test(name) ||
    /^(eslint\.config\.|prettier\.config\.|\.eslintrc|\.prettierrc)/.test(name)
  );
}

function walk(rel) {
  const found = [];
  const dir = join(sourceRoot, rel);
  if (!existsSync(dir)) return found;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const entryRel = `${rel}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) found.push(...walk(entryRel));
    } else if (entry.isFile() && !isExcludedFile(entry.name)) {
      found.push(entryRel);
    }
  }
  return found;
}

// Text order: -1 when a sorts first, 1 when b sorts first, else 0.
function compareText(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

// Install map: source path -> Home Repo path, sorted by Home path.
function planInstall() {
  const plan = new Map();
  const mapTree = (sourceDir, homeDir) => {
    for (const rel of walk(sourceDir)) plan.set(`${homeDir}${rel.slice(sourceDir.length)}`, rel);
  };

  mapTree('core/skills', '.claude/skills');
  for (const rel of walk('core/agents')) {
    const name = rel.slice('core/agents/'.length);
    if (!name.includes('/') && name.endsWith('.agent.md')) {
      plan.set(`.claude/agents/${name}`, rel);
      plan.set(`.github/agents/${name}`, rel);
    }
  }
  mapTree('core/hooks', '.workflow-core/hooks');
  mapTree('core/tools', '.workflow-core/tools');
  plan.set('.workflow-core/user-interaction.md', 'core/user-interaction.md');
  plan.set(SETTINGS_HOME, SETTINGS_SOURCE);
  mapTree('language-addons', '.workflow-core/language-addons');
  mapTree('home', '');

  return new Map(
    [...plan].map(([homePath, rel]) => [homePath.replace(/^\//, ''), rel]).sort(([a], [b]) => compareText(a, b)),
  );
}

// Agent name: the source file name without `.agent.md`.
function agentName(sourcePath) {
  return sourcePath.slice('core/agents/'.length).replace(/\.agent\.md$/, '');
}

// Bytes installed at homePath plus the notices for that file. Claude Code reads `.claude/agents/`, so those files
// get the Claude form; every other path is the source file as it is.
function contentFor(homePath, sourcePath) {
  const raw = readFileSync(join(sourceRoot, sourcePath));
  if (homePath === SETTINGS_HOME) {
    // Installed preferences are the source settings without the hooks key; the hooks stay in the source only.
    const prefs = JSON.parse(raw.toString('utf8'));
    delete prefs.hooks;
    return { content: Buffer.from(JSON.stringify(prefs, null, 2) + '\n', 'utf8'), notices: [] };
  }
  if (homePath.startsWith('.claude/agents/') && sourcePath.startsWith('core/agents/')) {
    const rendered = renderClaudeForm(raw.toString('utf8'), agentName(sourcePath));
    return { content: Buffer.from(rendered.text, 'utf8'), notices: rendered.notices };
  }
  return { content: raw, notices: [] };
}

function fingerprint(plan) {
  const hash = createHash('sha256');
  for (const [homePath, sourcePath] of plan) {
    const content = contentFor(homePath, sourcePath).content.toString('utf8').replace(/\r\n/g, '\n');
    hash.update(
      Buffer.concat([Buffer.from(homePath, 'utf8'), Buffer.from([0]), Buffer.from(content, 'utf8'), Buffer.from([0])]),
    );
  }
  return hash.digest('hex').slice(0, 7);
}

// Manifest paths are Home-relative with `/` separators. Anything else (absolute, drive letter,
// backslash, `..` segment, inside .git) is dropped, so a corrupt manifest can never name a file to delete outside the managed set.
function isSafeManifestPath(path) {
  if (typeof path !== 'string' || path === '' || /^[a-zA-Z]:|[\\\0]|^\//.test(path)) return false;
  const parts = path.split('/');
  return (
    !parts.some((part) => part === '' || part === '.' || part === '..' || /[:. ]$|:/.test(part)) &&
    !/^(\.git|git~\d+)$/i.test(parts[0])
  );
}

function readManifest(path) {
  try {
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    if (manifest === null || typeof manifest !== 'object') return null;
    const files = Array.isArray(manifest.files) ? manifest.files.filter(isSafeManifestPath) : [];
    return { ...manifest, version: typeof manifest.version === 'string' ? manifest.version : 'none', files };
  } catch {
    return null;
  }
}

function removeEmptyParents(home, file) {
  let dir = dirname(file);
  while (dir.length > home.length && dir.startsWith(home) && readdirSync(dir).length === 0) {
    rmSync(dir, { recursive: true });
    dir = dirname(dir);
  }
}

function manifestPathFor(home) {
  const gitPath = execFileSync('git', ['-C', home, 'rev-parse', '--git-path', 'personal-workflow'], {
    encoding: 'utf8',
  }).trim();
  return join(resolve(home, gitPath), 'manifest.json');
}

const EXCLUDE_BEGIN = '# personal-workflow:begin';
const EXCLUDE_END = '# personal-workflow:end';
const EXCLUDE_BLOCK = new RegExp(
  `^${EXCLUDE_BEGIN}\\r?\\n(?:(?!^${EXCLUDE_BEGIN})[\\s\\S])*?^${EXCLUDE_END}(?:\\r?\\n|$)`,
  'm',
);

function excludePathFor(home) {
  const gitPath = execFileSync('git', ['-C', home, 'rev-parse', '--git-path', 'info/exclude'], {
    encoding: 'utf8',
  }).trim();
  return resolve(home, gitPath);
}

// Replaces the managed block in .git/info/exclude so it lists exactly the installed paths.
// Lines outside the block are kept as they are.
function writeExcludeBlock(home, homePaths) {
  const path = excludePathFor(home);
  mkdirSync(dirname(path), { recursive: true });
  const existing = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const block = [EXCLUDE_BEGIN, ...homePaths.map((p) => `/${p}`), EXCLUDE_END].join('\n') + '\n';
  if (EXCLUDE_BLOCK.test(existing)) {
    writeFileSync(
      path,
      existing.replace(EXCLUDE_BLOCK, () => block),
    );
    return;
  }
  const separator = existing === '' || existing.endsWith('\n') ? '' : '\n';
  writeFileSync(path, existing + separator + block);
}

function normalizeCase(path) {
  return CASE_INSENSITIVE ? path.toLowerCase() : path;
}

// True when child is the same folder as parent or lies inside it. Both must be real paths.
function isSameOrInside(child, parent) {
  const rel = relative(normalizeCase(parent), normalizeCase(child));
  if (rel === '') return true;
  return rel.split(/[\\/]/)[0] !== '..' && !isAbsolute(rel);
}

// Installed scripts run without node_modules, so they may only import built-ins and their own files.
// The patterns below are sticky: each one matches only at the scanner's current position.
const SPACE = /\s+/y;
const COMMENT = /\/\/[^\r\n\u2028\u2029]*|\/\*[\s\S]*?(?:\*\/|$)/y;
const STRING = /'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n])*'|"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n])*"/y;
const TEMPLATE_CHUNK = /(?:\\[\s\S]|\$(?!\{)|[^`\\$])*(`|\$\{)?/y;
const REGEX_LITERAL = /\/(?:\\.|\[(?:\\.|[^\]\\\r\n])*\]|[^/\\[\r\n])+\//y;
const WORD = /[\p{ID_Continue}$#\u200C\u200D]+/uy;
const PUNCTUATOR = /\.\.\.|\?\.(?!\d)|\+\+|--|[\s\S]/y;
// After one of these words a `/` starts a regex literal; after any other word it divides.
const BEFORE_EXPRESSION = new Set([
  'await',
  'case',
  'default',
  'delete',
  'do',
  'else',
  'extends',
  'in',
  'instanceof',
  'new',
  'of',
  'return',
  'throw',
  'typeof',
  'void',
  'yield',
]);
const CONTROL_HEADS = new Set(['if', 'while', 'for', 'with']);

const isPunct = (token, text) => token?.type === 'punct' && token.text === text;
const isWord = (token, text) => token?.type === 'word' && token.text === text;
const isMemberName = (tokens, i) => isPunct(tokens[i - 1], '.') || isPunct(tokens[i - 1], '?.');

// True when a `(` that follows the tokens so far opens an if/while/for/with head, or the `(` of `for await`.
function opensControlHead(tokens) {
  const last = tokens.length - 1;
  if (tokens[last]?.type !== 'word' || isMemberName(tokens, last)) return false;
  if (CONTROL_HEADS.has(tokens[last].text)) return true;
  return isWord(tokens[last], 'await') && isWord(tokens[last - 1], 'for');
}

function regexMayFollow(tokens) {
  const last = tokens.at(-1);
  if (!last) return true;
  if (last.type === 'word') return BEFORE_EXPRESSION.has(last.text) && !isMemberName(tokens, tokens.length - 1);
  if (last.type !== 'punct') return false;
  if (last.text === ')') return last.closesHead;
  return !['mark', ']', '++', '--'].includes(last.text);
}

// Keeps the paren and brace stacks in step with a `(`, `)`, `{` or `}` token. Returns true only for the `}` that
// closes a `${`.
function trackBracket(token, { tokens, parens, braces }) {
  if (token.text === '(') {
    parens.push(opensControlHead(tokens));
  } else if (token.text === ')') {
    token.closesHead = parens.pop() === true;
  } else if (token.text === '{') {
    braces.push(false);
  } else if (token.text === '}') {
    return braces.pop() === true;
  }
  return false;
}

// Splits JS source into word, punct, str and other tokens. Comments are dropped; regex literals and templates with
// interpolations become `other`, while the code inside `${...}` is tokenized like any other code.
function tokenize(source) {
  const tokens = [];
  const braces = []; // true for a `${`, false for a plain `{`
  const parens = []; // true for the `(` of an if/while/for/with head
  let pos = 0;

  const take = (pattern) => {
    pattern.lastIndex = pos;
    const match = pattern.exec(source);
    if (match) pos = pattern.lastIndex;
    return match;
  };
  const readTemplate = (interpolated) => {
    const [chunk, end] = take(TEMPLATE_CHUNK);
    if (end === '${') {
      braces.push(true);
      tokens.push({ type: 'punct', text: '${' });
    } else {
      tokens.push(interpolated ? { type: 'other' } : { type: 'str', value: chunk.slice(0, -1) });
    }
  };

  take(/\uFEFF?(?:#![^\r\n]*)?/y);
  while (pos < source.length) {
    if (take(SPACE) || take(COMMENT)) continue;
    let match;
    if ((match = take(STRING))) {
      tokens.push({ type: 'str', value: match[0].slice(1, -1) });
    } else if (source[pos] === '`') {
      pos += 1;
      readTemplate(false);
    } else if (source[pos] === '/' && regexMayFollow(tokens) && take(REGEX_LITERAL)) {
      tokens.push({ type: 'other' });
    } else if ((match = take(WORD))) {
      tokens.push({ type: 'word', text: match[0] });
    } else {
      const [text] = take(PUNCTUATOR);
      const token = { type: 'punct', text };
      if (trackBracket(token, { tokens, parens, braces })) {
        readTemplate(true);
        continue;
      }
      tokens.push(token);
    }
  }
  return tokens;
}

// The string token after `from` at index i, if that is what is there.
function fromClause(tokens, i) {
  return isWord(tokens[i], 'from') && tokens[i + 1]?.type === 'str' ? tokens[i + 1] : null;
}

// Index just past the `{ ... }` list opening at index i.
function skipBraces(tokens, i) {
  while (i < tokens.length && !isPunct(tokens[i], '}')) i += 1;
  return i + 1;
}

// The specifier token of the import that starts with the `import` word at index i, or null.
function importSpecifier(tokens, i) {
  let j = i + 1;
  if (tokens[j]?.type === 'str') return tokens[j];
  if (isPunct(tokens[j], '(')) return tokens[j + 1]?.type === 'str' ? tokens[j + 1] : null;
  while (j < tokens.length) {
    const found = fromClause(tokens, j);
    if (found) return found;
    if (isPunct(tokens[j], '{')) j = skipBraces(tokens, j);
    else if (tokens[j].type === 'word' || isPunct(tokens[j], '*') || isPunct(tokens[j], ',')) j += 1;
    else return null;
  }
  return null;
}

// The specifier token of the re-export that starts with the `export` word at index i, or null.
function reexportSpecifier(tokens, i) {
  const j = i + 1;
  if (isPunct(tokens[j], '{')) return fromClause(tokens, skipBraces(tokens, j));
  if (!isPunct(tokens[j], '*')) return null;
  return fromClause(tokens, isWord(tokens[j + 1], 'as') ? j + 3 : j + 1);
}

// First specifier in the source that is neither `node:` nor relative, or null when all are allowed.
function findThirdPartyImport(sourceText) {
  const tokens = tokenize(sourceText);
  for (let i = 0; i < tokens.length; i += 1) {
    if (isMemberName(tokens, i)) continue;
    let found = null;
    if (isWord(tokens[i], 'import')) found = importSpecifier(tokens, i);
    else if (isWord(tokens[i], 'export')) found = reexportSpecifier(tokens, i);
    if (found && !['node:', './', '../'].some((prefix) => found.value.startsWith(prefix))) return found.value;
  }
  return null;
}

// True when the shipped settings file is a JSON object whose permissions.deny is a non-empty list of strings.
function isValidSettings(text) {
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    return false;
  }
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) return false;
  const deny = settings.permissions?.deny;
  return Array.isArray(deny) && deny.length > 0 && deny.every((rule) => typeof rule === 'string');
}

// The top-level folder Git reports for dir, or null when Git fails.
function gitTopLevel(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

// Source checks in order: agent frontmatter, settings file, third-party imports. Returns the first failure or null.
function checkSource(plan) {
  for (const rel of walk('core/agents').sort()) {
    const name = rel.slice('core/agents/'.length);
    if (name.includes('/') || !name.endsWith('.agent.md')) continue;
    if (validateAgent(readFileSync(join(sourceRoot, rel), 'utf8')) !== null) {
      return { category: 'invalid-agent', detail: rel };
    }
  }

  if (!isValidSettings(readFileSync(join(sourceRoot, SETTINGS_SOURCE), 'utf8'))) {
    return { category: 'invalid-settings', detail: SETTINGS_SOURCE };
  }

  for (const sourcePath of [...new Set(plan.values())].filter((rel) => rel.endsWith('.mjs')).sort()) {
    const specifier = findThirdPartyImport(readFileSync(join(sourceRoot, sourcePath), 'utf8'));
    if (specifier !== null) return { category: 'third-party-import', detail: `${sourcePath}: ${specifier}` };
  }
  return null;
}

// Validation step: returns null when the Home Repo target is safe, else { category, detail }.
// Runs before any write. Order matters: the first failing check wins.
function checkHome(arg) {
  if (!arg) return { category: 'missing-home-path', detail: 'no home repo path given' };

  const home = resolve(arg);
  if (!existsSync(home) || !statSync(home).isDirectory()) return { category: 'home-not-found', detail: arg };
  const homeReal = realpathSync.native(home);

  if (isSameOrInside(homeReal, realpathSync.native(sourceRoot)))
    return { category: 'home-is-source', detail: homeReal };

  const top = gitTopLevel(homeReal);
  if (!top || normalizeCase(realpathSync.native(top)) !== normalizeCase(homeReal)) {
    return { category: 'home-not-git', detail: homeReal };
  }

  const agentsPath = join(homeReal, 'AGENTS.md');
  if (existsSync(agentsPath) && PROJECT_STACK_LINE.test(readFileSync(agentsPath, 'utf8'))) {
    return { category: 'home-is-project', detail: agentsPath };
  }

  for (const rel of REQUIRED_SOURCE) {
    if (!existsSync(join(sourceRoot, rel))) return { category: 'incomplete-source', detail: rel };
  }

  const plan = planInstall();
  const sourceFailure = checkSource(plan);
  if (sourceFailure) return sourceFailure;

  const planned = new Set(plan.keys());
  for (const rel of readManifest(manifestPathFor(homeReal))?.files ?? []) planned.add(rel);
  const tracked = execFileSync('git', ['-C', homeReal, 'ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter((rel) => planned.has(rel))
    .sort();
  if (tracked.length > 0) return { category: 'tracked-workflow-files', detail: tracked.join(', ') };

  return null;
}

// Writes every planned file. Returns the counts and the notices grouped by agent name.
function writePlannedFiles({ home, plan, previousFiles, progress }) {
  let installed = 0;
  let replaced = 0;
  const noticesByAgent = new Map();
  for (const [homePath, sourcePath] of plan) {
    progress.path = homePath;
    const target = join(home, homePath);
    const { content, notices } = contentFor(homePath, sourcePath);
    if (notices.length > 0) {
      const name = agentName(sourcePath);
      noticesByAgent.set(name, [...(noticesByAgent.get(name) ?? []), ...notices]);
    }
    if (!previousFiles.has(homePath)) {
      installed += 1;
    } else if (!existsSync(target) || !readFileSync(target).equals(content)) {
      replaced += 1;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return { installed, replaced, noticesByAgent };
}

// Deletes the previously installed files that the plan no longer holds. Returns the number removed.
function removeDroppedFiles({ home, plan, previousFiles, progress }) {
  let removed = 0;
  for (const homePath of previousFiles) {
    if (plan.has(homePath)) continue;
    progress.path = homePath;
    const target = join(home, homePath);
    // A folder is left alone: it can hold files just installed, or files the Update Script did not install.
    if (existsSync(target) && !statSync(target).isDirectory()) {
      rmSync(target);
      removeEmptyParents(home, target);
    }
    removed += 1;
  }
  return removed;
}

function main() {
  const failure = checkHome(process.argv[2]);
  if (failure) {
    console.log(`update failed: ${failure.category}: ${failure.detail}`);
    if (failure.category === 'missing-home-path') console.log(USAGE);
    process.exitCode = 1;
    return;
  }

  const home = resolve(process.argv[2]);
  const manifestPath = manifestPathFor(home);
  const previous = readManifest(manifestPath);
  const previousFiles = new Set(previous?.files ?? []);

  const plan = planInstall();
  const version = fingerprint(plan);

  // Mark the install incomplete before the first write. It keeps the previous version
  // and lists every path that may be touched, so a failed run can be rerun cleanly.
  const touched = [...new Set([...previousFiles, ...plan.keys()])].sort(compareText);
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(
    manifestPath,
    JSON.stringify({ version: previous?.version ?? 'none', status: 'incomplete', files: touched }, null, 2) + '\n',
  );

  const run = { home, plan, previousFiles, progress: { path: null } };
  let written;
  let removed;
  try {
    // Old names go first. A name that changed only in letter case is the same file on a
    // file system that ignores letter case, so removing it after the write would delete the new file.
    removed = removeDroppedFiles(run);
    written = writePlannedFiles(run);
  } catch {
    console.log(`update failed: copy-failed: ${run.progress.path}`);
    process.exitCode = 1;
    return;
  }
  const { installed, replaced, noticesByAgent } = written;

  const completed = { version, status: 'complete', files: [...plan.keys()] };
  if (plan.has(SETTINGS_HOME)) {
    completed.claudeSettings = createHash('sha256')
      .update(contentFor(SETTINGS_HOME, plan.get(SETTINGS_HOME)).content)
      .digest('hex');
  }
  writeFileSync(manifestPath, JSON.stringify(completed, null, 2) + '\n');
  writeExcludeBlock(home, [...plan.keys()]);

  console.log(`Home Repo: ${home}`);
  console.log(`Workflow version: ${previous?.version ?? 'none'} -> ${version}`);
  console.log(`Files: ${installed} installed, ${replaced} replaced, ${removed} removed`);
  for (const name of [...noticesByAgent.keys()].sort()) {
    for (const notice of noticesByAgent.get(name)) console.log(notice);
  }
}

main();
