#!/usr/bin/env node
// Lint script of the add-on: `check|fix|format [--at <ref>] -- [<path>...]`, run from the repository root.
// Prints one JSON line and exits 0 (clean), 1 (unusable run), or 2 (errors or unformatted files).
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  decodeBytes,
  encodeText,
  exitCode,
  firstLine,
  parseArgs,
  resultOf,
  unusable,
  writeCause,
} from './lint-check-core.mjs';
import { exceptionEntries } from './lint-exceptions-core.mjs';
import {
  checkFormat,
  commitOf,
  ESLINT_SETTINGS,
  fixText,
  formatText,
  isCovered,
  lintText,
  loadTools,
  PRETTIER_IGNORE,
  PRETTIER_SETTINGS,
  readFacts,
  textAt,
  UnusableRun,
} from './lint-tools.mjs';

const USAGE = 'usage: lint-check.mjs check|fix|format [--at <ref>] -- [<path>...]';
const EDITOR_CONFIG = '.editorconfig';

const writeOut = process.stdout.write.bind(process.stdout);

function isBelow(root, path) {
  const rel = relative(root, path);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function isOutside(root, file) {
  const path = resolve(root, file);
  if (!isBelow(root, path)) return true;
  return existsSync(path) && !isBelow(realpathSync(root), realpathSync(path));
}

// The `.editorconfig` paths, from the root, of every parent folder of a path below the root.
function nestedEditorConfigs(root, paths) {
  const found = new Set();
  for (const file of paths) {
    let dir = dirname(resolve(root, file));
    while (relative(root, dir) !== '' && isBelow(root, dir)) {
      found.add(relative(root, join(dir, EDITOR_CONFIG)).split(sep).join('/'));
      dir = dirname(dir);
    }
  }
  return [...found].sort();
}

function settingsOf(root, paths) {
  const names = [ESLINT_SETTINGS, PRETTIER_SETTINGS, PRETTIER_IGNORE, EDITOR_CONFIG];
  return [...names, ...nestedEditorConfigs(root, paths)].filter((name) => existsSync(join(root, name)));
}

async function exceptionsOf(tools, file, text) {
  const facts = await readFacts(tools, file, text);
  return facts === null ? [] : exceptionEntries(file, facts);
}

// The errors and Lint Exceptions of one covered file's text, and whether it is unformatted.
// A text that Prettier cannot parse is one parse-error and has no Lint Exceptions.
async function checkFile(tools, file, text) {
  const { errors, parsed } = await lintText(tools, file, text);
  if (!parsed) return { errors, unformatted: false, exceptions: [] };
  const { formatted, error } = await checkFormat(tools, file, text);
  if (error !== undefined) {
    return { errors: [...errors, error].sort((a, b) => a.line - b.line), unformatted: false, exceptions: [] };
  }
  return { errors, unformatted: !formatted, exceptions: await exceptionsOf(tools, file, text) };
}

// The result of the covered files, each one checked with the text it is given.
async function report(tools, covered, paths) {
  const files = [];
  const errors = [];
  const unformatted = [];
  const exceptions = [];
  for (const { file, text } of covered) {
    files.push(file);
    const checked = await checkFile(tools, file, text);
    errors.push(...checked.errors);
    exceptions.push(...checked.exceptions);
    if (checked.unformatted) unformatted.push(file);
  }
  return resultOf({ files, errors, unformatted, exceptions, settings: settingsOf(tools.root, paths) });
}

async function coveredFiles(tools, paths) {
  const covered = [];
  for (const file of new Set(paths)) {
    if (await isCovered(tools, file)) covered.push(file);
  }
  return covered;
}

async function check(tools, paths) {
  const covered = (await coveredFiles(tools, paths)).map((file) => ({
    file,
    text: readFileSync(resolve(tools.root, file), 'utf8'),
  }));
  return report(tools, covered, paths);
}

// `check --at`: the text of each path at the commit; a path with no file there is not covered.
async function checkAt(tools, ref, paths) {
  const commit = commitOf(tools.root, ref);
  if (commit === null) throw new UnusableRun(`unknown ref: ${ref}`);
  const covered = [];
  for (const file of new Set(paths)) {
    const text = textAt(tools.root, commit, file);
    if (text !== null && (await isCovered(tools, file, false))) covered.push({ file, text });
  }
  return report(tools, covered, paths);
}

// The new text of one covered file: `fix` applies ESLint's fixes and then the format, `format` the format only.
// A file that ESLint cannot parse keeps its text, and so does a text that Prettier cannot parse.
async function nextText(tools, operation, file, text) {
  if (operation === 'fix') {
    const fixed = await fixText(tools, file, text);
    if (!fixed.parsed) return text;
    return (await formatText(tools, file, fixed.text)) ?? text;
  }
  const { parsed } = await lintText(tools, file, text);
  if (!parsed) return text;
  return (await formatText(tools, file, text)) ?? text;
}

// The new bytes of one covered file, from its old bytes. Bytes that no text can hold are kept.
async function nextBytes(tools, operation, file, bytes) {
  const decoded = decodeBytes(bytes);
  if (decoded === null) return bytes;
  const next = await nextText(tools, operation, file, decoded.text);
  return next === decoded.text ? bytes : encodeText(next, decoded.sequences);
}

// Writes the changed files in order. A failed write gives every file written so far, and the failed one,
// its old bytes back; a restore that also fails leaves that file as it is.
function writeChanged(changed) {
  const written = [];
  for (const entry of changed) {
    try {
      writeFileSync(entry.path, entry.output);
    } catch (error) {
      for (const { path, bytes } of [...written, entry]) {
        try {
          writeFileSync(path, bytes);
        } catch {
          // The file keeps the bytes it has.
        }
      }
      throw new UnusableRun(writeCause(error));
    }
    written.push(entry);
  }
}

// `fix` and `format`: the new bytes are checked before any file is written, and the report is the check of them,
// read as `check` reads a file.
async function apply(tools, operation, paths) {
  const covered = [];
  for (const file of await coveredFiles(tools, paths)) {
    const path = resolve(tools.root, file);
    const bytes = readFileSync(path);
    const output = await nextBytes(tools, operation, file, bytes);
    covered.push({ file, path, bytes, output, text: output.toString('utf8'), changed: !output.equals(bytes) });
  }
  const result = await report(tools, covered, paths);
  writeChanged(covered.filter((entry) => entry.changed));
  return result;
}

async function run(root, argv) {
  const args = parseArgs(argv);
  if (args === null) throw new UnusableRun(USAGE);
  const outside = args.paths.find((file) => isOutside(root, file));
  if (outside !== undefined) throw new UnusableRun(`path is outside the repository: ${outside}`);
  const tools = await loadTools(root);
  if (args.operation === 'check') {
    return args.at === null ? check(tools, args.paths) : checkAt(tools, args.at, args.paths);
  }
  return apply(tools, args.operation, args.paths);
}

// Writes the one result line and ends the process, even when a settings file left something running.
function finish(result) {
  writeOut(`${JSON.stringify(result)}\n`, () => process.exit(exitCode(result)));
}

const failed = (error) => unusable(error instanceof UnusableRun ? error.cause : firstLine(error) || 'unknown error');

// A settings file may print; only the result line goes to standard output.
process.stdout.write = process.stderr.write.bind(process.stderr);
process.once('uncaughtException', (error) => finish(failed(error)));
finish(await run(process.cwd(), process.argv.slice(2)).catch(failed));
