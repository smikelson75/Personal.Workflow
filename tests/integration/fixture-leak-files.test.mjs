import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isTestFile, literals, scanPath } from '../../.github/skills/pull-work/scripts/fixture-leak.mjs';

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
