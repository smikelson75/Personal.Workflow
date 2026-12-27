import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, read, repoRoot, tempRepo } from '../../support/harness.mjs';

const GUARD = 'core/hooks/scripts/guard-locked-tests.mjs';
const GUARD_PATH = '.github/hooks/scripts/guard-locked-tests.mjs';
const PULL = 'core/skills/pull-work/SKILL.md';
const PLANNER = 'core/skills/work-planner/SKILL.md';
const ENGINEERS = ['core/agents/junior-engineer.agent.md', 'core/agents/senior-engineer.agent.md'];
const LOCKED = 'tests/acceptance/add.test.mjs';

const SENIOR = 'senior-engineer';
const JUNIOR = 'junior-engineer';

const waitReason = (command, agent) =>
  `${command} is not allowed for ${agent}. Run the command with a timeout above its expected length, ` +
  "or start it in the background and wait for the Harness's completion notice. " +
  'This is not a stop: continue the Card.';

const copyReason = (command, agent) =>
  `${command} is not allowed for ${agent}. Do not compare with a copy of the repository: ` +
  "run only the tests of the Card's Done when, and name other tests at risk in your report. " +
  'This is not a stop: continue the Card.';

function withRepo(body) {
  const repo = tempRepo();
  try {
    body(repo, realpathSync.native(repo.dir));
  } finally {
    repo.cleanup();
  }
}

// The hook input of the Card's Base line. An `agent` of null leaves agent_type out.
function shellInput(cwd, command, agent = SENIOR) {
  return {
    tool_name: 'Bash',
    tool_input: { command },
    ...(agent === null ? {} : { agent_type: agent }),
    agent_id: 'a1',
    cwd,
  };
}

// The hook only reads the command text; no command below is ever executed.
function guard(cwd, input) {
  return spawnSync(process.execPath, [join(repoRoot, GUARD)], {
    cwd,
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
  });
}

// Asserts the denial shape in both places and returns the reason.
function denialReason(res, label) {
  assert.equal(res.status, 0, `${label}: ${res.stderr}`);
  const out = JSON.parse(res.stdout);
  assert.equal(out.permissionDecision, 'deny', `${label} must be denied, got ${res.stdout}`);
  assert.equal(out.hookSpecificOutput?.hookEventName, 'PreToolUse', label);
  assert.equal(out.hookSpecificOutput?.permissionDecision, 'deny', label);
  assert.equal(
    out.hookSpecificOutput?.permissionDecisionReason,
    out.permissionDecisionReason,
    `${label}: both reasons are the same`,
  );
  return out.permissionDecisionReason;
}

function assertAllowed(res, label) {
  assert.equal(res.status, 0, `${label}: ${res.stderr}`);
  assert.equal(res.stdout, '{}', `${label} must be allowed`);
}

const commandLabel = (command, agent = SENIOR) => `command ${JSON.stringify(command)} by ${agent ?? 'no agent'}`;

test('[R211-01] sleep and Start-Sleep are denied to an engineer with the whole reason', () => {
  withRepo((_repo, dir) => {
    const cases = [
      ['cd /c/Projects/calc && sleep 170; cat out.log', 'sleep', SENIOR],
      ['Start-Sleep -Seconds 60', 'Start-Sleep', JUNIOR],
    ];
    for (const [command, name, agent] of cases) {
      const label = commandLabel(command, agent);
      const reason = denialReason(guard(dir, shellInput(dir, command, agent)), label);
      assert.equal(reason, waitReason(name, agent), label);
    }
  });
});

test('[R211-02] git archive and git clone are denied, and the first denied command is named', () => {
  withRepo((_repo, dir) => {
    const archive = 'd=$(mktemp -d) && git archive HEAD | tar -x -C "$d"';
    const archiveReason = denialReason(guard(dir, shellInput(dir, archive)), commandLabel(archive));
    assert.equal(archiveReason, copyReason('git archive', SENIOR), commandLabel(archive));

    const clone = 'git clone . ../copy; sleep 5';
    const cloneReason = denialReason(guard(dir, shellInput(dir, clone)), commandLabel(clone));
    assert.ok(cloneReason.startsWith('git clone is not allowed'), `${commandLabel(clone)}: ${cloneReason}`);
  });
});

test('[R211-03] a denied command is found wherever a command starts and however it is spelled', () => {
  const cases = [
    ['until [ -f done.txt ]; do sleep 5; done', 'sleep'],
    ['git -C ../calc clone . /tmp/base', 'git clone'],
    ['git -c core.pager=cat --git-dir "../my repo/.git" archive HEAD', 'git archive'],
    ['SLEEP 5', 'sleep'],
    ['sleep.exe 5', 'sleep'],
    ['Git.exe Clone . x', 'git clone'],
    ['x=$(sleep 1)', 'sleep'],
    ['{ sleep 1; }', 'sleep'],
    ['`sleep 1`', 'sleep'],
    ['npm test & sleep 5', 'sleep'],
    ['npm test || sleep 5', 'sleep'],
    ['if true; then sleep 1; else sleep 2; fi', 'sleep'],
    ['npm test\n  sleep 5', 'sleep'],
    ['cat <<EOF\nnotes\nEOF\nsleep 5', 'sleep'],
    ['Set-Location C:\\calc\\; Start-Sleep 5', 'Start-Sleep'],
    ['Set-Location "C:\\calc\\"; Start-Sleep 5', 'Start-Sleep'],
    ['echo $((1<<n))\nsleep 5', 'sleep'],
  ];
  withRepo((_repo, dir) => {
    for (const [command, name] of cases) {
      const label = commandLabel(command);
      const reason = denialReason(guard(dir, shellInput(dir, command)), label);
      assert.ok(reason.startsWith(`${name} is not allowed for ${SENIOR}.`), `${label}: ${reason}`);
    }
  });
});

test('[R211-04] a denied name that starts no command is allowed', () => {
  const body = "sleep 5\nit's a note\nsleep 5";
  const commands = [
    'grep -rn "sleep 5" src',
    'git commit -m "drop git clone; sleep"',
    'git log --grep archive',
    'git -C archive status',
    'node sleep.mjs',
    'sleep-test 5',
    'echo do sleep 5',
    'echo ${sleep}',
    "echo 'first line\nsleep 5'",
    `cat <<EOF\n${body}\nEOF`,
    `$note = @'\n${body}\n'@`,
  ];
  withRepo((_repo, dir) => {
    for (const command of commands) {
      assertAllowed(guard(dir, shellInput(dir, command)), commandLabel(command));
    }
  });
});

test('[R211-05] the main session and every other agent name are allowed', () => {
  const agents = [null, 'phase-lead', 'test-author', `plugin:${SENIOR}`, 'Senior-Engineer'];
  withRepo((_repo, dir) => {
    for (const agent of agents) {
      for (const command of ['sleep 5', 'git archive HEAD']) {
        assertAllowed(guard(dir, shellInput(dir, command, agent)), commandLabel(command, agent));
      }
    }
  });
});

test('[R211-06] the denial holds with no Workflow Folder and with a finished Plan', () => {
  const bare = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfbare-')));
  try {
    const probe = spawnSync('git', ['rev-parse', '--git-dir'], { cwd: bare, encoding: 'utf8' });
    assert.notEqual(probe.status, 0, 'the bare folder is no Git repository');
    const label = `${commandLabel('sleep 5')} in a folder that is no repository`;
    const reason = denialReason(guard(bare, shellInput(bare, 'sleep 5')), label);
    assert.equal(reason, waitReason('sleep', SENIOR), label);
  } finally {
    rmSync(bare, { recursive: true, force: true });
  }

  withRepo((repo, dir) => {
    repo.write(
      '.workflow/plans/calc/plan.md',
      '# calc plan\n\n- Spec: [calc-spec.md](../../specs/calc-spec.md)\n- Lane: standard\n- Next: done\n',
    );
    repo.commit('plan');
    const label = `${commandLabel('sleep 5')} with Next: done`;
    const reason = denialReason(guard(dir, shellInput(dir, 'sleep 5')), label);
    assert.equal(reason, waitReason('sleep', SENIOR), label);
  });
});

test('[R211-07] an unreadable shell call is allowed, and an edit of a locked test stays denied', () => {
  withRepo((repo, dir) => {
    repo.write(LOCKED, "test('add', () => {});\n");
    const lock = repo.commit('tests');
    repo.write(
      '.workflow/plans/calc/plan.md',
      [
        '# calc plan',
        '',
        '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
        '- Lane: standard',
        '- Next: P01 S02',
        `- Tests locked: \`${lock}\``,
        '- Oracle: `tests/acceptance/`',
        '',
      ].join('\n'),
    );
    repo.commit('plan');

    const base = shellInput(dir, 'sleep 5');
    const unreadable = [
      ['a call with no command', { ...base, tool_input: {} }],
      ['a command that is a number', { ...base, tool_input: { command: 5 } }],
      ['an input that is no JSON', JSON.stringify(base).slice(0, -1)],
    ];
    for (const [label, input] of unreadable) assertAllowed(guard(dir, input), label);

    const edit = { ...base, tool_name: 'Edit', tool_input: { file_path: join(dir, LOCKED) } };
    const res = guard(dir, edit);
    // denialReason parses the whole stdout, so it holds exactly one JSON object.
    const reason = denialReason(res, 'edit of a locked test');
    assert.ok(reason.startsWith(`${LOCKED} is a locked acceptance test`), reason);
  });
});

test('[R211-08] the registered Claude Code command denies sleep in the copy layout', () => {
  const settings = JSON.parse(read('core/claude-settings.json'));
  const hook = settings.hooks.PreToolUse.flatMap((entry) => entry.hooks).find(
    (candidate) => candidate.type === 'command' && candidate.command.includes(GUARD_PATH),
  );
  assert.ok(hook, `a PreToolUse command hook runs ${GUARD_PATH}`);
  withRepo((repo, dir) => {
    cpSync(join(repoRoot, 'core/hooks'), join(repo.dir, '.github/hooks'), { recursive: true });
    const command = 'cd /c/Projects/calc && sleep 170; cat out.log';
    const res = spawnSync(hook.command, {
      cwd: dir,
      shell: true,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
      input: JSON.stringify(shellInput(dir, command)),
    });
    const reason = denialReason(res, commandLabel(command));
    assert.equal(reason, waitReason('sleep', SENIOR), commandLabel(command));
  });
});

const plain = (text) => text.replaceAll('`', '');

// The lines under a heading, up to the next heading of the same or a higher level.
function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  const level = heading.indexOf(' ');
  const next = new RegExp(`^#{1,${level}} `);
  const end = all.findIndex((line, i) => i > start && next.test(line));
  return all.slice(start + 1, end === -1 ? all.length : end);
}

function starting(where, sectionLines, start) {
  const found = sectionLines.filter((line) => line.startsWith(start));
  assert.equal(found.length, 1, `${where}: expected exactly one line starting "${start}"`);
  return found[0];
}

function holds(where, text, markers) {
  for (const marker of markers) {
    assert.ok(plain(text).includes(plain(marker)), `${where} must hold: ${marker}`);
  }
}

test('[R209-01] both engineers have one Test scope line and report the tests at risk', () => {
  for (const path of ENGINEERS) {
    const all = lines(path);
    const scope = starting(path, all, '- **Test scope:**');
    holds(`${path} Test scope line`, scope, [
      'Done when',
      'git archive',
      'git clone',
      'sleep',
      'Start-Sleep',
      'later Cards',
      'not a stop',
    ]);

    const report = all.indexOf('Report:');
    assert.notEqual(report, -1, `${path} lacks the "Report:" line`);
    holds(`${path} report`, all.slice(report + 1).join('\n'), [
      'Tests at risk: <path>',
      'Tests at risk: none',
      'and <n> more',
    ]);
  }
});

function lineNaming(where, sectionLines, marker) {
  const found = sectionLines.filter((line) => plain(line).includes(marker));
  assert.ok(found.length > 0, `${where} has no line that names: ${marker}`);
  return found;
}

test('[R209-02] pull-work Brief and work-planner Setup Build copy the Tests at risk line', () => {
  const marker = 'Tests at risk (<SNN>): <paths>';
  const brief = lineNaming(`${PULL} ## Brief`, section(PULL, '## Brief'), marker);
  assert.ok(
    brief.some((line) => line.includes('none') && line.includes('`main`')),
    `the ${PULL} ## Brief line with "${marker}" must also name none and a \`main\` Card`,
  );

  const setup = lineNaming(`${PLANNER} ### Setup Build`, section(PLANNER, '### Setup Build'), marker);
  assert.ok(
    setup.some((line) => line.includes('none')),
    `the ${PLANNER} ### Setup Build line with "${marker}" must also name none`,
  );
});

test('[R210-01] pull-work states what a dispatch holds, and the Retry line applies it', () => {
  const content = starting(`${PULL} ## Dispatch`, section(PULL, '## Dispatch'), '- Dispatch content:');
  holds('the - Dispatch content: line', content, ['Done when', 'no other command', 'later message', 'phase-lead']);
  const retry = starting(`${PULL} ## Escalation`, section(PULL, '## Escalation'), '- Retry:');
  holds('the - Retry: line', retry, ['- Dispatch content:']);
});
