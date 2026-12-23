import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headerLines, literalPattern, pickRunner, readRun, readSuite, scopeRunner } from '../../core/skills/pull-work/scripts/suite-line-core.mjs';

const exists = (path) => path === 'tests' || path === 'tests/calc';
const suite = (line) => readSuite(line, { exists });
const run = (line) => readRun(line, { exists });

test('headerLines reads the first suite and run spans and the marker under the suite line', () => {
  const text = ['- **Harness:**', '  - run: `node --test`', '- **Gate:**', '  - suite: `npm test`', '    - deferral: off - no test path or glob', '  - run: `x`'].join('\n');
  assert.deepEqual(headerLines(text), { suite: 'npm test', run: 'node --test', marker: 'no test path or glob' });
  assert.deepEqual(headerLines('nothing'), { suite: null, run: null, marker: null });
});

test('readSuite splits a good line into before, prefix, paths, and after', () => {
  const result = suite('npm run build && node --test --test-reporter=tap tests/a.test.mjs tests/calc && echo done');
  assert.equal(result.ok, true);
  assert.equal(result.before, 'npm run build');
  assert.equal(result.after, 'echo done');
  assert.equal(result.node, true);
  assert.deepEqual(result.prefix.map((t) => t.raw), ['node', '--test', '--test-reporter=tap']);
  assert.deepEqual(result.paths.map((t) => t.raw), ['tests/a.test.mjs', 'tests/calc']);
});

test('readSuite reports the first broken rule with its corrected line', () => {
  assert.deepEqual(suite('node --test --test-reporter tap tests/a.test.mjs'), {
    ok: false,
    reason: 'tap is not a test path or glob',
    corrected: 'node --test --test-reporter=tap tests/a.test.mjs',
  });
  assert.equal(suite('node -r ./s.cjs --test tests/a.test.mjs').corrected, 'node --require=./s.cjs --test tests/a.test.mjs');
  assert.equal(suite('node --test tests/a.test.mjs --test-timeout=5').corrected, 'node --test --test-timeout=5 tests/a.test.mjs');
  assert.equal(suite('cd t && node --test tests/a.test.mjs').reason, 'cd step before the runner step');
  assert.equal(suite('npm test').reason, 'no test path or glob');
  assert.equal(suite('node --test tests/a.test.mjs && node --test tests/b.test.mjs').reason, '2 runner steps');
  assert.equal(suite('node --test tests/a.test.mjs | cat').reason, 'only && joins steps');
  assert.equal(suite('node --test tests/a.test.mjs && ').reason, 'only && joins steps');
});

test('readSuite has no correction when no option directly precedes the word', () => {
  const result = suite('node --test tests/a.test.mjs stray');
  assert.equal(result.reason, 'stray is not a test path or glob');
  assert.equal(result.corrected, null);
});

test('readRun accepts one step of program words and options', () => {
  assert.deepEqual(run('npx mocha --reporter=tap').ok, true);
  assert.equal(run('node --test').node, true);
});

test('readRun reports bare values, extra steps, and starters', () => {
  assert.deepEqual(run('npx mocha --reporter tap'), { ok: false, reason: 'tap is not an option', corrected: 'npx mocha --reporter=tap' });
  assert.equal(run('node --import ./setup.mjs --test').corrected, 'node --import=./setup.mjs --test');
  assert.equal(run('npx mocha --file ./setup.js').corrected, null);
  assert.equal(run('cd x && node --test').reason, 'cd step before the runner step');
  assert.equal(run('a && b').reason, '2 steps');
});

test('pickRunner gives the suite split, else the run command without placeholder options, else a stop', () => {
  const split = pickRunner({ suite: 'npm run build && node --test tests/calc && echo x', run: null, exists });
  assert.equal(split.before, 'npm run build');
  assert.equal(split.after, 'echo x');
  const fromRun = pickRunner({ suite: 'npm test', run: 'node --test --test-name-pattern="<regex>"', exists });
  assert.deepEqual(fromRun.prefix.map((word) => word.raw), ['node', '--test']);
  assert.equal(fromRun.before, '');
  assert.equal(fromRun.node, true);
  assert.deepEqual(pickRunner({ suite: 'npm test', run: null, exists }), { stop: 'no run line' });
  assert.deepEqual(pickRunner({ suite: 'npm test', run: 'npx mocha --reporter tap', exists }), { stop: 'tap is not an option' });
});

test('scopeRunner keeps the steps around the runner, selects after the prefix, and applies TAP', () => {
  const runner = pickRunner({ suite: 'npm run build && node --test --test-reporter=dot tests/calc && npm run report', run: null, exists });
  assert.equal(
    scopeRunner(runner, ['a.test.mjs', 'a.test.mjs'], { select: '--test-name-pattern="x"' }),
    'npm run build && node --test --test-reporter=tap --test-name-pattern="x" a.test.mjs && npm run report',
  );
  assert.equal(scopeRunner(runner, ['tests/calc'], { isDir: () => true }).includes('tests/calc/**/*.test.mjs'), true);
});

const NODE_VALUE_OPTIONS = [
  '-C', '-e', '-r', '--allow-fs-read', '--allow-fs-write', '--build-sea', '--build-snapshot-config', '--conditions',
  '--cpu-prof-dir', '--cpu-prof-interval', '--cpu-prof-name', '--diagnostic-dir', '--disable-proto', '--disable-warning',
  '--dns-result-order', '--env-file', '--env-file-if-exists', '--eval', '--experimental-config-file',
  '--experimental-loader', '--experimental-sea-config', '--experimental-test-isolation', '--heap-prof-dir',
  '--heap-prof-interval', '--heap-prof-name', '--heapsnapshot-near-heap-limit', '--heapsnapshot-signal',
  '--icu-data-dir', '--import', '--input-type', '--loader', '--localstorage-file', '--max-http-header-size',
  '--max-old-space-size-percentage', '--network-family-autoselection-attempt-timeout', '--openssl-config',
  '--redirect-warnings', '--report-dir', '--report-directory', '--report-filename', '--report-signal', '--require',
  '--run', '--secure-heap', '--secure-heap-min', '--snapshot-blob', '--test-concurrency', '--test-coverage-branches',
  '--test-coverage-exclude', '--test-coverage-functions', '--test-coverage-include', '--test-coverage-lines',
  '--test-global-setup', '--test-isolation', '--test-name-pattern', '--test-reporter', '--test-reporter-destination',
  '--test-rerun-failures', '--test-shard', '--test-skip-pattern', '--test-timeout', '--title', '--tls-cipher-list',
  '--tls-keylog', '--trace-event-categories', '--trace-event-file-pattern', '--trace-require-module',
  '--unhandled-rejections', '--use-largepages', '--v8-pool-size', '--watch-kill-signal', '--watch-path',
];
const LONG_NAMES = { '-r': '--require', '-C': '--conditions', '-e': '--eval' };

test('readSuite joins a bare value to each Node option that takes one, spelling a short option in full', () => {
  for (const option of NODE_VALUE_OPTIONS) {
    const name = LONG_NAMES[option] ?? option;
    assert.deepEqual(
      suite(`node ${option} foo tests/a.test.mjs`),
      { ok: false, reason: 'foo is not a test path or glob', corrected: `node ${name}=foo tests/a.test.mjs` },
      option,
    );
  }
});

test('readSuite refuses each step starter before the runner step', () => {
  for (const starter of ['cd', 'pushd', 'export', 'set', 'source', '.']) {
    assert.equal(suite(`${starter} x && node --test tests/a.test.mjs`).reason, `${starter} step before the runner step`, starter);
  }
});

test('readSuite takes a bare file name or dot file as a test path, and no other word', () => {
  for (const name of ['a.js', 'abc.js', '.env', '.my-file_x', 'a.b3']) {
    const result = suite(`node ${name}`);
    assert.equal(result.ok, true, name);
    assert.deepEqual(result.paths.map((word) => word.text), [name]);
  }
  for (const name of ['.a.b', 'a.b-c', '.env.local', 'plain']) {
    assert.equal(suite(`node ${name}`).reason, 'no test path or glob', name);
  }
});

test('readSuite ignores a breaker character inside a double quote that never closes', () => {
  assert.equal(suite('node --test "tests/a;b').ok, true);
});

test('headerLines gives null for a line with no code span, and reads a line only at its own indent', () => {
  assert.deepEqual(headerLines('  - suite: no span\n  - run: none'), { suite: null, run: null, marker: null });
  assert.equal(headerLines('    - suite: `deep`\n  - suite: `top`').suite, 'top');
  assert.equal(headerLines('      - run: `deep`\n  - run: `top`').run, 'top');
});

test('headerLines reads the marker only from the line directly under the suite line at its own indent', () => {
  assert.equal(headerLines('x\n  - suite: `s`\n    - deferral: off - why  ').marker, 'why');
  assert.equal(headerLines('    - deferral: off - why').marker, null);
  assert.equal(headerLines('  - suite: `s`\n      - deferral: off - why').marker, null);
  assert.equal(headerLines('  - suite: `s`').marker, null);
});

test('readSuite strips single quotes only from a word that opens and closes with them', () => {
  assert.deepEqual(suite("node --test 'tests/a.test.mjs'").paths, [{ raw: "'tests/a.test.mjs'", text: 'tests/a.test.mjs' }]);
  assert.deepEqual(suite("node --test tests/x'y'").paths, [{ raw: "tests/x'y'", text: "tests/x'y'" }]);
  assert.deepEqual(suite("node --test 'tests/a.test.mjs").paths, [{ raw: "'tests/a.test.mjs", text: "'tests/a.test.mjs" }]);
  assert.deepEqual(suite("node --test tests/a.test.mjs '").paths.at(-1), { raw: "'", text: "'" });
});

test('readSuite takes a quoted word as a test path, double or single', () => {
  assert.equal(suite('node --test "foo"').ok, true);
  assert.equal(suite("node --test 'foo'").ok, true);
});

test('readSuite and readRun take node.exe as the Node program', () => {
  assert.equal(suite('node.exe --test tests/a.test.mjs').node, true);
  assert.equal(run('node.exe --test').node, true);
});

test('readSuite ends the program at the first option or path-shaped word after word 0', () => {
  const words = suite('npm run test tests/a.test.mjs');
  assert.equal(words.ok, true);
  assert.deepEqual(words.prefix.map((word) => word.text), ['npm', 'run', 'test']);
  const script = suite('./run.sh tests/a.test.mjs');
  assert.deepEqual(script.prefix.map((word) => word.text), ['./run.sh']);
  assert.deepEqual(script.paths.map((word) => word.text), ['tests/a.test.mjs']);
});

test('readSuite finds no test path in a line whose words are all program words, even one that exists', () => {
  assert.equal(suite('node tests').reason, 'no test path or glob');
  assert.deepEqual(suite('npx tests tests/a.test.mjs').prefix.map((word) => word.text), ['npx', 'tests']);
});

test('readSuite gives no correction for a word after a path or after an option that holds its value', () => {
  assert.deepEqual(suite('npx mocha tests/a.test.mjs foo'), { ok: false, reason: 'foo is not a test path or glob', corrected: null });
  assert.equal(suite('npx mocha --reporter=spec foo tests/a.test.mjs').corrected, null);
  assert.equal(suite('node --test --foo bar tests/a.test.mjs').corrected, null);
});

test('readSuite refuses a step that is empty or only spaces', () => {
  assert.equal(suite('node --test tests/a.test.mjs &&  && echo x').reason, 'only && joins steps');
  assert.equal(suite('node --test tests/a.test.mjs &&    && echo x').reason, 'only && joins steps');
});

test('readSuite checks the starter steps only before the runner step', () => {
  assert.equal(suite('cd foo && echo x').reason, 'no test path or glob');
  assert.equal(suite('node --test tests/a.test.mjs && cd foo').ok, true);
});

test('readSuite keeps every step in before, after, and a correction', () => {
  const split = suite('npm run a && npm run b && node --test tests/a.test.mjs && echo x && echo y');
  assert.equal(split.before, 'npm run a && npm run b');
  assert.equal(split.after, 'echo x && echo y');
  assert.equal(
    suite('npm run a && node --test --test-reporter tap tests/a.test.mjs && echo x').corrected,
    'npm run a && node --test --test-reporter=tap tests/a.test.mjs && echo x',
  );
});

test('readSuite names an option after a test path, also one that ends the line', () => {
  assert.deepEqual(suite('node tests/a.test.mjs --import'), {
    ok: false,
    reason: 'option --import after a test path',
    corrected: 'node --import tests/a.test.mjs',
  });
});

test('readSuite joins a Node option value only for a Node program', () => {
  assert.equal(suite('npx mocha --require ./x.js tests/a.test.mjs').ok, true);
  assert.deepEqual(suite('node --import ./x.mjs tests/a.test.mjs'), {
    ok: false,
    reason: '--import value written without =',
    corrected: 'node --import=./x.mjs tests/a.test.mjs',
  });
});

test('readSuite skips a Node option value that is itself an option when it looks for a bare value', () => {
  assert.deepEqual(suite('node --import --require ./a.mjs tests/a.test.mjs'), {
    ok: false,
    reason: '--require value written without =',
    corrected: 'node --import --require=./a.mjs tests/a.test.mjs',
  });
});

test('readRun refuses a step with a breaker, among others or alone', () => {
  assert.equal(run('node --test | x').reason, 'only && joins steps');
  assert.equal(run('echo a && x | y').reason, 'only && joins steps');
});

test('pickRunner takes a missing suite or run line as absent, null or undefined', () => {
  const fromRun = 'node --test --test-name-pattern="<regex>"';
  const expected = { before: '', prefix: [{ raw: 'node', text: 'node' }, { raw: '--test', text: '--test' }], after: '', node: true };
  assert.deepEqual(pickRunner({ suite: null, run: fromRun, exists }), expected);
  assert.deepEqual(pickRunner({ run: fromRun, exists }), expected);
  assert.deepEqual(pickRunner({ suite: null, run: null, exists }), { stop: 'no run line' });
  assert.deepEqual(pickRunner({ suite: null, exists }), { stop: 'no run line' });
});

test('pickRunner passes exists to the suite reader, so an existing folder is a test path', () => {
  const runner = pickRunner({ suite: 'node --test tests', run: null, exists });
  assert.deepEqual(runner, { before: '', prefix: [{ raw: 'node', text: 'node' }, { raw: '--test', text: '--test' }], after: '', node: true });
});

test('scopeRunner joins only the steps that are not empty, and adds nothing when there is no select', () => {
  const lone = pickRunner({ suite: 'node --test tests/calc', run: null, exists });
  assert.equal(scopeRunner(lone, ['tests/a.test.mjs']), 'node --test --test-reporter=tap tests/a.test.mjs');
  const around = pickRunner({ suite: 'npm run a && node --test tests/calc && echo y', run: null, exists });
  assert.equal(scopeRunner(around, ['tests/a.test.mjs']), 'npm run a && node --test --test-reporter=tap tests/a.test.mjs && echo y');
});

test('scopeRunner turns a folder path of a Node runner into its test glob, and leaves other paths as they are', () => {
  const node = pickRunner({ suite: 'node --test tests/calc', run: null, exists });
  assert.equal(scopeRunner(node, ['tests//']), 'node --test --test-reporter=tap "tests/**/*.test.mjs"');
  assert.equal(scopeRunner(node, ['tests/calc'], { isDir: () => true }), 'node --test --test-reporter=tap "tests/calc/**/*.test.mjs"');
  assert.equal(scopeRunner(node, ['/abs/a.test.mjs']), 'node --test --test-reporter=tap /abs/a.test.mjs');
  const other = { before: '', prefix: [{ raw: 'npx', text: 'npx' }, { raw: 'mocha', text: 'mocha' }], after: '', node: false };
  assert.equal(scopeRunner(other, ['tests/'], { isDir: () => true }), 'npx mocha tests/');
});

test('readSuite keeps an empty single-quoted word as an empty text', () => {
  const result = suite("node --test ''");
  assert.equal(result.ok, true);
  assert.deepEqual(result.paths, [{ raw: "''", text: '' }]);
});

test('literalPattern escapes a bracket, a brace, and the start of an extended pattern', () => {
  for (const [path, pattern] of [
    ['[id]/[x]', '[[]id]/[[]x]'],
    ['{a,b}{c}', '?a,b??c?'],
    ['+(x)+(y)', '[+](x)[+](y)'],
    ['@(x)', '[@](x)'],
    ['!(x)', '![(]x)'],
    ['a?(x)', 'a?[(]x)'],
    ['a*(x)', 'a*[(]x)'],
    ['a{(x}(', 'a?[(]x?[(]'],
  ]) {
    assert.equal(literalPattern(path), pattern, path);
  }
});

test('literalPattern leaves wildcards and characters that start no pattern as they are', () => {
  for (const path of ['tests/**/*.test.mjs', 'a?.test.mjs', 'a(x)', 'a+b@c!d', '+x(', '@', 'a]b', 'x)']) {
    assert.equal(literalPattern(path), path, path);
  }
});

test('scopeRunner escapes a file, a glob, and the folder part of a folder for a Node runner only', () => {
  const node = pickRunner({ suite: 'node --test tests/calc', run: null, exists });
  const tap = 'node --test --test-reporter=tap ';
  assert.equal(scopeRunner(node, ['[id]/a.test.mjs']), `${tap}"[[]id]/a.test.mjs"`);
  assert.equal(scopeRunner(node, ['[id]/*.test.mjs']), `${tap}"[[]id]/*.test.mjs"`);
  assert.equal(scopeRunner(node, ['{a}//']), `${tap}"?a?/**/*.test.mjs"`);
  assert.equal(scopeRunner(node, ['[id]'], { isDir: (path) => path === '[id]' }), `${tap}"[[]id]/**/*.test.mjs"`);
  const other = { before: '', prefix: [{ raw: 'npx', text: 'npx' }, { raw: 'mocha', text: 'mocha' }], after: '', node: false };
  assert.equal(scopeRunner(other, ['[id]/{a}/+(x).test.mjs']), 'npx mocha "[id]/{a}/+(x).test.mjs"');
});
