// Loads the Project Repo's ESLint and Prettier and runs them on one text, under the root settings files only.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readComments } from './lint-comments.mjs';
import { errorEntry, firstLine, PACKAGES } from './lint-check-core.mjs';

export const ESLINT_SETTINGS = 'eslint.config.mjs';
export const PRETTIER_SETTINGS = '.prettierrc.json';
export const PRETTIER_IGNORE = '.prettierignore';

const EXTENSIONS = ['.js', '.mjs', '.cjs'];
// A file name that only the settings checks use; no such file is read.
const PROBE = 'lint-check-probe.mjs';
// The one local rule, which only reads the SourceCode.
const READER = 'lint-check-reader';
const READER_RULE = `${READER}/read`;

export class UnusableRun extends Error {
  constructor(cause) {
    super(cause);
    this.cause = cause;
  }
}

async function orStop(prefix, action) {
  try {
    return await action();
  } catch (error) {
    throw new UnusableRun(`${prefix}${firstLine(error)}`);
  }
}

function requireSetup(root) {
  const missing = PACKAGES.find((name) => !existsSync(join(root, 'node_modules', name, 'package.json')));
  if (missing !== undefined) throw new UnusableRun(`${missing} is not installed - run npm install`);
  const absent = [ESLINT_SETTINGS, PRETTIER_SETTINGS].find((file) => !existsSync(join(root, file)));
  if (absent !== undefined) throw new UnusableRun(`${absent} not found - run /eslint-node-esm`);
}

async function load(root, name) {
  const path = createRequire(join(root, 'package.json')).resolve(name);
  const module = await import(pathToFileURL(path).href);
  return module.default ?? module;
}

const prettierOptions = async (prettier, root, file) => ({
  ...(await prettier.resolveConfig(file, {
    config: join(root, PRETTIER_SETTINGS),
    editorconfig: true,
    useCache: false,
  })),
  filepath: file,
});

async function loadEslint(root, fix = false) {
  const { ESLint } = await load(root, 'eslint');
  const eslint = new ESLint({ cwd: root, overrideConfigFile: join(root, ESLINT_SETTINGS), fix });
  await eslint.calculateConfigForFile(join(root, PROBE));
  return eslint;
}

// Returns a function that gives ESLint's SourceCode of one text, or null when ESLint cannot parse it.
// Comments in the file are switched off, so none can turn the reading rule off.
async function loadReader(root) {
  const { ESLint } = await load(root, 'eslint');
  let sourceCode = null;
  const read = {
    create(context) {
      sourceCode = context.sourceCode;
      return {};
    },
  };
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: join(root, ESLINT_SETTINGS),
    overrideConfig: {
      plugins: { [READER]: { rules: { read } } },
      rules: { [READER_RULE]: 'error' },
      linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' },
    },
    ruleFilter: ({ ruleId }) => ruleId === READER_RULE,
  });
  return async (filePath, text) => {
    sourceCode = null;
    await eslint.lintText(text, { filePath });
    return sourceCode;
  };
}

async function loadPrettier(root) {
  const prettier = await load(root, 'prettier');
  await prettier.check('', await prettierOptions(prettier, root, join(root, PROBE)));
  return prettier;
}

// Throws UnusableRun when a package or a settings file is missing or cannot be loaded.
export async function loadTools(root) {
  requireSetup(root);
  const eslint = await orStop(`${ESLINT_SETTINGS} cannot be loaded - `, () => loadEslint(root));
  const fixer = await orStop(`${ESLINT_SETTINGS} cannot be loaded - `, () => loadEslint(root, true));
  const reader = await orStop(`${ESLINT_SETTINGS} cannot be loaded - `, () => loadReader(root));
  const prettier = await orStop(`${PRETTIER_SETTINGS} cannot be loaded - `, () => loadPrettier(root));
  return { root, eslint, fixer, reader, prettier };
}

function isRegularFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// `onDisk` false covers a path that need not exist on disk (a path read from a commit).
export async function isCovered({ root, eslint }, file, onDisk = true) {
  const path = resolve(root, file);
  if (!EXTENSIONS.includes(extname(path)) || (onDisk && !isRegularFile(path))) return false;
  return !(await orStop('eslint did not finish: ', () => eslint.isPathIgnored(path)));
}

// The commit that a ref names, or null when it names none.
export function commitOf(root, ref) {
  const r = spawnSync('git', ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], {
    cwd: root,
    encoding: 'utf8',
  });
  return r.status === 0 ? r.stdout.trim() : null;
}

// The text, read as UTF-8, that a path has at a commit, or null when the path has no file there.
export function textAt(root, commit, file) {
  const rel = relative(root, resolve(root, file)).split(sep).join('/');
  const r = spawnSync('git', ['cat-file', 'blob', `${commit}:./${rel}`], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return r.status === 0 ? r.stdout : null;
}

// Returns { errors, parsed }; `parsed` is false when ESLint cannot parse the text.
export async function lintText({ root, eslint }, file, text) {
  const [report] = await orStop('eslint did not finish: ', () =>
    eslint.lintText(text, { filePath: resolve(root, file) }),
  );
  const messages = report?.messages ?? [];
  return {
    errors: messages.map((message) => errorEntry(file, message)),
    parsed: !messages.some((message) => message.fatal === true),
  };
}

// Returns { text, parsed }: the text with ESLint's automatic fixes, and whether ESLint can parse the text.
export async function fixText({ root, fixer }, file, text) {
  const [report] = await orStop('eslint did not finish: ', () =>
    fixer.lintText(text, { filePath: resolve(root, file) }),
  );
  const messages = report?.messages ?? [];
  return { text: report?.output ?? text, parsed: !messages.some((message) => message.fatal === true) };
}

// The plain facts about the comments of a text, or null when ESLint cannot parse it.
export async function readFacts({ root, reader }, file, text) {
  return orStop('eslint did not finish: ', async () => {
    const sourceCode = await reader(resolve(root, file), text);
    return sourceCode === null ? null : readComments(sourceCode);
  });
}

// Returns the text in Prettier's format. An ignored file keeps its text; a text that Prettier cannot parse gives null.
export async function formatText({ root, prettier }, file, text) {
  const path = resolve(root, file);
  try {
    const ignorePath = join(root, PRETTIER_IGNORE);
    const { ignored } = await prettier.getFileInfo(path, { ignorePath, resolveConfig: false });
    if (ignored) return text;
    return await prettier.format(text, await prettierOptions(prettier, root, path));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw new UnusableRun(`prettier did not finish: ${firstLine(error)}`);
  }
}

// Returns { formatted }, or { error } for a text that Prettier cannot parse. An ignored file counts as formatted.
export async function checkFormat({ root, prettier }, file, text) {
  const path = resolve(root, file);
  try {
    const ignorePath = join(root, PRETTIER_IGNORE);
    const { ignored } = await prettier.getFileInfo(path, { ignorePath, resolveConfig: false });
    if (ignored) return { formatted: true };
    return { formatted: await prettier.check(text, await prettierOptions(prettier, root, path)) };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw new UnusableRun(`prettier did not finish: ${firstLine(error)}`);
    const parseError = { line: error.loc?.start?.line, fatal: true, message: firstLine(error) };
    return { error: errorEntry(file, parseError) };
  }
}
