import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardDoneWhen,
  codeSpan,
  codeSpans,
  foldPath,
  globRegex,
  hasNodeRunner,
  isNodeRunner,
  materialize,
  prefixOf,
  quoteArg,
  scan,
  segments,
  tokenize,
  touchesNested,
  withTap,
} from '../../core/skills/pull-work/scripts/gate-core.mjs';

test('touchesNested matches a nested path, a path under it, and a folder above it', () => {
  assert.equal(touchesNested('nested/fix', ['nested/fix']), true);
  assert.equal(touchesNested('nested/fix/a.txt', ['nested/fix']), true);
  assert.equal(touchesNested('nested', ['nested/fix']), true);
  assert.equal(touchesNested('src', ['src/a.mjs/deep']), true);
});

test('touchesNested does not match a sibling that shares a name prefix', () => {
  assert.equal(touchesNested('src/ab', ['src/a']), false);
  assert.equal(touchesNested('src/a', ['src/ab']), false);
});

test('touchesNested is false for an empty list', () => {
  assert.equal(touchesNested('src/a', []), false);
});

test('touchesNested drops trailing slashes on both sides', () => {
  assert.equal(touchesNested('nested/fix/', ['nested/fix']), true);
  assert.equal(touchesNested('nested/fix', ['nested/fix//']), true);
  assert.equal(touchesNested('nested/fix/a.txt', ['nested/fix//']), true);
  assert.equal(touchesNested('nested//', ['nested/fix/']), true);
  assert.equal(touchesNested('src/ab/', ['src/a/']), false);
});

test('touchesNested matches case variants of a path when case is ignored', () => {
  assert.equal(touchesNested('lib/a.mjs', ['lib/A.mjs'], true), true);
  assert.equal(touchesNested('lib/a.mjs', ['lib/A.mjs/deep'], true), true);
  assert.equal(touchesNested('LIB/A.mjs/x.txt', ['lib/a.mjs/'], true), true);
  assert.equal(touchesNested('lib/ab', ['LIB/A'], true), false);
});

test('touchesNested keeps case variants apart when case matters', () => {
  assert.equal(touchesNested('lib/a.mjs', ['lib/A.mjs'], false), false);
  assert.equal(touchesNested('lib/a.mjs', ['lib/A.mjs/deep'], false), false);
  assert.equal(touchesNested('LIB/A.mjs/x.txt', ['lib/a.mjs/'], false), false);
  assert.equal(touchesNested('lib/A.mjs', ['lib/A.mjs/deep'], false), true);
});

test('foldPath changes case only when case is ignored', () => {
  assert.equal(foldPath('Lib/A.mjs', true), 'lib/a.mjs');
  assert.equal(foldPath('Lib/A.mjs', false), 'Lib/A.mjs');
});

test('tokenize splits outside double quotes and removes the quotes', () => {
  assert.deepEqual(tokenize('  node --test "a b/*.mjs"  --name="x y" '), [
    { text: 'node', quoted: false },
    { text: '--test', quoted: false },
    { text: 'a b/*.mjs', quoted: true },
    { text: '--name=x y', quoted: false },
  ]);
  assert.deepEqual(tokenize(''), []);
});

test('hasNodeRunner finds a Node test runner in any segment of a chain', () => {
  assert.equal(hasNodeRunner('npm run build && node --test a/'), true);
  assert.equal(hasNodeRunner('npx mocha "test/**/*.js"'), false);
});

test('quoteArg quotes only a path that needs it', () => {
  assert.equal(quoteArg('a/b.mjs'), 'a/b.mjs');
  assert.equal(quoteArg('a b'), '"a b"');
  assert.throws(() => quoteArg('a"b'), /cannot quote/);
});

test('withTap removes every reporter form, including a path destination', () => {
  assert.equal(
    withTap('node --test-reporter-destination ./out.txt --test --test-reporter ./r.mjs a.mjs'),
    'node --test --test-reporter=tap a.mjs',
  );
});

test('withTap leaves other segments and quoted && untouched', () => {
  assert.equal(
    withTap('npm  run x --test-reporter=spec && node --test --test-name-pattern="a && b" a.mjs'),
    'npm  run x --test-reporter=spec && node --test --test-reporter=tap --test-name-pattern="a && b" a.mjs',
  );
});

test('an unterminated quote runs to the end of the command', () => {
  assert.deepEqual(tokenize('node "a b'), [
    { text: 'node', quoted: false },
    { text: 'a b', quoted: true },
  ]);
});

test('only node programs are treated as the node runner', () => {
  assert.equal(withTap('mytool --test a.mjs'), 'mytool --test a.mjs');
  assert.equal(withTap(''), '');
});

test('withTap never splits on && inside a closed or unterminated quote', () => {
  for (const command of ['echo "x && node --test y"', 'echo "x && node --test y']) {
    assert.equal(withTap(command), command);
  }
});

test('withTap keeps the argument that follows a reporter written with =', () => {
  assert.equal(withTap('node --test --test-reporter=spec a.mjs'), 'node --test --test-reporter=tap a.mjs');
});

test('a spaced Node option value stays in the runner prefix', () => {
  for (const option of ['--import', '--require', '-r', '--loader', '--experimental-loader', '--env-file']) {
    assert.equal(
      withTap(`node ${option} "a b.mjs" --test t/`),
      `node ${option} "a b.mjs" --test --test-reporter=tap t/`,
    );
  }
});

for (const option of [
  '--test-name-pattern',
  '--test-skip-pattern',
  '--test-shard',
  '--test-coverage-include',
  '--test-coverage-exclude',
  '--env-file-if-exists',
  '--test-global-setup',
  '--experimental-config-file',
  '--watch-path',
  '--localstorage-file',
]) {
  test(`a spaced ${option} value stays in the runner prefix before and after --test`, () => {
    assert.equal(withTap(`node --test ${option} "a b" t/`), `node --test --test-reporter=tap ${option} "a b" t/`);
  });
}

test('before --test a path after any option written without = is that option value', () => {
  for (const option of ['--unlisted-option', '-C']) {
    assert.equal(withTap(`node ${option} "a b" --test t/`), `node ${option} "a b" --test --test-reporter=tap t/`);
  }
});

test('a script before --test is not a Node runner', () => {
  assert.equal(withTap('node run.mjs --test a.mjs'), 'node run.mjs --test a.mjs');
  assert.equal(withTap('node -r ./hook.mjs run.mjs --test'), 'node -r ./hook.mjs run.mjs --test');
});

test('a quoted "--test" after -- is a script name, not a --test flag of the runner', () => {
  const command = 'node -- "--test" run.mjs';
  assert.equal(withTap(command), command);
});

test('cardDoneWhen returns undefined, null, or the Done when text of the Card', () => {
  const phase = [
    '## S01 - One',
    '- **Done when:** `a` exits 0',
    '## S10 - Ten',
    '- **Kind:** build',
    '## S11 - Eleven',
    '- **Done when:** `b` exits 0',
    '',
  ].join('\n');
  assert.equal(cardDoneWhen(phase, 'S01'), '`a` exits 0');
  assert.equal(cardDoneWhen(phase, 'S10'), null);
  assert.equal(cardDoneWhen(phase, 'S1'), undefined);
  assert.equal(cardDoneWhen(phase, 'S09'), undefined);
  assert.equal(cardDoneWhen(phase, 'S11'), '`b` exits 0');
});

test('cardDoneWhen does not read a Done when line past the next Card heading', () => {
  const phase = ['## S01 - One', '- **Kind:** build', '## S02 - Two', '- **Done when:** `x` exits 0'].join('\n');
  assert.equal(cardDoneWhen(phase, 'S01'), null);
});

test('cardDoneWhen reads a Done when line that ends the file', () => {
  const phase = ['## S01 - One', '- **Done when:** `a` exits 0'].join('\n');
  assert.equal(cardDoneWhen(phase, 'S01'), '`a` exits 0');
});

test('cardDoneWhen reads only a line that starts as a Done when bullet, wherever it is in the Card', () => {
  const phase = [
    '## S01 - One',
    '- **Goal:** print the - **Done when:** line',
    '  - **Done when:** `nested` exits 0',
    '- **Done when:** `a` exits 0',
  ].join('\n');
  assert.equal(cardDoneWhen(phase, 'S01'), '`a` exits 0');
});

test('cardDoneWhen never returns part of a Done when line', () => {
  const line = '`a` exits 0 and `b` exits 0';
  const found = cardDoneWhen(`## S01 - One\n- **Done when:** ${line}`, 'S01');
  assert.ok(found === null || found === line);
});

test('cardDoneWhen reads a whole Done when line that holds U+2028, U+2029, or U+000D', () => {
  for (const separator of ['\u2028', '\u2029', '\u000D']) {
    const line = `\`a\` exits 0${separator}and \`b\` exits 0`;
    assert.equal(cardDoneWhen(`## S01 - One\n- **Done when:** ${line}\n`, 'S01'), line);
  }
});

test('materialize drops a placeholder that has nothing after it, with or without an option', () => {
  assert.deepEqual(materialize('`tool run {regression-exclude}`', null), ['tool run']);
  assert.deepEqual(materialize('`tool run --skip={regression-exclude}`', null), ['tool run']);
});

test('materialize removes all whitespace before a dropped placeholder', () => {
  assert.deepEqual(materialize('`tool run  {regression-exclude}`', null), ['tool run']);
});

test('materialize returns each backticked span in order and fills or drops the exclude option', () => {
  const doneWhen =
    '`node --test --test-skip-pattern="{regression-exclude}" "t/*.mjs"` exits 0, and `node -e "1"` exits 0';
  assert.deepEqual(materialize(doneWhen, 'R1-01'), [
    'node --test --test-reporter=tap --test-skip-pattern="R1-01" "t/*.mjs"',
    'node -e "1"',
  ]);
  assert.deepEqual(materialize(doneWhen, null), ['node --test --test-reporter=tap "t/*.mjs"', 'node -e "1"']);
});

test('materialize removes the exclude span wherever the command spells it, keeping the rest of the text', () => {
  const span = '--grep "<regex>" --invert';
  assert.deepEqual(materialize('`tool  --grep "{regression-exclude}" --invert  "a  b"`', null, span), ['tool  "a  b"']);
  assert.deepEqual(materialize('`tool run  --grep "{regression-exclude}" --invert`', null, span), ['tool run']);
  assert.deepEqual(materialize('`tool --grep "{regression-exclude}" --invert`', 'R1-01', span), [
    'tool --grep "R1-01" --invert',
  ]);
});

test('materialize reads <ids> in the exclude span like <regex>', () => {
  const span = '--grep "<ids>" --invert';
  assert.deepEqual(materialize('`tool --grep "{regression-exclude}" --invert a.mjs`', null, span), ['tool a.mjs']);
  assert.deepEqual(materialize('`tool --grep "{regression-exclude}" --invert`', 'R1-01', span), [
    'tool --grep "R1-01" --invert',
  ]);
});

test('materialize falls back to the token rule when the command does not spell the exclude span', () => {
  assert.deepEqual(materialize('`tool --skip "{regression-exclude}" a.mjs`', null, '--grep "<regex>"'), ['tool a.mjs']);
});

test('materialize still drops the option without an exclude span when the command holds the word undefined', () => {
  assert.deepEqual(materialize('`tool undefined {regression-exclude}`', null), ['tool undefined']);
});

test('materialize keeps an escaped trailing space in the argument after the removed exclude span', () => {
  assert.deepEqual(
    materialize('`tool --grep "{regression-exclude}" --invert dir\\ `', null, '--grep "<regex>" --invert'),
    ['tool dir\\ '],
  );
});

test('materialize drops the flag before a placeholder value only when that flag takes no = value', () => {
  assert.deepEqual(materialize('`tool -x "{regression-exclude}" a.mjs`', null), ['tool a.mjs']);
  assert.deepEqual(materialize('`tool --a=1 {regression-exclude} a.mjs`', null), ['tool --a=1 a.mjs']);
  assert.deepEqual(materialize('`tool run {regression-exclude} a.mjs`', null), ['tool run a.mjs']);
});

test('materialize keeps the flag before a placeholder token that is its own = option', () => {
  assert.deepEqual(materialize('`tool --bail --skip="{regression-exclude}" a.mjs`', null), ['tool --bail a.mjs']);
});

test('materialize leaves a command without the placeholder as written', () => {
  assert.deepEqual(materialize("`tool -e 'a  b'`", null), ["tool -e 'a  b'"]);
});

test('materialize returns an empty array when the text has no backticked span', () => {
  assert.deepEqual(materialize('the note is written', null), []);
});

test('codeSpans closes a fence only at a run of the same length', () => {
  assert.deepEqual(codeSpans('`` a`b `` and `c``d` end'), ['a`b', 'c``d']);
  assert.deepEqual(codeSpans('no spans'), []);
});

test('codeSpans reads an unmatched run as literal text and resumes after it', () => {
  assert.deepEqual(codeSpans('``a `b` c'), ['b']);
  assert.deepEqual(codeSpans('`a'), []);
  assert.deepEqual(codeSpans('````'), []);
});

test('codeSpans strips one space from each end only when both are there and the content is not all spaces', () => {
  assert.deepEqual(codeSpans('`  a  ` ` b` `c ` `  `'), [' a ', ' b', 'c ', '  ']);
});

test('codeSpan fences longer than the longest backtick run in the text', () => {
  assert.equal(codeSpan('a b'), '`a b`');
  assert.equal(codeSpan('a`b'), '`` a`b ``');
  assert.equal(codeSpan('`a``b'), '``` `a``b ```');
  for (const text of ['a b', 'a`b', '`a``b', 'a`']) assert.deepEqual(codeSpans(codeSpan(text)), [text]);
});

test('a quoted --test or a quoted option is still read as a Node runner flag', () => {
  assert.equal(withTap('node "--test" a.mjs'), 'node "--test" --test-reporter=tap a.mjs');
  assert.equal(withTap('node --no-warnings "--test" a.mjs'), 'node --no-warnings "--test" --test-reporter=tap a.mjs');
  assert.equal(
    withTap('node "--no-warnings" "--test" a.mjs'),
    'node "--no-warnings" "--test" --test-reporter=tap a.mjs',
  );
});

test('a token after -- is the script, so a --test after -- is not the runner flag', () => {
  for (const command of ['node -- --test a.mjs', 'node -- "--test" a.mjs', 'node --no-warnings -- --test a.mjs']) {
    assert.equal(withTap(command), command);
  }
});

test('a path after a flag written without a value is the script, not the flag value', () => {
  assert.equal(withTap('node --no-unlisted-flag run.mjs --test'), 'node --no-unlisted-flag run.mjs --test');
});

test('each listed Node flag that takes no value makes the next path the script', () => {
  const flags = [
    '--enable-source-maps',
    '--expose-gc',
    '--inspect',
    '--inspect-brk',
    '--inspect-wait',
    '--watch',
    '--watch-preserve-output',
    '--preserve-symlinks',
    '--preserve-symlinks-main',
    '--throw-deprecation',
    '--pending-deprecation',
    '--trace-deprecation',
    '--trace-warnings',
    '--trace-uncaught',
    '--trace-exit',
    '--permission',
    '--cpu-prof',
    '--heap-prof',
    '--experimental-strip-types',
    '--experimental-transform-types',
    '--experimental-vm-modules',
    '--experimental-test-coverage',
    '--experimental-test-module-mocks',
    '--test-only',
    '--test-force-exit',
    '--test-update-snapshots',
  ];
  for (const flag of flags) {
    const command = `node ${flag} run.mjs --test`;
    assert.equal(withTap(command), command, flag);
  }
});

test('segments, scan, prefixOf, and isNodeRunner read one segment of a suite', () => {
  const [first, second] = segments('npm run build && node --test "a && b/*.mjs"');
  assert.equal(first, 'npm run build');
  const tokens = scan(second);
  assert.deepEqual(
    tokens.map((token) => token.text),
    ['node', '--test', 'a && b/*.mjs'],
  );
  assert.deepEqual(
    prefixOf(tokens).map((token) => token.raw),
    ['node', '--test'],
  );
  assert.equal(isNodeRunner(tokens), true);
  assert.equal(isNodeRunner(scan(first)), false);
});

test('prefixOf keeps the value of each Node option that takes a value in the prefix', () => {
  const options = [
    '--import',
    '--require',
    '-r',
    '--loader',
    '--experimental-loader',
    '--env-file',
    '--test-name-pattern',
    '--test-skip-pattern',
    '--test-shard',
    '--test-coverage-include',
    '--test-coverage-exclude',
    '--env-file-if-exists',
    '--test-global-setup',
    '--experimental-config-file',
    '--watch-path',
    '--localstorage-file',
  ];
  for (const option of options) {
    const tokens = tokenize(`node --test ${option} ./value.mjs tests/a.test.mjs`);
    assert.deepEqual(
      prefixOf(tokens).map((token) => token.text),
      ['node', '--test', option, './value.mjs'],
      option,
    );
  }
});

test('prefixOf for a Node program never ends the prefix at an option, even a quoted one', () => {
  const tokens = tokenize('node "--import=./x.mjs" --test tests/a.test.mjs');
  assert.deepEqual(
    prefixOf(tokens).map((token) => token.text),
    ['node', '--import=./x.mjs', '--test'],
  );
  assert.equal(isNodeRunner(tokens), true);
});

test('prefixOf for another program ends at the first path-like word, never at an option or a plain word', () => {
  const tokens = tokenize('npm --reporter=a.b test run tests/a.test.mjs');
  assert.deepEqual(
    prefixOf(tokens).map((token) => token.text),
    ['npm', '--reporter=a.b', 'test', 'run'],
  );
});

test('isNodeRunner takes node.exe and a full path to it as the Node program', () => {
  assert.equal(isNodeRunner(scan('node.exe --test tests/a.test.mjs')), true);
  assert.equal(isNodeRunner(scan('C:\\tools\\node.exe --test tests/a.test.mjs')), true);
  assert.equal(isNodeRunner(scan('nodex --test tests/a.test.mjs')), false);
});

test('quoteArg uses single quotes for a path with a dollar sign or backtick, and double quotes for other paths', () => {
  assert.equal(quoteArg('a$b'), "'a$b'");
  assert.equal(quoteArg('a`b c'), "'a`b c'");
  assert.equal(quoteArg('a b'), '"a b"');
  assert.equal(quoteArg("it's"), '"it\'s"');
});

test('quoteArg throws for a double quote, and for a single quote together with a dollar sign or backtick', () => {
  assert.throws(() => quoteArg('a"b'), { message: 'cannot quote a"b for both POSIX sh and PowerShell' });
  assert.throws(() => quoteArg("a'$b"), { message: "cannot quote a'$b for both POSIX sh and PowerShell" });
  assert.throws(() => quoteArg("a'`b"), /cannot quote/);
});

test('quoteArg double-quotes a path with a typographic single quote alone, and throws when it also needs single quotes', () => {
  for (const quote of ['\u2018', '\u2019', '\u201A', '\u201B']) {
    assert.equal(quoteArg(`list${quote}s.test.mjs`), `"list${quote}s.test.mjs"`);
    assert.equal(quoteArg(`a${quote}b c`), `"a${quote}b c"`);
    assert.throws(() => quoteArg(`a${quote}$b`), /cannot quote/);
    assert.throws(() => quoteArg(`a${quote}\`b`), /cannot quote/);
    assert.throws(() => quoteArg(`a${quote}\u201Cb`), /cannot quote/);
  }
  assert.throws(() => quoteArg("a'\u2019\u201Cb"), /cannot quote/);
});

test('quoteArg single-quotes a path with a typographic double quote, and throws when it also holds a single quote', () => {
  for (const quote of ['\u201C', '\u201D', '\u201E']) {
    assert.equal(quoteArg(`a${quote}b.test.mjs`), `'a${quote}b.test.mjs'`);
    assert.equal(quoteArg(`a${quote}$b`), `'a${quote}$b'`);
    assert.throws(() => quoteArg(`a${quote}'b`), /cannot quote/);
  }
});

test('prefixOf for another program ends at a path-like value of a Node option, and keeps a plain word after --', () => {
  const valued = tokenize('jest --require ./setup.js tests/a.test.js');
  assert.deepEqual(
    prefixOf(valued).map((token) => token.text),
    ['jest', '--require'],
  );
  const plainAfter = tokenize('runner run -- plain tests/a.test.js');
  assert.deepEqual(
    prefixOf(plainAfter).map((token) => token.text),
    ['runner', 'run', '--', 'plain'],
  );
});

test('scan keeps a paired single-quoted span whole and reads an unpaired quote as a character', () => {
  assert.deepEqual(
    scan("node --test --test-name-pattern='sum  adds' a.mjs").map((token) => token.raw),
    ['node', '--test', "--test-name-pattern='sum  adds'", 'a.mjs'],
  );
  assert.deepEqual(
    scan("it's a.mjs").map((token) => token.raw),
    ["it's", 'a.mjs'],
  );
});

test('materialize leaves a command with no placeholder as written when no IDs are excluded', () => {
  assert.deepEqual(materialize('`tool  run   a.mjs`', null), ['tool  run   a.mjs']);
  assert.deepEqual(materialize('`tool  run   a.mjs`', null, '--grep "<regex>"'), ['tool  run   a.mjs']);
});

test('globRegex keeps * and ? within one name, dot names included', () => {
  assert.equal(globRegex('src/*.mjs').test('src/a.mjs'), true);
  assert.equal(globRegex('src/*.mjs').test('src/.a.mjs'), true);
  assert.equal(globRegex('src/*.mjs').test('src/deep/a.mjs'), false);
  assert.equal(globRegex('src/a?.mjs').test('src/ab.mjs'), true);
  assert.equal(globRegex('src/a?.mjs').test('src/a/.mjs'), false);
});

test('globRegex reads **/ as any number of folders and a closing ** as anything', () => {
  const below = globRegex('tests/**/*.mjs');
  assert.equal(below.test('tests/a.mjs'), true);
  assert.equal(below.test('tests/.hidden/deep/a.mjs'), true);
  assert.equal(below.test('tests-old/a.mjs'), false);
  assert.equal(globRegex('src/**').test('src/deep/a.mjs'), true);
});

test('globRegex reads every other character as itself and matches the whole path', () => {
  for (const folder of ['app/[id]', 'app/{a,b}', 'app/+(x)', 'app/a.b^$|']) {
    assert.equal(globRegex(`${folder}/*.mjs`).test(`${folder}/a.mjs`), true, folder);
  }
  assert.equal(globRegex('app/[id]/*.mjs').test('app/i/a.mjs'), false);
  assert.equal(globRegex('a.*').test('ab.mjs'), false);
  assert.equal(globRegex('src/*').test('lib/src/a'), false);
});
