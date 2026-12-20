import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const CLI = join(repoRoot, '.github', 'tools', 'skill-review', 'bin', 'skill-review.mjs');
const NOW = '2026-11-29T12:00:00Z';
const START = '2026-11-26T10:00:00Z';
const NO_SKILL_TEXT = 'Skill text not found in the Conversation Log.';
const INSTALLED_UI = 'installed question rules';

// ISO time `minutes` after `startIso`
function at(startIso, minutes) {
  return new Date(Date.parse(startIso) + minutes * 60000).toISOString();
}

function git(cwd, env, ...args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function reviewRecord(installs = []) {
  return { format: 2, deep: {}, handoffs: [], observations: [], causes: [], installs, nextObservation: 1, nextCause: 1 };
}

const install = (source, minutes) => ({ version: String(source).slice(0, 7), source, at: at(START, minutes), contains: [] });

// Each commit: { label, files: {path: text | null}, minutes (commit time relative to START), branch? }.
// A commit with `branch` is made on that branch, then `main` is checked out again.
function buildSource(dir, commits) {
  mkdirSync(dir, { recursive: true });
  git(dir, {}, 'init', '-b', 'main');
  git(dir, {}, 'config', 'core.autocrlf', 'false');
  const shas = {};
  commits.forEach((c, i) => {
    const when = at(START, c.minutes ?? -10000 + i * 100);
    const env = { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when };
    if (c.branch) git(dir, {}, 'checkout', '-b', c.branch);
    for (const [path, text] of Object.entries(c.files)) {
      if (text === null) rmSync(join(dir, path), { force: true });
      else put(join(dir, path), text);
    }
    git(dir, {}, 'add', '-A');
    git(dir, env, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', c.label);
    shas[c.label] = git(dir, {}, 'rev-parse', 'HEAD').trim();
    if (c.branch) git(dir, {}, 'checkout', 'main');
  });
  return shas;
}

// conv: { id, harness: 'copilot' | 'claude', kind: 'slash' | 'tool' | 'none', text, raw?, skill? }
function makeFixture({ commits, installs = () => [], convs, addon = null, skill = 'incubate' }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'sr-p16s04-')));
  const home = join(root, 'home');
  const proj = join(root, 'proj');
  const src = join(root, 'source');
  const copilot = join(root, 'copilot');
  const claude = join(root, 'claude');

  mkdirSync(home, { recursive: true });
  git(home, {}, 'init', '-b', 'main');
  git(home, {}, 'config', 'core.autocrlf', 'false');
  for (const s of new Set(convs.map((c) => c.skill ?? skill))) {
    if (addon) put(join(home, '.workflow-core', 'language-addons', addon, s, 'SKILL.md'), `# ${s}\n`);
    else put(join(home, '.claude', 'skills', s, 'SKILL.md'), `# ${s}\n`);
  }
  put(join(home, '.workflow-core', 'user-interaction.md'), INSTALLED_UI);

  mkdirSync(proj, { recursive: true });
  git(proj, {}, 'init', '-b', 'main');
  put(join(proj, 'README.md'), 'proj\n');
  git(proj, {}, 'add', '-A');
  git(proj, {}, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');

  const shas = buildSource(src, commits);
  put(join(home, 'skill-review', 'review-record.json'), JSON.stringify(reviewRecord(installs(shas)), null, 2) + '\n');
  git(home, {}, 'add', '-A');
  git(home, {}, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'init');

  mkdirSync(join(copilot, 'session-state'), { recursive: true });
  mkdirSync(join(claude, 'projects', 'p'), { recursive: true });
  for (const c of convs) {
    const sk = c.skill ?? skill;
    const logged = c.raw ?? `Base directory for this skill: ${join(home, '.claude', 'skills', sk)}\n\n${c.text}`;
    if (c.harness === 'copilot') {
      const invoked = { name: sk };
      if (c.kind !== 'none') invoked.content = c.text;
      const rows = [
        [0, 'session.start', { sessionId: c.id, context: { cwd: proj } }],
        [0, 'user.message', { content: 'start the work' }],
        [1, 'skill.invoked', invoked],
        [3, 'assistant.message', { content: 'ok' }],
        [6, 'assistant.message', { content: 'done' }],
      ];
      const body = rows
        .map(([min, type, data], i) => JSON.stringify({ type, data, id: `e${i + 1}`, timestamp: at(START, min), parentId: null }))
        .join('\n');
      put(join(copilot, 'session-state', c.id, 'events.jsonl'), `${body}\n`);
    } else {
      const rec = (type, min, content) => JSON.stringify({ type, cwd: proj, timestamp: at(START, min), message: { role: type, content } });
      const rows = [];
      if (c.kind === 'tool') {
        rows.push(rec('user', 0, 'start the work'));
        rows.push(rec('assistant', 1, [{ type: 'tool_use', id: 'tu1', name: 'Skill', input: { skill: sk } }]));
        rows.push(rec('user', 1, [{ type: 'text', text: logged }]));
      } else {
        rows.push(rec('user', 0, `<command-name>/${sk}</command-name>\n<command-args>go</command-args>`));
        rows.push(rec('user', 1, logged));
      }
      rows.push(rec('assistant', 3, [{ type: 'text', text: 'ok' }]));
      put(join(claude, 'projects', 'p', `${c.id}.jsonl`), `${rows.join('\n')}\n`);
    }
  }

  const env = {
    ...process.env,
    WORKFLOW_HOME: home,
    SKILL_REVIEW_NOW: NOW,
    SKILL_REVIEW_COPILOT_HOME: copilot,
    SKILL_REVIEW_CLAUDE_HOME: claude,
    SKILL_REVIEW_SOURCE: src,
    TZ: 'UTC',
  };
  const outFor = (c) => join(root, 'out', c.id);
  return {
    root, shas,
    run(c = convs[0]) {
      const res = spawnSync(
        process.execPath,
        [CLI, 'review-input', c.skill ?? skill, c.harness, c.id, '--out', outFor(c)],
        { cwd: proj, encoding: 'utf8', env },
      );
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l !== '');
      return { status: res.status, lines, stdout: `${res.stdout ?? ''}${res.stderr ?? ''}` };
    },
    file(name, c = convs[0]) {
      return readFileSync(join(outFor(c), name), 'utf8');
    },
    meta(c = convs[0]) {
      return JSON.parse(readFileSync(join(outFor(c), 'meta.json'), 'utf8'));
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const COPILOT = (n, text, extra = {}) => ({ id: `a1b2c3d4-0000-4000-8000-0000000000${n}`, harness: 'copilot', kind: 'copilot', text, ...extra });
const GH = (skill = 'incubate') => `.github/skills/${skill}/SKILL.md`;
const CORE = (skill = 'incubate') => `core/skills/${skill}/SKILL.md`;
const v7 = (sha) => sha.slice(0, 7);

function expectVersion(fx, res, sha) {
  assert.equal(res.status, 0, res.stdout);
  assert.ok(res.lines.includes(`skill version: ${v7(sha)}`), res.stdout);
  assert.equal(fx.meta().skillVersion, v7(sha));
}

function expectUnknown(fx, res) {
  assert.equal(res.status, 0, res.stdout);
  assert.ok(res.lines.includes('skill version: unknown'), res.stdout);
  assert.equal(fx.meta().skillVersion, null);
  assert.equal(fx.meta().versionFrom, null);
}

test('[R181-01] an install from before the move gives both files of .github/ at the install commit', () => {
  const fx = makeFixture({
    commits: [
      { label: 'A', files: { [GH()]: 'text of A', '.github/user-interaction.md': 'rules of A' } },
      { label: 'B', files: { [GH()]: null, '.github/user-interaction.md': null, [CORE()]: 'text of B', 'core/user-interaction.md': 'rules of B' } },
    ],
    installs: (s) => [install(s.A, -60)],
    convs: [COPILOT('01', 'text of A')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.A);
    assert.equal(fx.file('skill.md').trim(), 'text of A');
    assert.equal(fx.file('user-interaction.md').trim(), 'rules of A');
    const m = fx.meta();
    assert.equal(m.versionFrom, 'install');
    assert.equal(m.questionRules, 'version');
    assert.equal(m.skillText, 'version');
  } finally {
    fx.cleanup();
  }
});

test('[R181-02] an install from after the move gives both files of core/ at that commit', () => {
  const fx = makeFixture({
    commits: [
      { label: 'A', files: { [GH()]: 'text of A', '.github/user-interaction.md': 'rules of A' } },
      { label: 'B', files: { [GH()]: null, '.github/user-interaction.md': null, [CORE()]: 'text of B', 'core/user-interaction.md': 'rules of B' } },
    ],
    installs: (s) => [install(s.B, -60)],
    convs: [COPILOT('02', 'text of B')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.B);
    assert.equal(fx.file('skill.md').trim(), 'text of B');
    assert.equal(fx.file('user-interaction.md').trim(), 'rules of B');
    assert.equal(fx.meta().versionFrom, 'install');
  } finally {
    fx.cleanup();
  }
});

test('[R181-03] with no install records, the logged text names the commit and its question rules', () => {
  const fx = makeFixture({
    commits: [
      { label: 'C1', files: { [GH()]: 'text of C1', '.github/user-interaction.md': 'rules of C1' } },
      { label: 'C2', files: { [GH()]: 'text of C2', '.github/user-interaction.md': 'rules of C2' } },
      { label: 'C3', files: { [GH()]: 'text of C3', '.github/user-interaction.md': 'rules of C3' } },
    ],
    convs: [COPILOT('03', 'text of C2')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.C2);
    assert.equal(fx.file('skill.md').trim(), 'text of C2');
    assert.equal(fx.file('user-interaction.md').trim(), 'rules of C2');
    const m = fx.meta();
    assert.equal(m.versionFrom, 'skill-text');
    assert.equal(m.questionRules, 'version');
    assert.equal(m.skillText, 'version');
  } finally {
    fx.cleanup();
  }
});

test('[R181-04] a logged text that equals B and not the install commit A makes B the version', () => {
  const fx = makeFixture({
    commits: [
      { label: 'A', files: { [GH()]: 'text of A', '.github/user-interaction.md': 'rules of A' } },
      { label: 'B', files: { [GH()]: 'text of B', '.github/user-interaction.md': 'rules of B' } },
    ],
    installs: (s) => [install(s.A, -60)],
    convs: [COPILOT('04', 'text of B')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.B);
    assert.equal(fx.file('skill.md').trim(), 'text of B');
    assert.equal(fx.file('user-interaction.md').trim(), 'rules of B');
    assert.equal(fx.meta().versionFrom, 'skill-text');
  } finally {
    fx.cleanup();
  }
});

test('[R181-05] a version that holds both places reads both files from core/', () => {
  const fx = makeFixture({
    commits: [
      {
        label: 'D',
        files: {
          [GH()]: 'github text',
          [CORE()]: 'core text',
          '.github/user-interaction.md': 'github rules',
          'core/user-interaction.md': 'core rules',
        },
      },
    ],
    convs: [COPILOT('05', 'core text')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.D);
    assert.equal(fx.file('skill.md').trim(), 'core text');
    assert.equal(fx.file('user-interaction.md').trim(), 'core rules');
  } finally {
    fx.cleanup();
  }
});

test('[R181-06] an install commit without the skill and a logged text that equals no commit gives unknown and exits 0', () => {
  const fx = makeFixture({
    commits: [
      { label: 'E0', files: { 'notes.txt': 'no skill here' } },
      { label: 'E1', files: { [GH()]: 'text of E1', '.github/user-interaction.md': 'rules of E1' } },
    ],
    installs: (s) => [install(s.E0, -60)],
    convs: [COPILOT('06', 'text that no commit holds')],
  });
  try {
    const res = fx.run();
    expectUnknown(fx, res);
    assert.equal(fx.file('skill.md').trim(), 'text that no commit holds');
    assert.equal(fx.file('user-interaction.md'), INSTALLED_UI);
    const m = fx.meta();
    assert.equal(m.questionRules, 'installed');
    assert.equal(m.skillText, 'log');
  } finally {
    fx.cleanup();
  }
});

test('[R181-07] three commits with the same skill text: the newest one made before the logged text is the version', () => {
  const fx = makeFixture({
    commits: [
      { label: 'F1', minutes: -3000, files: { [GH()]: 'same text', '.github/user-interaction.md': 'rules of F1' } },
      { label: 'F2', minutes: -2000, files: { '.github/user-interaction.md': 'rules of F2' } },
      { label: 'F3', minutes: 600, files: { '.github/user-interaction.md': 'rules of F3' } },
    ],
    convs: [COPILOT('07', 'same text')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.F2);
    assert.equal(fx.file('user-interaction.md').trim(), 'rules of F2');
    assert.equal(fx.meta().versionFrom, 'skill-text');
  } finally {
    fx.cleanup();
  }
});

test('[R181-08] a Claude Code log with the base-directory line and ARGUMENTS matches a commit with frontmatter and CRLF', () => {
  const body = 'calc body line one\ncalc body line two';
  const fx = makeFixture({
    skill: 'calc',
    commits: [
      { label: 'G0', files: { [GH('calc')]: '---\r\nname: calc\r\ndescription: old\r\n---\r\n\r\nolder calc body\r\n', '.github/user-interaction.md': 'rules of G0' } },
      {
        label: 'G1',
        files: {
          [GH('calc')]: `---\r\nname: calc\r\ndescription: add things\r\n---\r\n\r\n${body.replace(/\n/g, '\r\n')}\r\n`,
          '.github/user-interaction.md': 'rules of G1',
        },
      },
    ],
    convs: [
      {
        id: 'c1a2b3c4-0000-4000-8000-000000000008',
        harness: 'claude',
        kind: 'slash',
        skill: 'calc',
        text: body,
        raw: `Base directory for this skill: /somewhere/calc\n\n${body}\n\nARGUMENTS: calc add tax`,
      },
    ],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.G1);
    assert.equal(fx.file('user-interaction.md').trim(), 'rules of G1');
    assert.ok(fx.file('skill.md').replace(/\r\n/g, '\n').includes('calc body line two'));
    assert.equal(fx.meta().versionFrom, 'skill-text');
  } finally {
    fx.cleanup();
  }
});

test('[R181-09] an install commit that is not in the history gives way to the commit on main that the logged text equals', () => {
  const fx = makeFixture({
    commits: [
      { label: 'H1', files: { [GH()]: 'text of H1', '.github/user-interaction.md': 'rules of H1' } },
      { label: 'H2', files: { [GH()]: 'text of H2', '.github/user-interaction.md': 'rules of H2' } },
    ],
    installs: () => [install('1234567890abcdef1234567890abcdef12345678', -60)],
    convs: [COPILOT('09', 'text of H1')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.H1);
    assert.equal(fx.file('skill.md').trim(), 'text of H1');
    assert.equal(fx.file('user-interaction.md').trim(), 'rules of H1');
    assert.equal(fx.meta().versionFrom, 'skill-text');
  } finally {
    fx.cleanup();
  }
});

test('[R181-10] a Language Add-on skill is read from language-addons/ and its question rules from core/', () => {
  const addonPath = (name) => `language-addons/acme-stack/acme-skill/${name}`;
  const fx = makeFixture({
    skill: 'acme-skill',
    addon: 'acme-stack',
    commits: [
      { label: 'I0', files: { [addonPath('SKILL.md')]: 'addon text v1', '.github/user-interaction.md': 'old rules' } },
      {
        label: 'I1',
        files: {
          [addonPath('SKILL.md')]: 'addon text v2',
          '.github/user-interaction.md': null,
          [CORE()]: 'core skill text',
          'core/user-interaction.md': 'core rules',
        },
      },
    ],
    convs: [COPILOT('10', 'addon text v2')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.I1);
    assert.equal(fx.file('skill.md').trim(), 'addon text v2');
    assert.equal(fx.file('user-interaction.md').trim(), 'core rules');
    assert.equal(fx.meta().versionFrom, 'skill-text');
  } finally {
    fx.cleanup();
  }
});

test('[R181-11] a log with no skill text uses the install commit, or gives unknown and the fixed skill.md line', () => {
  const commits = [
    { label: 'J1', files: { [GH()]: 'text of J1', '.github/user-interaction.md': 'rules of J1' } },
    { label: 'J2', files: { [GH()]: 'text of J2', '.github/user-interaction.md': 'rules of J2' } },
  ];
  const withInstall = makeFixture({ commits, installs: (s) => [install(s.J1, -60)], convs: [COPILOT('11', 'unused', { kind: 'none' })] });
  try {
    const res = withInstall.run();
    expectVersion(withInstall, res, withInstall.shas.J1);
    assert.equal(withInstall.file('skill.md').trim(), 'text of J1');
    assert.equal(withInstall.file('user-interaction.md').trim(), 'rules of J1');
    assert.equal(withInstall.meta().versionFrom, 'install');
  } finally {
    withInstall.cleanup();
  }
  const without = makeFixture({ commits, convs: [COPILOT('12', 'unused', { kind: 'none' })] });
  try {
    const res = without.run();
    expectUnknown(without, res);
    assert.equal(without.file('skill.md'), NO_SKILL_TEXT);
    const m = without.meta();
    assert.equal(m.skillText, 'none');
    assert.equal(m.questionRules, 'installed');
  } finally {
    without.cleanup();
  }
});

test('[R181-12] a logged text that equals only a commit on another branch gives unknown', () => {
  const fx = makeFixture({
    commits: [
      { label: 'K1', files: { [GH()]: 'text of K1', '.github/user-interaction.md': 'rules of K1' } },
      { label: 'K2', branch: 'side', files: { [GH()]: 'text only on side' } },
    ],
    convs: [COPILOT('13', 'text only on side')],
  });
  try {
    const res = fx.run();
    expectUnknown(fx, res);
    assert.equal(fx.file('skill.md').trim(), 'text only on side');
    assert.equal(fx.file('user-interaction.md'), INSTALLED_UI);
  } finally {
    fx.cleanup();
  }
});

test('[R181-13] a version with no user-interaction.md at its place gives an empty file, not the other place', () => {
  const fx = makeFixture({
    commits: [
      { label: 'L1', files: { [CORE()]: 'text of L1', '.github/user-interaction.md': 'rules at the other place' } },
    ],
    convs: [COPILOT('14', 'text of L1')],
  });
  try {
    const res = fx.run();
    expectVersion(fx, res, fx.shas.L1);
    assert.equal(fx.file('skill.md').trim(), 'text of L1');
    assert.equal(fx.file('user-interaction.md'), '');
    const m = fx.meta();
    assert.equal(m.questionRules, 'none');
    assert.equal(m.skillText, 'version');
  } finally {
    fx.cleanup();
  }
});

test('[R181-14] a logged text that is a commit text with one more paragraph gives unknown', () => {
  const fx = makeFixture({
    commits: [
      { label: 'M1', files: { [GH()]: 'text of M1', '.github/user-interaction.md': 'rules of M1' } },
    ],
    convs: [COPILOT('15', 'text of M1\n\nAn extra paragraph the commit does not hold.')],
  });
  try {
    const res = fx.run();
    expectUnknown(fx, res);
    assert.ok(fx.file('skill.md').includes('An extra paragraph the commit does not hold.'));
    assert.equal(fx.file('user-interaction.md'), INSTALLED_UI);
  } finally {
    fx.cleanup();
  }
});

test('[Q-version-found] five Conversations of both Harnesses each show the commit their logged text came from', () => {
  const commits = ['T1', 'T2', 'T3', 'T4', 'T5'].map((label) => ({
    label,
    files: { [GH()]: `text of ${label}`, '.github/user-interaction.md': `rules of ${label}` },
  }));
  const convs = [
    { id: 'c1a2b3c4-0000-4000-8000-000000000101', harness: 'claude', kind: 'slash', text: 'text of T1' },
    { id: 'c1a2b3c4-0000-4000-8000-000000000102', harness: 'claude', kind: 'slash', text: 'text of T3' },
    { id: 'c1a2b3c4-0000-4000-8000-000000000103', harness: 'claude', kind: 'tool', text: 'text of T5' },
    COPILOT('104', 'text of T2'),
    COPILOT('105', 'text of T4'),
  ];
  const labels = ['T1', 'T3', 'T5', 'T2', 'T4'];
  const fx = makeFixture({ commits, convs });
  try {
    convs.forEach((c, i) => {
      const res = fx.run(c);
      assert.equal(res.status, 0, res.stdout);
      const sha = fx.shas[labels[i]];
      assert.ok(res.lines.includes(`skill version: ${v7(sha)}`), `${c.harness} ${labels[i]}: ${res.stdout}`);
      assert.equal(fx.meta(c).skillVersion, v7(sha));
      assert.equal(fx.file('user-interaction.md', c).trim(), `rules of ${labels[i]}`);
    });
  } finally {
    fx.cleanup();
  }
});
