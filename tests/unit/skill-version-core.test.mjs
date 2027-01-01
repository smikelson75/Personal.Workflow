import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSkillVersion } from '../../core/tools/skill-review/src/skill-version-core.mjs';

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);
const START = '2026-03-10T00:00:00Z';
const LOGGED_AT = '2026-03-09T00:00:00Z';

// `files` maps `<commit>:<path>` to a text; `null` is a blob that cannot be read. A path ending in `/` is a tree.
function memoryRepo(files, commits = []) {
  const calls = { objects: [], commits: 0 };
  return {
    calls,
    objects(names) {
      calls.objects.push(names);
      return names.map((name) => {
        if (`${name}/` in files) return { oid: name, type: 'tree' };
        return name in files ? { oid: name, type: 'blob' } : null;
      });
    },
    text: (oid) => files[oid],
    commits() {
      calls.commits += 1;
      return commits;
    },
  };
}

const core = (sha, text, ui = 'ui') => ({
  [`${sha}:core/skills/`]: '',
  [`${sha}:core/skills/s/SKILL.md`]: text,
  [`${sha}:core/user-interaction.md`]: ui,
});
const installs = (...list) => ({ installs: list.map(([at, source]) => ({ at, source })) });
const find = (repo, over = {}) =>
  findSkillVersion({
    record: installs(['2026-03-01T00:00:00Z', OLD]),
    start: START,
    logged: null,
    skill: 's',
    addon: null,
    repo,
    ...over,
  });
const commitAt = (sha, iso) => ({ sha, timeMs: Date.parse(iso) });
const both = () => ({ ...core(OLD, 'old'), ...core(NEW, 'new') });
const history = [commitAt(NEW, '2026-03-05T00:00:00Z'), commitAt(OLD, '2026-03-01T00:00:00Z')];

test('the newest install at or before start wins, as 7 characters', () => {
  const repo = memoryRepo(both());
  const record = installs(['2026-03-01T00:00:00Z', OLD], [START, NEW], ['2026-03-02T00:00:00Z', OLD]);
  assert.deepEqual(find(repo, { record }), { version: 'bbbbbbb', from: 'install', skillText: 'new', uiText: 'ui' });
  assert.equal(repo.calls.objects.length, 1);
  assert.equal(repo.calls.commits, 0);
});

test('later, badly dated and textless installs are passed over', () => {
  const record = installs(
    ['2026-03-01T00:00:00Z', OLD],
    ['2026-03-11T00:00:00Z', NEW],
    ['never', NEW],
    ['2026-03-05T00:00:00Z', 7],
  );
  assert.equal(find(memoryRepo(both()), { record }).version, 'aaaaaaa');
});

test('a source that is no commit hash is never passed to the repo', () => {
  const repo = memoryRepo(both());
  assert.equal(find(repo, { record: installs(['2026-03-01T00:00:00Z', '--all']) }), null);
  assert.deepEqual(repo.calls.objects, []);
});

test('no install applies without a dated start or without installs', () => {
  for (const over of [{ start: 'never' }, { record: {} }, { record: null }]) {
    const repo = memoryRepo(both());
    assert.equal(find(repo, over), null);
    assert.deepEqual(repo.calls.objects, []);
  }
});

test('an install that differs from the logged text gives way to the matching commit', () => {
  const repo = memoryRepo(both(), history);
  const got = find(repo, { logged: { text: 'new', at: LOGGED_AT } });
  assert.deepEqual(got, { version: 'bbbbbbb', from: 'skill-text', skillText: 'new', uiText: 'ui' });
  assert.equal(repo.calls.objects.length, 2);
  assert.equal(repo.calls.commits, 1);
});

test('an install that matches the logged text needs no commits', () => {
  const repo = memoryRepo(both(), history);
  assert.equal(find(repo, { logged: { text: 'old', at: LOGGED_AT } }).from, 'install');
  assert.equal(repo.calls.commits, 0);
});

test('without a usable install, only a logged text finds a version', () => {
  const repo = memoryRepo(both(), history);
  assert.equal(find(repo, { record: {} }), null);
  assert.equal(repo.calls.commits, 0);
  assert.equal(find(repo, { record: {}, logged: { text: 'old', at: LOGGED_AT } }).version, 'aaaaaaa');
  assert.equal(find(repo, { record: {}, logged: { text: 'other', at: LOGGED_AT } }), null);
});

test('no commit at or before the logged time asks for no objects', () => {
  const repo = memoryRepo(both(), history);
  assert.equal(find(repo, { record: {}, logged: { text: 'old', at: '2026-01-01T00:00:00Z' } }), null);
  assert.deepEqual(repo.calls.objects, []);
});

test('core/ wins over .github/ when a commit has both, and .github/ serves the rest', () => {
  const github = { [`${OLD}:.github/skills/s/SKILL.md`]: 'gh', [`${OLD}:.github/user-interaction.md`]: 'gh-ui' };
  assert.equal(find(memoryRepo({ ...github, ...core(OLD, 'old') })).skillText, 'old');
  const got = find(memoryRepo(github));
  assert.deepEqual([got.skillText, got.uiText], ['gh', 'gh-ui']);
});

test('an add-on path is used before and after the move', () => {
  const addon = 'language-addons/x/s/SKILL.md';
  const before = { [`${OLD}:${addon}`]: 'addon', [`${OLD}:.github/user-interaction.md`]: 'gh-ui' };
  const first = find(memoryRepo(before), { addon });
  assert.deepEqual([first.skillText, first.uiText], ['addon', 'gh-ui']);
  const after = { ...core(OLD, 'placed'), [`${OLD}:${addon}`]: 'addon' };
  const second = find(memoryRepo(after), { addon });
  assert.deepEqual([second.skillText, second.uiText], ['addon', 'ui']);
  assert.equal(find(memoryRepo(core(OLD, 'placed')), { addon }), null);
});

test('question rules missing at their place or unreadable are null', () => {
  const files = core(OLD, 'old');
  delete files[`${OLD}:core/user-interaction.md`];
  files[`${OLD}:.github/user-interaction.md`] = 'elsewhere';
  assert.equal(find(memoryRepo(files)).uiText, null);
  assert.equal(find(memoryRepo(core(OLD, 'old', null))).uiText, null);
});

test('objects and commits that fail give null', () => {
  const logged = { text: 'old', at: LOGGED_AT };
  assert.equal(find({ ...memoryRepo(both(), history), objects: () => null }, { logged }), null);
  assert.equal(find({ ...memoryRepo(both()), commits: () => null }, { record: {}, logged }), null);
});

test('a skill blob whose text is null is passed over', () => {
  const files = { ...core(OLD, 'old'), ...core(NEW, null) };
  assert.equal(find(memoryRepo(files), { record: installs([LOGGED_AT, NEW]) }), null);
  const got = find(memoryRepo(files, history), { record: {}, logged: { text: 'old', at: LOGGED_AT } });
  assert.equal(got.version, 'aaaaaaa');
});

test('a source that only begins or ends like a commit hash is never passed to the repo', () => {
  for (const source of [`--output=${OLD}`, `${OLD} --all`]) {
    const repo = memoryRepo(both());
    assert.equal(find(repo, { record: installs(['2026-03-01T00:00:00Z', source]) }), null);
    assert.deepEqual(repo.calls.objects, []);
  }
});

test('an entry of installs that is null is passed over', () => {
  const record = { installs: [null, ...installs(['2026-03-01T00:00:00Z', OLD]).installs] };
  assert.equal(find(memoryRepo(both()), { record }).version, 'aaaaaaa');
});

test('without an add-on skill, no add-on name is looked up', () => {
  const repo = memoryRepo(both());
  find(repo);
  assert.deepEqual(
    repo.calls.objects.flat().filter((name) => name.endsWith(':null')),
    [],
  );
});
