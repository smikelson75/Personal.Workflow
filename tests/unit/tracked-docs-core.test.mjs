import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTrackedDocsLine, TAG_RE } from '../../core/skills/pull-work/scripts/tracked-docs-core.mjs';

test('TAG_RE captures one slug or two slugs', () => {
  assert.equal(TAG_RE.exec('<!-- tracked-doc: alpha -->')[1], 'alpha');
  assert.equal(TAG_RE.exec('<!-- tracked-doc: alpha, beta-two -->')[1], 'alpha, beta-two');
});

test('TAG_RE refuses a missing space and text after the tag', () => {
  assert.equal(TAG_RE.test('<!-- tracked-doc:alpha -->'), false);
  assert.equal(TAG_RE.test('<!-- tracked-doc: alpha, beta-->'), false);
  assert.equal(TAG_RE.test('<!-- tracked-doc: alpha,beta -->'), false);
  assert.equal(TAG_RE.test('<!-- tracked-doc: alpha --> text'), false);
});

test('formatTrackedDocsLine names the slugs, or none, when no doc matched', () => {
  assert.equal(formatTrackedDocsLine(['alpha', 'beta'], [], []), 'Tracked Docs: none tagged for alpha, beta');
  assert.equal(formatTrackedDocsLine([], [], []), 'Tracked Docs: none tagged for none');
});

test('formatTrackedDocsLine lists refreshed docs, unchanged docs, or both', () => {
  const matched = ['a.md', 'b.md'];
  assert.equal(formatTrackedDocsLine(['alpha'], matched, matched), 'Tracked Docs: refreshed a.md, b.md');
  assert.equal(formatTrackedDocsLine(['alpha'], matched, []), 'Tracked Docs: unchanged a.md, b.md');
  assert.equal(formatTrackedDocsLine(['alpha'], matched, ['b.md']), 'Tracked Docs: refreshed b.md; unchanged a.md');
});

test('TAG_RE takes hyphenated and plain slugs in each place, only at the start of the line', () => {
  assert.equal(TAG_RE.test('<!-- tracked-doc: a-bc -->'), true);
  assert.equal(TAG_RE.test('<!-- tracked-doc: alpha, beta -->'), true);
  assert.equal(TAG_RE.test('text <!-- tracked-doc: alpha -->'), false);
});
