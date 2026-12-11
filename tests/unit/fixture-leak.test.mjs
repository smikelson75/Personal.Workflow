import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cardSection,
  isContractLiteral,
  isTestFile,
  literals,
  scanPath,
} from '../../.github/skills/pull-work/scripts/fixture-leak.mjs';

test('a literal with a flag token, a path separator, a file name, an identifier or a labelled prefix is a contract string', () => {
  for (const lit of [
    'run --diff-filter=AMR now',
    '-x marker',
    'reports/mutation.log',
    'a\\b',
    'stryker.config.json',
    'MUTATION_CONFIG_KEY',
    'stop reason: missing card',
  ]) {
    assert.equal(isContractLiteral(lit), true, lit);
  }
});

test('a plain sentence of fixture data is not a contract string', () => {
  assert.equal(isContractLiteral('Alice Example total'), false);
  assert.equal(isContractLiteral('hello there, friend'), false);
  assert.equal(isContractLiteral('3 apples'), false);
});

test('isTestFile matches test and spec names and test directories only', () => {
  assert.equal(isTestFile('src/total.test.mjs'), true);
  assert.equal(isTestFile('src/total.spec.ts'), true);
  assert.equal(isTestFile('tests/x.mjs'), true);
  assert.equal(isTestFile('src/__tests__/y.mjs'), true);
  assert.equal(isTestFile('src\\test\\z.mjs'), true);
  assert.equal(isTestFile('src/total.mjs'), false);
  assert.equal(isTestFile('src/testing/total.mjs'), false);
});

test('cardSection returns the lines from the card heading up to the next level-two heading', () => {
  const phase = '# P1\n\n## S02 - first\n\n- Goal: one.\n\n## S03 - second\n\n- Goal: two.\n';
  assert.equal(cardSection(phase, 'S02'), '## S02 - first\n\n- Goal: one.\n');
  assert.equal(cardSection(phase, 'S03'), '## S03 - second\n\n- Goal: two.\n');
  assert.equal(cardSection(phase, 'S09'), '');
});

test('literals keeps quoted strings of code files and whole trimmed lines of other files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fixture-leak-unit-'));
  try {
    const code = join(dir, 'a.test.mjs');
    writeFileSync(code, "import x from 'skipme';\nconst v = \"Alice Example\";\nconst w = `${a} tpl`;\n");
    assert.deepEqual(literals(code), ['Alice Example']);
    const text = join(dir, 'fixture.txt');
    writeFileSync(text, '  Bob Example line  \nshort\n');
    assert.deepEqual(literals(text), ['Bob Example line']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a literal with a flag token only counts when the token is one or two dashes then a letter', () => {
  assert.equal(isContractLiteral('call it with --force please'), true);
  assert.equal(isContractLiteral('call it with -f please'), true);
  assert.equal(isContractLiteral('call it with ---f please'), false);
  assert.equal(isContractLiteral('call it with -5 please'), false);
  assert.equal(isContractLiteral('call it with - please'), false);
  assert.equal(isContractLiteral('call it with a-b please'), false);
});

test('a file name is one unspaced word, a dot and an extension', () => {
  assert.equal(isContractLiteral('2024-report.csv'), true);
  assert.equal(isContractLiteral('3d-model.stl'), true);
  assert.equal(isContractLiteral('2024 report.csv'), false);
  assert.equal(isContractLiteral('2024-report.csv extra'), false);
  assert.equal(isContractLiteral('2024-report.csv!'), false);
  assert.equal(isContractLiteral('2024abcd'), false);
  assert.equal(isContractLiteral('2024-report.'), false);
  assert.equal(isContractLiteral('.env'), false);
});

test('an identifier starts with a letter or underscore and continues with word characters, dots and dashes', () => {
  assert.equal(isContractLiteral('Build-step_2'), true);
  assert.equal(isContractLiteral('_lead'), true);
  assert.equal(isContractLiteral('v1.2.3-rc'), true);
  assert.equal(isContractLiteral('trailing!'), false);
  assert.equal(isContractLiteral('1abc2'), false);
  assert.equal(isContractLiteral('two words'), false);
});

test('a labelled message is a letters-and-spaces label, a colon and a space', () => {
  assert.equal(isContractLiteral('Error: something broke here'), true);
  assert.equal(isContractLiteral('Re-run: nothing changed'), true);
  assert.equal(isContractLiteral('Note:no space after colon'), false);
  assert.equal(isContractLiteral('3 apples: and pears'), false);
  assert.equal(isContractLiteral(' lead space: and more'), false);
  assert.equal(isContractLiteral('1st place: winner'), false);
});

test('isTestFile reads only directory segments as test directories, and any matching one', () => {
  assert.equal(isTestFile('src/tests'), false);
  assert.equal(isTestFile('tests/src/x.mjs'), true);
  assert.equal(isTestFile('src/tests/deep/x.mjs'), true);
  assert.equal(isTestFile('src/mytests/x.mjs'), false);
});

test('cardSection finds a card on the first line and returns nothing when the phase has no card heading', () => {
  assert.equal(cardSection('## S02 - first\nbody', 'S02'), '## S02 - first\nbody');
  assert.equal(cardSection('# P1\nplain\nlast', 'S01'), '');
  assert.equal(cardSection('## S02 - first\r\nbody\r\n## S03 - next\r\nx', 'S02'), '## S02 - first\nbody');
});

test('cardSection matches a whole card id followed by a space', () => {
  assert.equal(cardSection('## S021 - other\nx', 'S02'), '');
  assert.equal(cardSection('### S02 - nested\nx', 'S02'), '');
});

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'fixture-leak-unit-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('literals treats only listed code extensions, in any letter case, as code', () => {
  withDir((dir) => {
    const exts = ['c', 'cc', 'cpp', 'cs', 'go', 'java', 'js', 'jsx', 'kt', 'mjs', 'cjs', 'php', 'ps1', 'py', 'rb', 'rs', 'swift', 'ts', 'tsx', 'MJS', 'Py'];
    for (const ext of exts) {
      const file = join(dir, `x.${ext}`);
      writeFileSync(file, 'const a = "Alice Example";\nplain line text here\n');
      assert.deepEqual(literals(file), ['Alice Example'], ext);
    }
    for (const ext of ['json', 'cfg', 'tsv', 'md', 'txt', 'mjsx', 'xjs', 'jsonc']) {
      const file = join(dir, `y.${ext}`);
      writeFileSync(file, 'const a = "Alice Example";\nplain line text here\n');
      assert.deepEqual(literals(file), ['const a = "Alice Example";', 'plain line text here'], ext);
    }
  });
});

test('literals skips import, export-from, using, include, from-import and require lines only', () => {
  withDir((dir) => {
    const file = join(dir, 'a.mjs');
    writeFileSync(
      file,
      [
        "import a from 'skipped import one';",
        "   import b from 'skipped import two';",
        "export { c } from 'skipped export one';",
        "export * from 'skipped export two';",
        "export {d} from 'skipped export three';",
        'using Alias = "skipped using literal";',
        '#include "skipped include.h"',
        "from some.module import 'skipped from import'",
        "const e = require('skipped require call');",
        "export const f = 'kept export literal';",
        "export default 'kept default literal';",
        "const importer = 'kept importer literal';",
        "const usingValue = 'kept using literal';",
        "const g = prerequire('kept prerequire literal');",
        "const require = 'kept require word';",
        "run(); import 'kept mid-line literal';",
        "const fromx = 'kept from word' // from some import",
        '',
      ].join('\n'),
    );
    assert.deepEqual(literals(file), [
      'kept export literal',
      'kept default literal',
      'kept importer literal',
      'kept using literal',
      'kept prerequire literal',
      'kept require word',
      'kept mid-line literal',
      'kept from word',
    ]);
  });
});

test('literals keeps strings of at least eight characters after trimming, and no template substitutions', () => {
  withDir((dir) => {
    const file = join(dir, 'a.mjs');
    writeFileSync(
      file,
      [
        'const a = "1234567";',
        'const b = "12345678";',
        'const c = "  abcdef  ";',
        'const d = "  abcdefgh  ";',
        'const e = `has ${x} inside`;',
        'const f = "no $ brace here";',
        'const g = "esc \\" quote";',
        '',
      ].join('\n'),
    );
    assert.deepEqual(literals(file), ['12345678', '  abcdefgh  ', 'no $ brace here', 'esc \\" quote']);
  });
});

test('literals of a non-code file trims each line and drops short and duplicate lines', () => {
  withDir((dir) => {
    const file = join(dir, 'f.txt');
    writeFileSync(file, '  1234567  \r\n12345678\r\n  12345678\r\nline ${x} here\r\n');
    assert.deepEqual(literals(file), ['12345678']);
  });
});

test('an absolute src path under a tests parent outside the working folder is still scanned', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fixture-leak-unit-'));
  const saved = process.cwd();
  try {
    const app = join(dir, 'tests', 'app');
    mkdirSync(join(app, 'src'), { recursive: true });
    const product = join(app, 'src', 'x.mjs');
    writeFileSync(product, "const a = 'Alice Example';\n");
    process.chdir(app);
    assert.equal(isTestFile(scanPath(product)), false);
    assert.equal(isTestFile(scanPath(join('src', 'x.mjs'))), false);
    assert.equal(isTestFile(scanPath(product, app)), false);
  } finally {
    process.chdir(saved);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a file under tests inside the working folder is still skipped, and a test-named file is a test anywhere', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fixture-leak-unit-'));
  const saved = process.cwd();
  try {
    const app = join(dir, 'app');
    mkdirSync(join(app, 'tests'), { recursive: true });
    const inner = join(app, 'tests', 'y.mjs');
    writeFileSync(inner, "const b = 'Bob Example';\n");
    process.chdir(app);
    assert.equal(isTestFile(scanPath(inner)), true);
    assert.equal(isTestFile(scanPath(join('tests', 'y.mjs'))), true);
    const named = join(dir, 'outside', 'z.test.mjs');
    mkdirSync(join(dir, 'outside'), { recursive: true });
    writeFileSync(named, "const c = 'Carol Example';\n");
    assert.equal(isTestFile(scanPath(named)), true);
    assert.equal(isTestFile(scanPath(join(app, 'src', 'w.spec.ts'))), true);
  } finally {
    process.chdir(saved);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scanPath gives the path relative to the working folder when the file is inside it, else the path as given', () => {
  const cwd = join(tmpdir(), 'scan-path-cwd');
  const inside = join(cwd, 'src', '..', 'src', 'x.mjs');
  assert.equal(scanPath(inside, cwd), join('src', 'x.mjs'));
  assert.equal(scanPath(join('src', '..', 'src', 'x.mjs'), cwd), join('src', 'x.mjs'));
  const outside = join(tmpdir(), 'scan-path-other', '..', 'scan-path-other', 'f.mjs');
  assert.equal(scanPath(outside, cwd), outside);
  assert.equal(scanPath(join('..', 'scan-path-other', 'f.mjs'), cwd), join('..', 'scan-path-other', 'f.mjs'));
});

test('scanPath returns the path as given when it is the working folder itself', () => {
  const cwd = join(tmpdir(), 'scan-path-cwd');
  const same = join(cwd, 'sub', '..');
  assert.equal(scanPath(same, cwd), same);
  assert.equal(scanPath(cwd, cwd), cwd);
});

test('scanPath returns the path as given for another drive', { skip: process.platform !== 'win32' }, () => {
  const other = 'D:/scan-path/../scan-path/f.mjs';
  assert.equal(scanPath(other, 'C:\\scan-path-cwd'), other);
});
