import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const MUTATION_CHECK = '.github/skills/work-planner/scripts/mutation-check.mjs';
const STACK_CHECK = '.github/skills/agents-md/scripts/stack-check.mjs';

const CR = String.fromCharCode(13);
const SEPARATORS = {
  'U+2028': String.fromCharCode(0x2028),
  'U+2029': String.fromCharCode(0x2029),
  'lone CR': CR,
};

// `tail` ends the add-on's Mutation stack line and the Project Repo's Stack line.
function observe(tail) {
  // A lone CR right before an LF would read as CRLF, so that case uses CRLF line endings:
  // the line then ends in one lone CR, followed by its own CRLF.
  const eol = tail === CR ? `${CR}\n` : '\n';
  const text = (rows) => rows.map((row) => `${row}${eol}`).join('');
  const repo = tempRepo();
  try {
    repo.write('AGENTS.md', text(['# Purpose', '', 'Fixture project.', '', '# Stack', '', `Stack: fake-stack${tail}`]));
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', text([
      '---',
      'name: fake-mut',
      'description: Fixture mutation add-on.',
      '---',
      '',
      '# fake-mut',
      '',
      `- **Mutation stack:** fake-stack${tail}`,
    ]));
    repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', 'process.exitCode = 0;\n');

    // The copy layout: an inherited WORKFLOW_HOME would resolve add-ons elsewhere.
    const env = { ...process.env };
    delete env.WORKFLOW_HOME;
    const run = (script) => {
      const res = spawnSync(process.execPath, [join(repoRoot, script)], { cwd: repo.dir, env, encoding: 'utf8' });
      return { status: res.status, stdout: res.stdout, stderr: res.stderr };
    };
    return { mutationCheck: run(MUTATION_CHECK), stackCheck: run(STACK_CHECK) };
  } finally {
    repo.cleanup();
  }
}

test('[R126-15] Mutation stack and Stack lines ending in U+2028, U+2029, or a lone CR are read like plain lines', () => {
  const plain = {
    mutationCheck: { status: 0, stdout: 'mutation: fake-mut (fake-stack)\n', stderr: '' },
    stackCheck: {
      status: 0,
      stdout: '{"mode":"amendment","stacks":[],"stackLine":"fake-stack","competing":false}\n',
      stderr: '',
    },
  };
  assert.deepEqual(observe(''), plain, 'plain lines');

  const actual = Object.fromEntries(Object.entries(SEPARATORS).map(([name, tail]) => [name, observe(tail)]));
  const expected = Object.fromEntries(Object.keys(SEPARATORS).map((name) => [name, plain]));
  assert.deepEqual(actual, expected);
});
