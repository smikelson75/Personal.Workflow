import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/focused-lint.mjs';
const PLANNER = 'core/skills/work-planner/SKILL.md';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const REMINDER =
  'Reminder: no Lint Config at lint.workflow.json - the focused lint check is off; the node-esm code-style add-on turns it on.';

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

// stackLine null means the agent-instructions file has no Stack: statement.
function fixture(stackLine) {
  const repo = tempRepo();
  const stack = stackLine === null ? '' : `\n${stackLine}\n`;
  repo.write(AGENT_INSTRUCTIONS, `# Demo\n${stack}`);
  return repo;
}

function addLintSetup(repo, stackId) {
  repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write('.github/skills/acme-lint/SKILL.md', `# acme-lint\n\n- **Lint stack:** ${stackId}\n`);
  repo.write(
    '.github/skills/acme-lint/scripts/lint-check.mjs',
    "console.log(JSON.stringify({ files: [], errors: [], unformatted: [], exceptions: [], settings: [], cause: null }));\n",
  );
}

function remind(repo) {
  repo.commit('fixture');
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), 'remind'], {
    cwd: repo.dir,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `${heading} missing in ${path}`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex((line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(sectionLines, prefix) {
  const found = sectionLines.filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `expected exactly one line starting ${prefix}, found ${found.length}`);
  return found[0];
}

test('[R193-29] work-planner Preflight has one Lint setup line naming the ready command, exit 3, and Next, before Working Branch', () => {
  const line = only(section(PLANNER, '## Preflight'), '- Lint setup:');
  assert.ok(line.includes('focused-lint.mjs ready work-planner <slug>'), 'Lint setup line lacks the ready command');
  assert.ok(line.replace(/`/g, '').toLowerCase().includes('exit 3'), 'Lint setup line lacks exit 3');
  assert.ok(line.includes('Next'), 'Lint setup line lacks Next');
  const all = lines(PLANNER);
  const preflight = all.findIndex((l) => l.startsWith('## Preflight'));
  const branch = all.findIndex((l) => l.startsWith('## Working Branch'));
  assert.notEqual(branch, -1, '## Working Branch missing');
  assert.ok(preflight < branch, '## Preflight does not stand before ## Working Branch');
});

test('[R199-03] remind prints the one reminder line in a node-esm repository with no Lint Config', () => {
  for (const stackLine of ['Stack: node-esm', 'Stack: csharp, node-esm']) {
    const repo = fixture(stackLine);
    try {
      const res = remind(repo);
      assert.equal(res.status, 0, `${stackLine}: ${res.stderr}`);
      assert.deepEqual(outLines(res.stdout), [REMINDER], stackLine);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R199-04] remind prints nothing on another stack, with no Stack line, or with a Lint Config', () => {
  const cases = [
    { name: 'csharp without Lint Config', stackLine: 'Stack: csharp', config: false },
    { name: 'no Stack line without Lint Config', stackLine: null, config: false },
    { name: 'node-esm with Lint Config', stackLine: 'Stack: node-esm', config: true },
  ];
  for (const { name, stackLine, config } of cases) {
    const repo = fixture(stackLine);
    try {
      if (config) addLintSetup(repo, 'node-esm');
      const res = remind(repo);
      assert.equal(res.status, 0, `${name}: ${res.stderr}`);
      assert.equal(res.stdout, '', name);
      assert.equal(res.stderr, '', name);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R199-05] work-planner names focused-lint.mjs remind on one line only, as step 0 of Plan mode', () => {
  const named = lines(PLANNER).filter((line) => line.includes('focused-lint.mjs remind'));
  assert.equal(named.length, 1, `expected one line naming focused-lint.mjs remind, found ${named.length}`);
  assert.ok(named[0].startsWith('0. Lint reminder:'), 'the line does not start with "0. Lint reminder:"');
  const firstStep = section(PLANNER, '### Plan').find((line) => /^\d+[a-z]?\. /.test(line));
  assert.equal(firstStep, named[0], 'the line is not the first step of ### Plan');
});
