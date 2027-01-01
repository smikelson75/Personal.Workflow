// Locked unit suite for the cases of P16 S04 that prove only which commit and which place the rules are read from. The
// source repository is an in-memory one, built from the same commits as in the old cases.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const core = await import('../../../core/tools/skill-review/src/skill-version-core.mjs').catch(() => ({}));

const START = '2026-11-26T10:00:00Z';
const MINUTE = 60_000;
const GH = (skill = 'incubate') => `.github/skills/${skill}/SKILL.md`;
const CORE = (skill = 'incubate') => `core/skills/${skill}/SKILL.md`;
const GH_RULES = '.github/user-interaction.md';
const CORE_RULES = 'core/user-interaction.md';

// ISO time `minutes` after START
const at = (minutes) => new Date(Date.parse(START) + minutes * MINUTE).toISOString();

const install = (source, minutes) => ({ version: source.slice(0, 7), source, at: at(minutes), contains: [] });

// Each commit: { label, files: {path: text | null}, minutes (commit time relative to START) }, as in the old file. A
// commit holds every file of the commits before it; null removes a file.
function buildSource(commits) {
  const shas = {};
  const trees = new Map();
  const log = [];
  const blobs = new Map();
  let files = {};
  for (const [i, c] of commits.entries()) {
    const sha = String(i + 1).repeat(40);
    files = Object.fromEntries(Object.entries({ ...files, ...c.files }).filter(([, text]) => text !== null));
    trees.set(sha, files);
    shas[c.label] = sha;
    log.unshift({ sha, timeMs: Date.parse(at(c.minutes ?? -10000 + i * 100)) });
  }
  const objectOf = (name) => {
    const colon = name.indexOf(':');
    const tree = trees.get(name.slice(0, colon)) ?? {};
    const path = name.slice(colon + 1);
    if (Object.hasOwn(tree, path)) {
      const oid = `blob of ${name}`;
      blobs.set(oid, tree[path]);
      return { oid, type: 'blob' };
    }
    const isFolder = Object.keys(tree).some((p) => p.startsWith(`${path}/`));
    return isFolder ? { oid: `tree of ${name}`, type: 'tree' } : null;
  };
  const repo = {
    objects: (names) => names.map((name) => objectOf(name)),
    text: (oid) => blobs.get(oid) ?? null,
    commits: () => log,
  };
  return { shas, repo };
}

// The version found for a Conversation that started at START and logged `text` 1 minute later.
function find({ commits, installs = () => [], text, skill = 'incubate' }) {
  const { shas, repo } = buildSource(commits);
  const record = { format: 2, installs: installs(shas) };
  const logged = { text, at: at(1) };
  const found = core.findSkillVersion({ record, start: START, logged, skill, addon: null, repo });
  return { found, v7: (label) => shas[label].slice(0, 7) };
}

test('[R181-02] an install from after the move gives both files of core/ at that commit', () => {
  const { found, v7 } = find({
    commits: [
      { label: 'A', files: { [GH()]: 'text of A', [GH_RULES]: 'rules of A' } },
      {
        label: 'B',
        files: { [GH()]: null, [GH_RULES]: null, [CORE()]: 'text of B', [CORE_RULES]: 'rules of B' },
      },
    ],
    installs: (s) => [install(s.B, -60)],
    text: 'text of B',
  });
  assert.deepEqual(found, { version: v7('B'), from: 'install', skillText: 'text of B', uiText: 'rules of B' });
});

test('[R181-04] a logged text that equals B and not the install commit A makes B the version', () => {
  const { found, v7 } = find({
    commits: [
      { label: 'A', files: { [GH()]: 'text of A', [GH_RULES]: 'rules of A' } },
      { label: 'B', files: { [GH()]: 'text of B', [GH_RULES]: 'rules of B' } },
    ],
    installs: (s) => [install(s.A, -60)],
    text: 'text of B',
  });
  assert.deepEqual(found, { version: v7('B'), from: 'skill-text', skillText: 'text of B', uiText: 'rules of B' });
});

test('[R181-05] a version that holds both places reads both files from core/', () => {
  const { found, v7 } = find({
    commits: [
      {
        label: 'D',
        files: {
          [GH()]: 'github text',
          [CORE()]: 'core text',
          [GH_RULES]: 'github rules',
          [CORE_RULES]: 'core rules',
        },
      },
    ],
    text: 'core text',
  });
  assert.equal(found.version, v7('D'));
  assert.equal(found.skillText, 'core text');
  assert.equal(found.uiText, 'core rules');
});

test('[R181-07] three commits with the same skill text: the newest one made before the logged text is the version', () => {
  const { found, v7 } = find({
    commits: [
      { label: 'F1', minutes: -3000, files: { [GH()]: 'same text', [GH_RULES]: 'rules of F1' } },
      { label: 'F2', minutes: -2000, files: { [GH_RULES]: 'rules of F2' } },
      { label: 'F3', minutes: 600, files: { [GH_RULES]: 'rules of F3' } },
    ],
    text: 'same text',
  });
  assert.equal(found.version, v7('F2'));
  assert.equal(found.uiText, 'rules of F2');
  assert.equal(found.from, 'skill-text');
});

test('[R181-08] a logged text with the base-directory line and ARGUMENTS matches a commit with frontmatter and CRLF', () => {
  const body = 'calc body line one\ncalc body line two';
  const { found, v7 } = find({
    skill: 'calc',
    commits: [
      {
        label: 'G0',
        files: {
          [GH('calc')]: '---\r\nname: calc\r\ndescription: old\r\n---\r\n\r\nolder calc body\r\n',
          [GH_RULES]: 'rules of G0',
        },
      },
      {
        label: 'G1',
        files: {
          [GH('calc')]:
            `---\r\nname: calc\r\ndescription: add things\r\n---\r\n\r\n${body.replaceAll('\n', '\r\n')}\r\n`,
          [GH_RULES]: 'rules of G1',
        },
      },
    ],
    text: `Base directory for this skill: /somewhere/calc\n\n${body}\n\nARGUMENTS: calc add tax`,
  });
  assert.equal(found.version, v7('G1'));
  assert.equal(found.uiText, 'rules of G1');
  assert.ok(found.skillText.replaceAll('\r\n', '\n').includes('calc body line two'));
  assert.equal(found.from, 'skill-text');
});

test('[R181-14] a logged text that is a commit text with one more paragraph gives no version', () => {
  const { found } = find({
    commits: [{ label: 'M1', files: { [GH()]: 'text of M1', [GH_RULES]: 'rules of M1' } }],
    text: 'text of M1\n\nAn extra paragraph the commit does not hold.',
  });
  assert.equal(found, null);
});
