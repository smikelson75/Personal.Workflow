import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addedErrors,
  formatSubject,
  isFormatSubject,
  lintStackOf,
  matchesEntry,
  mergeLintResults,
  missLines,
  readConfigText,
  readLintRun,
  splitPaths,
} from '../../core/skills/pull-work/scripts/lint-core.mjs';

const CLEAN = { files: [], errors: [], unformatted: [], exceptions: [], settings: [], cause: null };
const ERROR = { file: 'a.src', line: 0, rule: 'r', message: 'm' };
const EXCEPTION = { file: 'a.src', line: 3, scope: 'function', rules: ['r'], reason: null, until: '2030-01-01' };

const read = (status, result, given = ['a.src'], signal = null) =>
  readLintRun({ status, signal, stdout: typeof result === 'string' ? result : `${JSON.stringify(result)}\n`, given });

test('a config gives its addon and args, with [] as the default; the name none is ordinary', () => {
  assert.deepEqual(readConfigText('{"addon": "none"}'), { kind: 'addon', addon: 'none', args: [] });
  assert.deepEqual(readConfigText('{"addon": "a-1", "args": ["x y"]}'), { kind: 'addon', addon: 'a-1', args: ['x y'] });
});

test('config details come in order, with the addon only when it is a valid name', () => {
  const cases = [
    ['{', 'not one JSON object', null],
    ['null', 'not one JSON object', null],
    ['[]', 'not one JSON object', null],
    ['{"addon": "ok", "extra": 1, "args": 2}', "unknown key 'extra'", 'ok'],
    ['{"addon": "-x", "extra": 1}', "unknown key 'extra'", null],
    ['{"addon": "A", "args": 2}', 'addon must match [a-z0-9][a-z0-9-]*', null],
    ['{"addon": "ok", "args": null}', 'args must be an array of strings', 'ok'],
  ];
  for (const [text, detail, addon] of cases) {
    assert.deepEqual(readConfigText(text), { kind: 'invalid', detail, addon }, text);
  }
});

test('the first Lint stack line wins, for both line endings; near misses are ignored', () => {
  assert.equal(lintStackOf('# x\r\n- **Lint stack:** one  \r\n- **Lint stack:** two\r\n'), 'one');
  assert.equal(lintStackOf('  - **Lint stack:** one\n- **Lint stack:**\nLint stack: one\n'), null);
});

test('exit 0 and exit 2 return the result, keeping unknown fields', () => {
  const clean = { ...CLEAN, files: ['a.src'], exceptions: [EXCEPTION], extra: 1 };
  assert.deepEqual(read(0, clean), { result: clean });
  const missed = { ...CLEAN, files: ['a.src'], errors: [ERROR] };
  assert.deepEqual(read(2, missed), { result: missed });
});

test('exit 1 reads only the cause', () => {
  assert.deepEqual(read(1, { cause: 'no tool' }), { cause: 'no tool' });
  for (const result of [{}, { cause: null }, { cause: '' }]) {
    assert.deepEqual(read(1, result), { breach: 'exit 1 with no cause' });
  }
  assert.deepEqual(read(1, { cause: 7 }), { breach: 'result field cause is invalid' });
});

test('another status, a signal, or stdout that is not one object line is a breach', () => {
  assert.deepEqual(read(5, CLEAN), { breach: 'exit code 5' });
  assert.deepEqual(read(null, '', [], 'SIGKILL'), { breach: 'ended by SIGKILL' });
  for (const stdout of ['', 'text\n', '[]\n', '{}\n{}\n']) {
    assert.deepEqual(read(0, stdout), { breach: 'stdout is not one JSON line' }, stdout);
  }
});

test('a wrong shape names the first invalid field', () => {
  const cases = [
    ['files', { files: [1], errors: null }],
    ['errors', { errors: [{ ...ERROR, line: -1 }] }],
    ['errors', { errors: [{ ...ERROR, message: null }] }],
    ['unformatted', { unformatted: 'a.src' }],
    ['exceptions', { exceptions: [{ ...EXCEPTION, scope: 'block' }] }],
    ['exceptions', { exceptions: [{ ...EXCEPTION, rules: [1] }] }],
    ['exceptions', { exceptions: [{ ...EXCEPTION, until: undefined }] }],
    ['settings', { settings: undefined }],
    ['cause', { cause: '' }],
  ];
  for (const [name, change] of cases) {
    assert.deepEqual(read(0, { ...CLEAN, ...change }), { breach: `result field ${name} is invalid` }, name);
  }
});

test('a result that contradicts its exit code or the given paths is a breach', () => {
  assert.deepEqual(read(2, { ...CLEAN, cause: 'x' }), { breach: 'exit 2 with a cause' });
  assert.deepEqual(read(0, { ...CLEAN, files: ['b.src'] }), { breach: 'files names a path that was not given' });
  assert.deepEqual(read(0, { ...CLEAN, unformatted: ['a.src'] }), { breach: 'exit 0 with errors or unformatted files' });
  assert.deepEqual(read(2, CLEAN), { breach: 'exit 2 with neither errors nor unformatted files' });
});

test('miss lines list errors by file, line, and rule, then unformatted files by path', () => {
  const error = (file, line, rule) => ({ file, line, rule, message: 'm' });
  const result = {
    files: ['b', 'B', 'a'],
    errors: [error('b', 1, 'r'), error('a', 10, 'r'), error('a', 2, 's'), error('a', 2, 'r'), error('B', 1, 'r')],
    unformatted: ['b', 'a'],
  };
  assert.deepEqual(missLines(result), [
    'lint: B:1 r - m',
    'lint: a:2 r - m',
    'lint: a:2 s - m',
    'lint: a:10 r - m',
    'lint: b:1 r - m',
    'format: a',
    'format: b',
  ]);
});

test('a miss line keeps its message on one line', () => {
  const result = { files: ['a'], errors: [{ ...ERROR, file: 'a', message: 'one\r\n\t two\u2028three' }], unformatted: [] };
  assert.deepEqual(missLines(result), ['lint: a:0 r - one two three']);
});

test('a miss in a file that is not exactly in files is left out', () => {
  const result = { files: ['src/a'], errors: [{ ...ERROR, file: './src/a' }], unformatted: ['SRC/a', 'src/b'] };
  assert.deepEqual(missLines(result), []);
});

test('an addon name must match as a whole', () => {
  assert.deepEqual(readConfigText('{"addon": "ok_no"}'), {
    kind: 'invalid',
    detail: 'addon must match [a-z0-9][a-z0-9-]*',
    addon: null,
  });
});

test('a config that is a bare JSON number or string is not an object', () => {
  for (const text of ['7', '"x"']) {
    assert.deepEqual(readConfigText(text), { kind: 'invalid', detail: 'not one JSON object', addon: null }, text);
  }
});

test('the Lint stack line is found after LF lines, with extra spaces before the stack allowed; a blank one is skipped', () => {
  assert.equal(lintStackOf('# x\n- **Lint stack:** one\n'), 'one');
  assert.equal(lintStackOf('- **Lint stack:**   one\n'), 'one');
  assert.equal(lintStackOf('- **Lint stack:**   \n- **Lint stack:** two\n'), 'two');
});

test('every exception scope is accepted', () => {
  for (const scope of ['line', 'function', 'file']) {
    const result = { ...CLEAN, exceptions: [{ ...EXCEPTION, scope }] };
    assert.deepEqual(read(0, result), { result }, scope);
  }
});

test('an error or exception that is not an object, or has a bad file or line, is invalid', () => {
  const cases = [
    ['errors', null],
    ['errors', { ...ERROR, file: 1 }],
    ['exceptions', null],
    ['exceptions', { ...EXCEPTION, file: 1 }],
    ['exceptions', { ...EXCEPTION, line: -1 }],
  ];
  for (const [name, entry] of cases) {
    const breach = `result field ${name} is invalid`;
    assert.deepEqual(read(0, { ...CLEAN, [name]: [entry] }), { breach }, JSON.stringify(entry));
  }
});

test('whitespace-only lines are ignored, but one object spread over several lines is a breach', () => {
  assert.deepEqual(read(0, `  \n${JSON.stringify(CLEAN)}\n \t\n`), { result: CLEAN });
  assert.deepEqual(read(0, `${JSON.stringify(CLEAN, null, 2)}\n`), { breach: 'stdout is not one JSON line' });
});

test('miss lines that are already in order stay in order', () => {
  const error = (file, line) => ({ file, line, rule: 'r', message: 'm' });
  const result = { files: ['a', 'b'], errors: [error('a', 2), error('a', 10), error('b', 1)], unformatted: ['a', 'b'] };
  assert.deepEqual(missLines(result), [
    'lint: a:2 r - m',
    'lint: a:10 r - m',
    'lint: b:1 r - m',
    'format: a',
    'format: b',
  ]);
});

// A command of one 1-character argument costs 4, and a plain path its length plus 3; a call may cost 32000.
const sizes = (command, paths) => splitPaths(command, paths).map((batch) => batch.length);
const path = (length) => 'p'.repeat(length);

test('no paths still give one empty call, and paths that fit give one call', () => {
  assert.deepEqual(splitPaths(['x'], []), [[]]);
  assert.deepEqual(splitPaths(['x'], ['a', 'b']), [['a', 'b']]);
});

test('a call holds exactly the limit, and one character more starts the next call', () => {
  assert.deepEqual(sizes(['x'], [path(15000), path(16990)]), [2]);
  assert.deepEqual(sizes(['x'], [path(15000), path(16991)]), [1, 1]);
});

test('every argument of the command counts against each call', () => {
  const paths = [path(15000), path(16986), path(15000), path(16986)];
  assert.deepEqual(sizes(['x', 'y'], paths), [2, 2]);
  assert.deepEqual(sizes(['x', 'yz'], paths), [1, 1, 1, 1]);
});

test('a quote or a backslash, in a path or the command, counts twice', () => {
  for (const mark of ['"', '\\']) {
    assert.deepEqual(sizes(['x'], [path(15000), mark + path(16988)]), [2], mark);
    assert.deepEqual(sizes(['x'], [path(15000), mark + path(16989)]), [1, 1], mark);
    assert.deepEqual(sizes([mark], [path(15000), path(16990)]), [1, 1], mark);
  }
});

test('the split keeps every path once, in order', () => {
  const paths = Array.from({ length: 2000 }, (_, i) => `${i}-${path(40)}`);
  const batches = splitPaths(['x'], paths);
  assert.ok(batches.length > 1);
  assert.deepEqual(batches.flat(), paths);
});

test('a path or a command too long for the limit still gives each path one call, never an empty one', () => {
  assert.deepEqual(splitPaths(['x'], [path(40000), 'a']), [[path(40000)], ['a']]);
  assert.deepEqual(splitPaths([path(40000)], ['a', 'b']), [['a'], ['b']]);
});

test('merged results join each list in call order, with a null cause', () => {
  const result = (name) => ({
    files: [name],
    errors: [{ ...ERROR, file: name }],
    unformatted: [name],
    exceptions: [{ ...EXCEPTION, file: name }],
    settings: [name],
    cause: null,
  });
  const [b, a] = [result('b'), result('a')];
  assert.deepEqual(mergeLintResults([b, a]), {
    files: ['b', 'a'],
    errors: [...b.errors, ...a.errors],
    unformatted: ['b', 'a'],
    exceptions: [...b.exceptions, ...a.exceptions],
    settings: ['b', 'a'],
    cause: null,
  });
  assert.deepEqual(mergeLintResults([CLEAN]), CLEAN);
});

test('the formatting subject names the slug and the Card, and is recognized', () => {
  assert.equal(formatSubject('calc-2', 'S07'), 'style(calc-2): format files for S07');
  assert.ok(isFormatSubject(formatSubject('calc-2', 'S07')));
  assert.ok(isFormatSubject('style(a): format files for S100'));
});

test('a formatting subject must match as a whole', () => {
  const cases = [
    'style(calc): format files for S2',
    'style(Calc): format files for S02',
    'style(-calc): format files for S02',
    'style: format files for S02',
    ' style(calc): format files for S02',
    'style(calc): format files for S02 again',
    'style(calc): format files for S02\n',
    'Revert "style(calc): format files for S02"',
  ];
  for (const subject of cases) assert.equal(isFormatSubject(subject), false, JSON.stringify(subject));
});

test('an entry matches the same path or every path under it as a folder', () => {
  for (const entry of ['src/a.x', './src/a.x', 'src', 'src/', './src//']) {
    assert.ok(matchesEntry('src/a.x', [entry], false), entry);
  }
  for (const entry of ['src/a', 'sr', 'a.x', 'src/a.x/b']) {
    assert.equal(matchesEntry('src/a.x', [entry], false), false, entry);
  }
  assert.ok(matchesEntry('src/a.x', ['docs', 'src'], false));
  assert.equal(matchesEntry('src/a.x', [], false), false);
});

test('an entry with a wildcard matches as a glob', () => {
  assert.ok(matchesEntry('src/a.x', ['src/*.x'], false));
  assert.ok(matchesEntry('src/a.x', ['./src/?.x'], false));
  assert.ok(matchesEntry('src/b/a.x', ['**/*.x'], false));
  assert.equal(matchesEntry('src/b/a.x', ['src/*.x'], false), false);
});

test('letter case is ignored only when asked', () => {
  for (const entry of ['Src/A.x', 'SRC', 'Src/*.X']) {
    assert.ok(matchesEntry('src/a.x', [entry], true), entry);
    assert.equal(matchesEntry('src/a.x', [entry], false), false, entry);
  }
});

test('an entry of wildcards only is still a glob', () => {
  assert.ok(matchesEntry('a.x', ['*'], false));
  assert.ok(matchesEntry('src/a.x', ['**'], false));
});

test('only a leading ./ is taken off an entry, not a dot that ends a folder name', () => {
  assert.ok(matchesEntry('src./a.x', ['src./a.x'], false));
});

const lintError = (line, message, over) => ({ file: 'a.src', line, rule: 'r', message, ...over });

test('moved errors and reworded spacing add nothing, and fewer errors add nothing', () => {
  const before = [lintError(1, 'x  y'), lintError(2, 'z')];
  assert.deepEqual(addedErrors([lintError(8, 'x y'), lintError(9, 'z')], before), []);
  assert.deepEqual(addedErrors([lintError(8, 'z')], before), []);
});

test('messages pair first, then the left-over errors pair from the top line down', () => {
  const added = lintError(1, 'new');
  assert.deepEqual(addedErrors([lintError(5, 'old'), added], [lintError(3, 'old')]), [added]);
  const low = lintError(7, 'c');
  assert.deepEqual(addedErrors([low, lintError(2, 'b')], [lintError(1, 'a')]), [low]);
});

test('errors pair only within one path and rule, with case folded on request', () => {
  const current = [lintError(1, 'x', { file: './A.src' })];
  assert.deepEqual(addedErrors(current, [lintError(1, 'x')]), current);
  assert.deepEqual(addedErrors(current, [lintError(1, 'x')], true), []);
  assert.deepEqual(addedErrors(current, [lintError(1, 'x', { file: 'A.src', rule: 's' })]), current);
});

test('only leading ./ segments, however many and however many slashes, are not part of an error path', () => {
  const plain = [lintError(1, 'x')];
  for (const file of ['././a.src', './/a.src']) {
    assert.deepEqual(addedErrors([lintError(1, 'x', { file })], plain), [], file);
  }
  const dotted = [lintError(1, 'x', { file: 'd./a.src' })];
  assert.deepEqual(addedErrors(dotted, [lintError(1, 'x', { file: 'da.src' })]), dotted);
});

test('a run of white space in a message pairs as one space, not as none or as written', () => {
  const added = lintError(1, 'new');
  assert.deepEqual(addedErrors([added, lintError(5, 'x y')], [lintError(3, 'x  y')]), [added]);
  const spaced = lintError(1, 'a b');
  assert.deepEqual(addedErrors([spaced, lintError(2, 'ab')], [lintError(1, 'ab')]), [spaced]);
});

test('each earlier error with no message match takes one current error', () => {
  const current = [lintError(1, 'a'), lintError(2, 'b'), lintError(3, 'c')];
  assert.deepEqual(addedErrors(current, [lintError(1, 'old')]), current.slice(1));
});
