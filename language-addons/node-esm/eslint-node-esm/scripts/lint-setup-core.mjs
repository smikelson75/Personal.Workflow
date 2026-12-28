// Pure rules of the setup script, for setup and repair: its arguments, the Stack line, the baseline texts, the npm
// packages, lint.workflow.json, and the lines of a stopped run.
import { isDeepStrictEqual, stripVTControlCharacters } from 'node:util';
import { firstLine } from './lint-check-core.mjs';

export const USAGE =
  'usage: lint-setup.mjs [--prettier <name>=<value>]... [--replace <file>]... [--keep eslint.config.mjs]';

// Every file that a run may touch.
export const FILES = [
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
  '.gitignore',
  '.gitattributes',
  '.editorconfig',
  '.prettierignore',
  '.prettierrc.json',
  'eslint.config.mjs',
  'lint.workflow.json',
];

// The installed versions, in the order of the npm call.
export const VERSIONS = {
  eslint: '10.17.0',
  '@eslint/js': '10.0.1',
  'eslint-plugin-sonarjs': '4.2.3',
  globals: '17.15.1',
  prettier: '3.10.3',
  'eslint-config-prettier': '10.2.0',
};

// A package of which every installed version will do.
const ANY_MAJOR = ['globals'];

const OPTION = /^([A-Za-z][A-Za-z0-9]*)=([A-Za-z0-9._-]+)$/;
const NUMBER = /^-?\d+(\.\d+)?$/;
const STACK_LINE = /^\s*(?:[-*]\s+)?Stack:\s*(.*)$/is;

// The values that each flag with a file accepts.
const FLAG_FILES = {
  '--replace': ['eslint.config.mjs', '.prettierrc.json'],
  '--keep': ['eslint.config.mjs'],
};

function optionValue(text) {
  if (text === 'true' || text === 'false') return text === 'true';
  return NUMBER.test(text) ? Number(text) : text;
}

// Adds one flag and its value to the options; false for a pair that the usage line does not allow.
function addFlag(opts, flag, value) {
  if (flag === '--prettier') {
    const match = OPTION.exec(value);
    if (match) opts.prettier[match[1]] = optionValue(match[2]);
    return match !== null;
  }
  if (!Object.hasOwn(FLAG_FILES, flag) || !FLAG_FILES[flag].includes(value)) return false;
  opts[flag.slice(2)].push(value);
  return true;
}

// Returns { prettier, replace, keep }, or null for any other argument list, or one that names a file by both flags.
export function parseArgs(argv) {
  const opts = { prettier: {}, replace: [], keep: [] };
  for (let i = 0; i < argv.length; i += 2) {
    if (i + 1 >= argv.length || !addFlag(opts, argv[i], argv[i + 1])) return null;
  }
  return opts.replace.some((file) => opts.keep.includes(file)) ? null : opts;
}

// Whether the arguments fit the run: repair takes no --keep, and setup replaces no .prettierrc.json.
export const fitsRun = (opts, repair) => (repair ? opts.keep.length === 0 : !opts.replace.includes('.prettierrc.json'));

// The IDs of the first Stack line of the agent instructions.
export function stackIds(text) {
  for (const line of text.split(/\r?\n/)) {
    const match = STACK_LINE.exec(line);
    if (match) {
      return match[1]
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
    }
  }
  return [];
}

// The fenced block below each `## <file name>` heading of the baseline reference, by file name.
export function baselineTexts(markdown) {
  const blocks = markdown.replace(/\r\n/g, '\n').matchAll(/^## `?([^`\n]+)`?\n+```[^\n]*\n([\s\S]*?\n)```$/gm);
  return Object.fromEntries([...blocks].map((match) => [match[1], match[2]]));
}

const major = (version) => String(version).split('.')[0];

// The `name@version` of each package that is not ready: `devDependencies` does not name it, or its installed
// version is missing or has another major. `installedVersion` gives null for a package that is not installed.
export function packagesToInstall(devDependencies, installedVersion) {
  const isReady = (name, version) => {
    if (!Object.hasOwn(devDependencies ?? {}, name)) return false;
    const installed = installedVersion(name);
    return installed !== null && (ANY_MAJOR.includes(name) || major(installed) === major(version));
  };
  return Object.entries(VERSIONS)
    .filter(([name, version]) => !isReady(name, version))
    .map(([name, version]) => `${name}@${version}`);
}

export const installCommand = (specs) => `npm install --save-dev --save-exact --no-audit --no-fund ${specs.join(' ')}`;

// The call that installs what package.json already names.
export const PLAIN_INSTALL = 'npm install --no-audit --no-fund';

// The names of the lint packages that are not installed, whatever their version.
export const missingPackages = (isInstalled) => Object.keys(VERSIONS).filter((name) => !isInstalled(name));

export const namesEvery = (devDependencies, names) => names.every((name) => Object.hasOwn(devDependencies ?? {}, name));

export const specsOf = (names) => names.map((name) => `${name}@${VERSIONS[name]}`);

// The line of a failed npm call, from its standard error.
export function npmErrorLine(stderr) {
  const lines = stripVTControlCharacters(stderr).split(/\r?\n/);
  const marked = lines.find((line) => line.startsWith('npm error') || line.startsWith('npm ERR!'));
  return firstLine(marked ?? stderr) || 'npm install failed';
}

// The parsed package.json; null when the text is not a JSON object.
export function parseManifest(text) {
  try {
    const value = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// The first key, other than `devDependencies`, whose value differs between two manifests; null for none.
export function changedKey(before, after) {
  const keys = Object.keys({ ...before, ...after });
  const differs = (key) =>
    Object.hasOwn(before, key) !== Object.hasOwn(after, key) || !isDeepStrictEqual(before[key], after[key]);
  return keys.find((key) => key !== 'devDependencies' && differs(key)) ?? null;
}

// The `cause` of the result line of the lint script; null when it gives none.
export function causeOf(stdout) {
  try {
    return JSON.parse(stdout)?.cause ?? null;
  } catch {
    return null;
  }
}

// The line end of the first line of a text, or LF when it has none: the line end of an added line.
const eolOf = (text) => /\r\n|\n/.exec(text)?.[0] ?? '\n';

// The lines of a text without their line ends; the line end of the last line does not start a line.
export function linesOf(text) {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

// A line as it is compared with the baseline: without the spaces at its end.
const bare = (line) => line.replace(/ +$/, '');

// The UTF-8 byte order mark, which is kept as the first character of a text and is not part of its first line.
const BOM = '\uFEFF';

// The byte order mark of a text ('' for none), and the text without it.
const splitBom = (text) => (text.startsWith(BOM) ? [BOM, text.slice(BOM.length)] : ['', text]);

// Adds the lines of `block` that the text does not hold, at its end and in their order.
export function appendMissing(text, block) {
  const [bom, body] = splitBom(text);
  const present = new Set(linesOf(body).map(bare));
  const missing = block.filter((line) => !present.has(line));
  if (missing.length === 0) return text;
  const eol = eolOf(body);
  const end = body === '' || body.endsWith('\n') ? '' : eol;
  return `${bom}${body}${end}${missing.map((line) => `${line}${eol}`).join('')}`;
}

// Adds the lines of `block` that the text does not hold, at its start and in their order. A byte order mark stays
// the first character, and an added line stands directly after it.
export function prependMissing(text, block) {
  const [bom, body] = splitBom(text);
  const present = new Set(linesOf(body).map(bare));
  const eol = eolOf(body);
  const added = block.filter((line) => !present.has(line));
  return `${bom}${added.map((line) => `${line}${eol}`).join('')}${body}`;
}

// The text of a `.gitignore`, or '' for none, with one more line.
export const withLine = (text, line) => appendMissing(text, [line]);

// The settings file of another ESLint or Prettier tool, by name in the root folder or by key in the manifest;
// null for none. `manifest` is null when there is no package.json.
const OTHER_SETTINGS = [
  (name) => name.startsWith('eslint.config.') && name !== 'eslint.config.mjs',
  (name) => name.startsWith('.eslintrc'),
  (name) => name.startsWith('.prettierrc') && name !== '.prettierrc.json',
  (name) => name.startsWith('prettier.config.'),
];
const OTHER_KEYS = ['eslintConfig', 'prettier'];

export function otherSettingsFile(names, manifest) {
  for (const matches of OTHER_SETTINGS) {
    const first = names.filter(matches).sort()[0];
    if (first !== undefined) return first;
  }
  const hasKey =
    manifest !== null && typeof manifest === 'object' && OTHER_KEYS.some((key) => Object.hasOwn(manifest, key));
  return hasKey ? 'package.json' : null;
}

// Whether the text is a JSON object whose `addon` is the given add-on.
export const namesAddon = (text, addon) => parseManifest(text)?.addon === addon;

// Whether a lint.workflow.json that names the add-on holds a wrong key or argument: a key other than `addon` and
// `args`, or an `args` that is not an empty list.
export function hasWrongEntry(text) {
  const value = parseManifest(text) ?? {};
  const args = Object.hasOwn(value, 'args') ? value.args : [];
  const otherKey = Object.keys(value).some((key) => key !== 'addon' && key !== 'args');
  return otherKey || !Array.isArray(args) || args.length > 0;
}

// The settings file that a cause of the lint script says cannot be loaded; null for any other cause.
export const unloadableFile = (cause) =>
  FLAG_FILES['--replace'].find((file) => cause.startsWith(`${file} cannot be loaded - `)) ?? null;

// The keys of a parsed node that a comparison leaves out: positions, the raw text of a literal, and the comments
// of a program, which are compared on their own.
const LEFT_OUT_KEYS = new Set(['start', 'end', 'range', 'loc', 'raw', 'comments']);

// A key that is not computed counts by its name, quoted or not.
function keyName(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'Literal') return String(node.value);
  return shape(node);
}

// A parsed value without the keys that a comparison leaves out.
function shape(value) {
  if (value instanceof RegExp) return String(value);
  if (Array.isArray(value)) return value.map(shape);
  if (value === null || typeof value !== 'object') return value;
  const computed = value.computed === true;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name]) => !LEFT_OUT_KEYS.has(name))
      .map(([name, child]) => [name, name === 'key' && !computed ? keyName(child) : shape(child)]),
  );
}

// The type and trimmed text of each comment of a program, in order.
const commentsOf = (program) =>
  (program.comments ?? []).map((comment) => ({ type: comment.type, text: comment.value.trim() }));

// Whether two parsed programs are the same program: the same comments in order, and the same tree apart from
// positions, raw text, and the quotes of keys. A null program, one that did not parse, is never the same.
export function sameProgram(program, other) {
  if (program === null || other === null) return false;
  return isDeepStrictEqual(commentsOf(program), commentsOf(other)) && isDeepStrictEqual(shape(program), shape(other));
}

// Whether two texts are the same bytes apart from their CRLF line ends.
export const sameApartFromLineEnds = (text, other) => text.split('\r\n').join('\n') === other.split('\r\n').join('\n');

// The commits that a walk from the first listed commit reaches first, of the lines of `git rev-list --parents`: each
// line is a commit and then its parents. A path stops at the first commit in `holding`, and each such commit is
// returned once. A commit without a listed line has no parents in the walk.
export function firstHoldingCommits(listed, holding) {
  const parents = new Map();
  for (const line of listed.map((text) => text.trim()).filter((text) => text !== '')) {
    const [commit, ...rest] = line.split(/\s+/);
    parents.set(commit, rest);
  }
  const found = new Set();
  const seen = new Set();
  const pending = [...parents.keys()].slice(0, 1);
  while (pending.length > 0) {
    const commit = pending.pop();
    if (seen.has(commit)) continue;
    seen.add(commit);
    if (holding.has(commit)) found.add(commit);
    else pending.push(...(parents.get(commit) ?? []));
  }
  return [...found];
}
