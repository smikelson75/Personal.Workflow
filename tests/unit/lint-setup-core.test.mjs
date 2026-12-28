import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  appendMissing,
  baselineTexts,
  causeOf,
  changedKey,
  firstHoldingCommits,
  FILES,
  fitsRun,
  hasWrongEntry,
  installCommand,
  linesOf,
  missingPackages,
  namesAddon,
  namesEvery,
  npmErrorLine,
  otherSettingsFile,
  packagesToInstall,
  parseArgs,
  parseManifest,
  PLAIN_INSTALL,
  prependMissing,
  sameApartFromLineEnds,
  sameProgram,
  specsOf,
  stackIds,
  unloadableFile,
  USAGE,
  VERSIONS,
  withLine,
} from '../../language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs';
import { PACKAGES } from '../../language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs';

test('the installed packages are those of the lint script, in its order', () => {
  assert.deepEqual(Object.keys(VERSIONS), PACKAGES);
});

test('Prettier values become booleans and numbers, and the last value of a name wins', () => {
  const argv = ['a=true', 'b=false', 'c=60', 'd=all', 'e=1.2.3', 'c=80'].flatMap((pair) => ['--prettier', pair]);
  assert.deepEqual(parseArgs(argv).prettier, { a: true, b: false, c: 80, d: 'all', e: '1.2.3' });
});

test('--replace takes both loaded settings files, --keep only the ESLint one, and not both for one file', () => {
  assert.deepEqual(parseArgs(['--replace', 'eslint.config.mjs']), {
    prettier: {},
    replace: ['eslint.config.mjs'],
    keep: [],
  });
  assert.deepEqual(parseArgs(['--keep', 'eslint.config.mjs']), {
    prettier: {},
    replace: [],
    keep: ['eslint.config.mjs'],
  });
  assert.equal(parseArgs(['--replace', 'eslint.config.mjs', '--keep', 'eslint.config.mjs']), null);
});

test('repair takes no --keep, and setup replaces no .prettierrc.json', () => {
  const both = parseArgs(['--replace', 'eslint.config.mjs', '--replace', '.prettierrc.json']);
  assert.deepEqual(both.replace, ['eslint.config.mjs', '.prettierrc.json']);
  assert.equal(fitsRun(both, true), true);
  assert.equal(fitsRun(both, false), false);
  const keep = parseArgs(['--keep', 'eslint.config.mjs']);
  assert.equal(fitsRun(keep, true), false);
  assert.equal(fitsRun(keep, false), true);
});

test('a lint.workflow.json is wrong with another key, or with args other than an empty list', () => {
  for (const text of ['{"addon": "a"}', '{"addon": "a", "args": []}']) assert.equal(hasWrongEntry(text), false, text);
  for (const extra of ['"warn": true', '"args": ["--quiet"]', '"args": null', '"args": ""', '"args": {}']) {
    assert.equal(hasWrongEntry(`{"addon": "a", ${extra}}`), true, extra);
  }
});

test('a missing package is one that is not installed, and it keeps its pinned version', () => {
  const missing = missingPackages((name) => name !== 'eslint' && name !== 'prettier');
  assert.deepEqual(missing, ['eslint', 'prettier']);
  assert.deepEqual(specsOf(missing), ['eslint@10.17.0', 'prettier@3.10.3']);
  assert.equal(namesEvery({ eslint: '1', prettier: '1' }, missing), true);
  assert.equal(namesEvery({ eslint: '1' }, missing), false);
  assert.equal(namesEvery(undefined, missing), false);
});

test('only the cause of a settings file that cannot be loaded names that file', () => {
  assert.equal(unloadableFile('eslint.config.mjs cannot be loaded - x'), 'eslint.config.mjs');
  assert.equal(unloadableFile('.prettierrc.json cannot be loaded - x'), '.prettierrc.json');
  assert.equal(unloadableFile('.prettierrc.json not found - run /eslint-node-esm'), null);
  assert.equal(unloadableFile('eslint is not installed - run npm install'), null);
});

test('every other argument list is refused', () => {
  const lists = [
    ['x'],
    ['--prettier'],
    ['--prettier', 'a'],
    ['--prettier', '1a=2'],
    ['--prettier', 'a='],
    ['--prettier', 'a=b c'],
    ['--replace', 'package.json'],
    ['--replace', '.editorconfig'],
    ['--keep', '.prettierrc.json'],
    ['--keep', 'eslint.config.mjs', '--replace', 'eslint.config.mjs'],
    ['constructor', 'x'],
  ];
  for (const argv of lists) assert.equal(parseArgs(argv), null, argv.join(' '));
});

test('the first Stack line counts, as a list item too', () => {
  assert.deepEqual(stackIds('# A\r\n\r\n- stack: csharp, node-esm\r\nStack: other\r\n'), ['csharp', 'node-esm']);
  assert.deepEqual(stackIds('Stack:\nStack: node-esm\n'), []);
  assert.deepEqual(stackIds('The Stack: node-esm\n'), []);
});

test('the baseline reference has one block for each settings file, also with CRLF', () => {
  const url = new URL('../../language-addons/node-esm/eslint-node-esm/references/BASELINE.md', import.meta.url);
  const markdown = readFileSync(url, 'utf8');
  const texts = baselineTexts(markdown.replace(/\r?\n/g, '\r\n'));
  assert.deepEqual(Object.keys(texts), [
    'eslint.config.mjs',
    '.prettierrc.json',
    '.prettierignore',
    '.editorconfig',
    '.gitattributes',
  ]);
  assert.equal(texts['.prettierrc.json'], '{}\n');
  assert.deepEqual(texts, baselineTexts(markdown));
});

test('a package is ready when it is named and installed in its major', () => {
  const named = { ...VERSIONS };
  const installed = (name) => VERSIONS[name];
  assert.deepEqual(packagesToInstall(named, installed), []);
  assert.deepEqual(
    packagesToInstall(named, (name) => (['eslint', 'globals'].includes(name) ? '1.0.0' : installed(name))),
    ['eslint@10.17.0'],
  );
  assert.deepEqual(
    packagesToInstall(named, (name) => (name === 'prettier' ? null : installed(name))),
    ['prettier@3.10.3'],
  );
  assert.equal(packagesToInstall(undefined, installed).length, 6);
  assert.equal(installCommand(['a@1']), 'npm install --save-dev --save-exact --no-audit --no-fund a@1');
});

test('a line is appended on its own line, in the line end of the file', () => {
  assert.equal(withLine('', 'x'), 'x\n');
  assert.equal(withLine('a\r\nb', 'x'), 'a\r\nb\r\nx\r\n');
  assert.equal(withLine('a\n', 'x'), 'a\nx\n');
});

test('linesOf drops the line end of the last line only', () => {
  assert.deepEqual(linesOf(''), []);
  assert.deepEqual(linesOf('a\r\nb\n'), ['a', 'b']);
  assert.deepEqual(linesOf('a\n\n'), ['a', '']);
});

test('missing lines are appended in order, once, after a missing final line end', () => {
  assert.equal(
    appendMissing('build/\ndist/', ['dist/', 'coverage/', 'coverage/']),
    'build/\ndist/\ncoverage/\ncoverage/\n',
  );
  assert.equal(appendMissing('a\r\nb', ['x']), 'a\r\nb\r\nx\r\n');
  assert.equal(appendMissing('dist/  \n', ['dist/']), 'dist/  \n');
  assert.equal(appendMissing('a\n', []), 'a\n');
});

test('missing lines are prepended in order, and a present line stays where it is', () => {
  assert.equal(prependMissing('*.png binary\n', ['* text=auto eol=lf']), '* text=auto eol=lf\n*.png binary\n');
  assert.equal(prependMissing('*.png binary\r\n', ['* text=auto eol=lf']), '* text=auto eol=lf\r\n*.png binary\r\n');
  const kept = '*.png binary\n* text=auto eol=lf\n';
  assert.equal(prependMissing(kept, ['* text=auto eol=lf']), kept);
});

test('another ESLint or Prettier settings file is found by name, then by manifest key', () => {
  assert.equal(
    otherSettingsFile(['eslint.config.mjs', 'eslint.config.old.mjs', 'eslint.config.js'], null),
    'eslint.config.js',
  );
  assert.equal(otherSettingsFile(['.eslintrc.json'], null), '.eslintrc.json');
  assert.equal(otherSettingsFile(['.prettierrc.json', '.prettierrc.yaml'], null), '.prettierrc.yaml');
  assert.equal(otherSettingsFile(['.prettierrc.json', 'prettier.config.mjs'], null), 'prettier.config.mjs');
  assert.equal(otherSettingsFile(['package.json'], { prettier: {} }), 'package.json');
  assert.equal(otherSettingsFile(['package.json'], { eslintConfig: {} }), 'package.json');
  assert.equal(otherSettingsFile(['package.json', 'eslint.config.mjs'], { private: true }), null);
  assert.equal(otherSettingsFile(['eslint.config.mjs', '.prettierrc.json'], null), null);
});

test('lint.workflow.json names the add-on only as a JSON object with that addon', () => {
  assert.equal(namesAddon('{"addon": "eslint-node-esm"}\n', 'eslint-node-esm'), true);
  assert.equal(namesAddon('{"addon": "acme-lint"}', 'eslint-node-esm'), false);
  assert.equal(namesAddon('["eslint-node-esm"]', 'eslint-node-esm'), false);
  assert.equal(namesAddon('null', 'eslint-node-esm'), false);
  assert.equal(namesAddon('acme-lint {', 'eslint-node-esm'), false);
});

test('the line of a failed npm call is its first error line, else its first line', () => {
  assert.equal(npmErrorLine('npm warn a\r\nnpm error code E1\r\nnpm error b\r\n'), 'npm error code E1');
  assert.equal(npmErrorLine('npm warn a\nnpm ERR! code E2\n'), 'npm ERR! code E2');
  assert.equal(npmErrorLine('\n  boom\nmore\n'), 'boom');
  assert.equal(npmErrorLine(' \n'), 'npm install failed');
});

test('a manifest is a JSON object', () => {
  assert.deepEqual(parseManifest('{"a": 1}'), { a: 1 });
  for (const text of ['[]', 'null', '1', '"a"', '{']) assert.equal(parseManifest(text), null, text);
});

test('a manifest text with a byte order mark is not a JSON object here', () => {
  assert.equal(parseManifest('\uFEFF{"a": 1}'), null);
});

test('appended lines keep a byte order mark first and compare the first line without it', () => {
  assert.equal(appendMissing('\uFEFFdist/\n', ['dist/', 'build/']), '\uFEFFdist/\nbuild/\n');
  assert.equal(appendMissing('\uFEFFdist/', ['dist/', 'build/']), '\uFEFFdist/\nbuild/\n');
  assert.equal(appendMissing('\uFEFFdist/\n', ['dist/']), '\uFEFFdist/\n');
});

test('prepended lines keep a byte order mark first and compare the first line without it', () => {
  assert.equal(
    prependMissing('\uFEFF*.png binary\n', ['* text=auto eol=lf']),
    '\uFEFF* text=auto eol=lf\n*.png binary\n',
  );
  assert.equal(
    prependMissing('\uFEFF* text=auto eol=lf\n*.png binary\n', ['* text=auto eol=lf']),
    '\uFEFF* text=auto eol=lf\n*.png binary\n',
  );
});

test('the first changed, added, or removed key counts, but not devDependencies', () => {
  const before = { name: 'a', dependencies: { x: '1', y: '2' } };
  const same = { dependencies: { y: '2', x: '1' }, name: 'a', devDependencies: { z: '1' } };
  assert.equal(changedKey(before, same), null);
  assert.equal(changedKey(before, { name: 'b', dependencies: {} }), 'name');
  assert.equal(changedKey(before, { name: 'a' }), 'dependencies');
  assert.equal(changedKey(before, { ...before, type: 'module' }), 'type');
});

test('the cause is read from the result line of the lint script', () => {
  assert.equal(causeOf('{"cause": "boom"}\n'), 'boom');
  assert.equal(causeOf('{"cause": null}\n'), null);
  assert.equal(causeOf(''), null);
});

// Plain parsed nodes, shaped as espree gives them.
const node = (type, fields) => ({ type, start: 0, end: 1, ...fields });
const ident = (name) => node('Identifier', { name });
const literal = (value, raw = JSON.stringify(value)) => node('Literal', { value, raw });
const property = (key, value, computed = false) =>
  node('Property', { key, value, computed, kind: 'init', method: false, shorthand: false });
const program = (body, comments = []) => node('Program', { sourceType: 'module', body, comments });
const comment = (value, type = 'Line') => ({ type, value, start: 0, end: 1 });

test('two programs are the same when only positions, raw text, and key quotes differ', () => {
  const quoted = program([property(literal('files', '"files"'), literal('x', "'x'"))], [comment(' note ')]);
  const bare = program([property(ident('files'), literal('x'))], [comment('note')]);
  assert.equal(sameProgram(quoted, bare), true);
});

test('a different value, key, or tree is a difference', () => {
  const base = program([property(ident('files'), literal('x'))]);
  assert.equal(sameProgram(base, program([property(ident('files'), literal('y'))])), false);
  assert.equal(sameProgram(base, program([property(ident('file'), literal('x'))])), false);
  assert.equal(sameProgram(base, program([])), false);
  assert.equal(sameProgram(node('Literal', { value: /a/g }), node('Literal', { value: /a/i })), false);
});

test('a computed key counts as an expression, not by its name', () => {
  const computedName = program([property(ident('files'), literal('x'), true)]);
  const computedText = program([property(literal('files'), literal('x'), true)]);
  assert.equal(sameProgram(computedName, computedText), false);
});

test('comments count by type and trimmed text, in order', () => {
  const one = program([], [comment(' a '), comment(' b ', 'Block')]);
  assert.equal(sameProgram(one, program([], [comment('a'), comment('b', 'Block')])), true);
  assert.equal(sameProgram(one, program([], [comment('b', 'Block'), comment('a')])), false);
  assert.equal(sameProgram(one, program([], [comment('a'), comment('b')])), false);
  assert.equal(sameProgram(one, program([], [comment('a')])), false);
});

test('a program that did not parse is never the same', () => {
  const same = program([]);
  assert.equal(sameProgram(null, same), false);
  assert.equal(sameProgram(same, null), false);
  assert.equal(sameProgram(null, null), false);
});

test('texts are the same bytes apart from CRLF line ends', () => {
  assert.equal(sameApartFromLineEnds('a\r\nb\n', 'a\nb\n'), true);
  assert.equal(sameApartFromLineEnds('a b', 'a\nb'), false);
});

const holders = (listed, holding) => firstHoldingCommits(listed, new Set(holding)).sort();

test('a linear deletion collects the commit that holds the file before it', () => {
  assert.deepEqual(holders(['D P', 'P'], ['P']), ['P']);
});

test('a merge with the file on one parent collects that parent only', () => {
  assert.deepEqual(holders(['M A B', 'B'], ['B']), ['B']);
});

test('a merge with the file on both parents collects both parents', () => {
  assert.deepEqual(holders(['M A B', 'A', 'B'], ['A', 'B']), ['A', 'B']);
});

test('a commit reached on two paths is collected once', () => {
  assert.deepEqual(holders(['M A B', 'A C', 'B C', 'C'], ['C']), ['C']);
});

test('no commit that holds the file gives none', () => {
  assert.deepEqual(holders(['M A B', 'A', 'B'], []), []);
  assert.deepEqual(holders([], ['A']), []);
});

test('a merge that discards a side text before a later deletion collects only the text it kept', () => {
  assert.deepEqual(holders(['D M', 'M A B', 'A', 'B'], ['M', 'A', 'B']), ['M']);
});

test('the usage line names every flag', () => {
  assert.equal(
    USAGE,
    'usage: lint-setup.mjs [--prettier <name>=<value>]... [--replace <file>]... [--keep eslint.config.mjs]',
  );
});

test('a run may touch these files', () => {
  assert.deepEqual([...FILES].sort(), [
    '.editorconfig',
    '.gitattributes',
    '.gitignore',
    '.prettierignore',
    '.prettierrc.json',
    'eslint.config.mjs',
    'lint.workflow.json',
    'npm-shrinkwrap.json',
    'package-lock.json',
    'package.json',
  ]);
});

test('every lint package has its pinned version, and the plain install adds none', () => {
  assert.deepEqual(specsOf(Object.keys(VERSIONS)), [
    'eslint@10.17.0',
    '@eslint/js@10.0.1',
    'eslint-plugin-sonarjs@4.2.3',
    'globals@17.15.1',
    'prettier@3.10.3',
    'eslint-config-prettier@10.2.0',
  ]);
  assert.equal(installCommand(['a@1', 'b@2']), 'npm install --save-dev --save-exact --no-audit --no-fund a@1 b@2');
  assert.equal(PLAIN_INSTALL, 'npm install --no-audit --no-fund');
});

test('a package of which any major will do must still be installed', () => {
  assert.deepEqual(
    packagesToInstall(VERSIONS, (name) => (name === 'globals' ? null : VERSIONS[name])),
    ['globals@17.15.1'],
  );
});

test('a Prettier name has several letters and digits, and a number has any count of digits', () => {
  assert.deepEqual(parseArgs(['--prettier', 'printWidth=1.25', '--prettier', 'a1=-10.5']).prettier, {
    printWidth: 1.25,
    a1: -10.5,
  });
  assert.equal(parseArgs(['--prettier', 'a_=1']), null);
});

test('a Stack line is read with or without a list marker, indentation, and spaces', () => {
  for (const line of ['Stack: node-esm', 'Stack:node-esm', '  - Stack: node-esm', '-  Stack: node-esm']) {
    assert.deepEqual(stackIds(`# A\n${line}\n`), ['node-esm'], line);
  }
});

test('a baseline heading starts its line, with or without backticks, and a fence closes on its own line', () => {
  assert.deepEqual(baselineTexts('## a\n```\nx\n```\n'), { a: 'x\n' });
  assert.deepEqual(baselineTexts('### a\n```\nx\n```\n'), {});
  assert.deepEqual(baselineTexts('## a\n```\nx\n```y\nz\n```\n'), { a: 'x\n```y\nz\n' });
});

test('a text that lacks no line stays as it is, without a final line end', () => {
  assert.equal(appendMissing('dist/', ['dist/']), 'dist/');
});

test('several prepended lines each stand on their own line', () => {
  assert.equal(prependMissing('c\n', ['a', 'b']), 'a\nb\nc\n');
});

test('programs that differ only in one kind of position are the same', () => {
  for (const key of ['start', 'end', 'range', 'loc']) {
    assert.equal(sameProgram({ ...program([]), [key]: 1 }, { ...program([]), [key]: 2 }), true, key);
  }
});

test('numbers count by value, and a hole in a list is compared, not read', () => {
  assert.equal(sameProgram(program([literal(1)]), program([literal(2)])), false);
  const holes = () => program([node('ArrayExpression', { elements: [null, ident('a')] })]);
  assert.equal(sameProgram(holes(), holes()), true);
});

test('private keys count by their names', () => {
  const member = (name) => program([property(node('PrivateIdentifier', { name }), literal('x'))]);
  assert.equal(sameProgram(member('a'), member('b')), false);
});

test('only a key counts by its name, not a value', () => {
  assert.equal(
    sameProgram(program([property(ident('a'), ident('x'))]), program([property(ident('a'), literal('x'))])),
    false,
  );
});

test('a CRLF in the second text is a line end too', () => {
  assert.equal(sameApartFromLineEnds('a\nb', 'a\r\nb'), true);
});

test('blank lines and outer spaces of the listed commits do not count', () => {
  assert.deepEqual(holders(['', '  ', 'D P', 'P'], ['P']), ['P']);
  assert.deepEqual(holders(['  D P  ', 'P'], ['P']), ['P']);
});

test('a Stack line with U+2028, U+2029 or a lone CR is read like a plain line', () => {
  assert.deepEqual(stackIds('Stack: node-esm\u2028'), ['node-esm']);
  assert.deepEqual(stackIds('Stack: node-esm\u2029'), ['node-esm']);
  assert.deepEqual(stackIds('Stack: node-esm\r'), ['node-esm']);
  assert.deepEqual(stackIds('Stack: node-esm\r\r\n'), ['node-esm']);
  assert.deepEqual(stackIds('Stack: csharp,\u2028node-esm'), ['csharp', 'node-esm']);
});
