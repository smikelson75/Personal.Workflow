import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandEntries, fromRoot, heldNames } from '../../core/skills/pull-work/scripts/lint-paths-core.mjs';

const FILES = ['src/b.mjs', 'src/a.mjs', 'src/deep/c.mjs', 'top.md'];
const under = (folder) => FILES.filter((file) => folder === '' || file.startsWith(`${folder}/`));
const disk = {
  kind: (path) => {
    const own = fromRoot(path).replace(/\/+$/, '');
    if (FILES.includes(own)) return 'other';
    return under(own).length > 0 ? 'folder' : null;
  },
  filesUnder: under,
};
const expand = (entries, ignoreCase = false) => expandEntries(entries, ignoreCase, disk);

test('a file entry and a plain name of nothing stay as written', () => {
  assert.deepEqual(expand(['top.md', 'gone/new.mjs']), ['top.md', 'gone/new.mjs']);
});

test('a folder entry becomes its files in order, with or without the last slash', () => {
  const files = ['src/a.mjs', 'src/b.mjs', 'src/deep/c.mjs'];
  assert.deepEqual(expand(['src']), files);
  assert.deepEqual(expand(['src/']), files);
});

test('a glob matches in the same case, and in another case only when case is ignored', () => {
  assert.deepEqual(expand(['*.md']), ['top.md']);
  assert.deepEqual(expand(['*.MD']), []);
  assert.deepEqual(expand(['*.MD'], true), ['top.md']);
});

test('a glob below a fixed folder reads only that folder', () => {
  const read = [];
  const filesUnder = (folder) => {
    read.push(folder);
    return under(folder);
  };
  const paths = expandEntries(['src/deep/*.mjs'], false, { kind: disk.kind, filesUnder });
  assert.deepEqual(paths, ['src/deep/c.mjs']);
  assert.deepEqual(read, ['src/deep']);
});

test('./ before an entry names the same file', () => {
  assert.deepEqual(expand(['./top.md']), ['./top.md']);
  assert.deepEqual(expand(['./src/*.mjs']), ['src/a.mjs', 'src/b.mjs']);
});

test('one file named by two entries is given once, as the first entry names it', () => {
  assert.deepEqual(expand(['./src/b.mjs', 'src']), ['./src/b.mjs', 'src/a.mjs', 'src/deep/c.mjs']);
});

test('heldNames prefers an exact name and gives each name once', () => {
  const names = ['Top.md', 'top.md'];
  assert.deepEqual(heldNames(names, ['top.md', './top.md'], true), ['top.md']);
});

test('heldNames matches another case only when case is ignored, and leaves out a missing name', () => {
  assert.deepEqual(heldNames(['Top.md'], ['top.md'], true), ['Top.md']);
  assert.deepEqual(heldNames(['Top.md'], ['top.md'], false), []);
  assert.deepEqual(heldNames(['Top.md'], ['gone.md'], true), []);
});

test('only leading ./ parts are taken off a path', () => {
  assert.equal(fromRoot('src./a.mjs'), 'src./a.mjs');
  assert.equal(fromRoot('.'), '');
  assert.equal(fromRoot('././a.mjs'), 'a.mjs');
  assert.equal(fromRoot('.//a.mjs'), 'a.mjs');
});

test('a folder below a folder is read with every last slash taken off', () => {
  assert.deepEqual(expand(['src/deep']), ['src/deep/c.mjs']);
  assert.deepEqual(expand(['src//']), ['src/a.mjs', 'src/b.mjs', 'src/deep/c.mjs']);
});

test('a file whose name holds a glob sign stays itself', () => {
  const filesUnder = () => ['odd?.md', 'odd1.md'];
  assert.deepEqual(expandEntries(['odd?.md'], false, { kind: () => 'other', filesUnder }), ['odd?.md']);
});
