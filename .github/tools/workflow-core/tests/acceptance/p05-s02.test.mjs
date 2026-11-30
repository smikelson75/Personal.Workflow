import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/parse-args.mjs';
const PLANNER_USAGE = '/work-planner [<slug>] bug: <description>';
const PULL_USAGE = '/pull-work [<slug>]';

function parse(args) {
  const repo = tempRepo();
  try {
    repo.commit('docs(demo): fixture');
    const res = repo.run(SCRIPT, args);
    const errLines = res.stderr.split(/\r?\n/).filter((l) => l.trim() !== '');
    return { ...res, errLines };
  } finally {
    repo.cleanup();
  }
}

test('[R94-01] work-planner with a blank bug description prints its usage line', () => {
  const res = parse(['--command', 'work-planner', 'calc', 'bug:', '   ']);
  assert.equal(res.status, 2);
  assert.equal(res.stdout, '');
  assert.deepEqual(res.errLines, [PLANNER_USAGE]);
});

test('[R94-02] work-planner with other text prints its usage line', () => {
  const res = parse(['--command', 'work-planner', 'plan', 'v1']);
  assert.equal(res.status, 2);
  assert.deepEqual(res.errLines, [PLANNER_USAGE]);
});

test('[R94-03] pull-work with an invalid slug prints the pull-work usage line', () => {
  const res = parse(['--command', 'pull-work', 'Bad_Slug']);
  assert.equal(res.status, 2);
  assert.deepEqual(res.errLines, [PULL_USAGE]);
});

test('[R94-04] pull-work with an empty bug description points to work-planner', () => {
  const res = parse(['--command', 'pull-work', 'bug:']);
  assert.equal(res.status, 2);
  assert.deepEqual(res.errLines, [PLANNER_USAGE]);
});

test('[R94-05] work-planner with a slug and a bug description parses', () => {
  const res = parse(['--command', 'work-planner', 'calc', 'bug:', 'total ignores negatives']);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout, '{"slug":"calc","bug":"total ignores negatives"}\n');
});

test('[R94-06] an unknown command prints the script usage line', () => {
  const res = parse(['--command', 'nope', 'calc']);
  assert.equal(res.status, 2);
  assert.deepEqual(res.errLines, [
    'usage: node parse-args.mjs [--command <work-planner|pull-work>] [<argument text>...]',
  ]);
});
