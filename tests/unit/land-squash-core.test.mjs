import { test } from 'node:test';
import assert from 'node:assert/strict';
import { squashLanding } from '../../core/skills/pull-work/scripts/land-squash-core.mjs';

const planPath = (slug) => `.workflow/plans/${slug}/plan.md`;
const OLD = 'aaaaaaa';
const KEPT = 'ccccccc';
const LANDED = '2222222';

// A port over plain objects: only `KEPT` is an ancestor of main before the squash.
function fakePort(files = {}, overrides = {}) {
  const calls = [];
  const ok = { status: 0, stdout: '', stderr: '' };
  return {
    calls,
    files,
    read: (path) => files[path] ?? null,
    write: (path, text) => {
      files[path] = text;
    },
    isAncestor: (sha) => sha === KEPT,
    shaOf: (ref) => (ref === 'main' ? '1111111aaaa' : `${LANDED}bbbb`),
    shortOf: (ref) => (ref === 'HEAD' ? '3333333' : ref.slice(0, 7)),
    squash: () => ok,
    undoSquash: (branch) => calls.push(['undo', branch]),
    deleteBranch: (branch) => calls.push(['delete', branch]),
    pathsBetween: () => [],
    commitPlans: (paths, message) => {
      calls.push(['commit', paths, message]);
      return ok;
    },
    ...overrides,
  };
}

const land = (port, slugs = ['calc']) => squashLanding({ branch: 'workflow/calc', subject: 'feat: x', slugs }, port);
const rejected = () => ({ status: 1, stdout: 'out\n\n  \n', stderr: 'err\r\n' });

test('a rejected squash commit undoes the squash and keeps the branch', () => {
  const port = fakePort({}, { squash: rejected });
  assert.deepEqual(land(port), {
    code: 5,
    lines: ['Landing stopped (hook-rejected): main stays at 1111111; workflow/calc is kept.', 'out', 'err'],
  });
  assert.deepEqual(port.calls, [['undo', 'workflow/calc']]);
});

test('a rejected ref sync reports the Plans that stay uncommitted', () => {
  const port = fakePort({ [planPath('calc')]: `- Tests locked: \`${OLD}\`\n` }, { commitPlans: rejected });
  assert.deepEqual(land(port), {
    code: 6,
    lines: [
      `Ref sync stopped (hook-rejected): ${LANDED} is on main; these plan files are updated but not committed:`,
      `- ${planPath('calc')}`,
      'out',
      'err',
    ],
  });
});

test('a Product without a Plan and a Plan that needs no change give no ref sync', () => {
  const port = fakePort({ [planPath('calc')]: `- Reconciled: \`${KEPT}\`\n- Phase base: \`${KEPT}\`\n` });
  assert.deepEqual(land(port, ['calc', 'none']), {
    code: 0,
    lines: [`Landed: ${LANDED} feat: x`, 'Ref sync: none', 'Deleted branch: workflow/calc'],
  });
  assert.deepEqual(port.calls, [['delete', 'workflow/calc']]);
});

test('the ref lines of a Plan with CRLF line ends are synced', () => {
  const text = [
    `- Tests locked: \`${OLD}\` note`,
    `- Reconciled: \`${OLD}\``,
    `- Phase base: \`${OLD}\``,
    `- Phase base: \`${KEPT}\``,
    'end',
    '',
  ].join('\r\n');
  const port = fakePort({ [planPath('calc')]: text });
  assert.deepEqual(land(port).lines, [
    `Landed: ${LANDED} feat: x`,
    'Ref sync: 3333333 docs(calc): sync plan refs after landing',
    'Deleted branch: workflow/calc',
  ]);
  assert.equal(
    port.files[planPath('calc')],
    [`- Tests locked: \`${LANDED}\` note`, `- Reconciled: \`${LANDED}\``, `- Phase base: \`${KEPT}\``, 'end', ''].join(
      '\r\n',
    ),
  );
});

test('a kept Reconciled ref changes only when the spec was edited', () => {
  const line = `- Reconciled: \`${KEPT}\`\n`;
  const port = fakePort(
    { [planPath('calc')]: line, [planPath('add')]: line },
    { pathsBetween: () => ['.workflow/specs/add-spec.md'] },
  );
  land(port, ['calc', 'add']);
  assert.equal(port.files[planPath('calc')], line);
  assert.equal(port.files[planPath('add')], `- Reconciled: \`${LANDED}\`\n`);
});

test('two synced Plans share one commit', () => {
  const line = `- Tests locked: \`${OLD}\`\n`;
  const port = fakePort({ [planPath('add')]: line, [planPath('calc')]: line });
  land(port, ['add', 'calc']);
  assert.deepEqual(port.calls[1], [
    'commit',
    [planPath('add'), planPath('calc')],
    'docs: sync plan refs after landing',
  ]);
});

test('a ref line that does not start its line is left alone', () => {
  const text = [
    `see - Tests locked: \`${OLD}\``,
    `see - Reconciled: \`${OLD}\``,
    `see - Phase base: \`${OLD}\``,
    '',
  ].join('\n');
  const port = fakePort({ [planPath('calc')]: text });
  assert.equal(land(port).lines[1], 'Ref sync: none');
  assert.equal(port.files[planPath('calc')], text);
});

test('a dropped Phase base line takes its LF line break with it, also on the first line', () => {
  const port = fakePort({ [planPath('calc')]: `- Phase base: \`${OLD}\`\none\n- Phase base: \`${OLD}\`\ntwo\n` });
  land(port);
  assert.equal(port.files[planPath('calc')], 'one\ntwo\n');
});

test('each line of a rejected commit that is not blank is kept', () => {
  const squash = () => ({ status: 1, stdout: 'Stryker was here!\n', stderr: '' });
  assert.deepEqual(land(fakePort({}, { squash })).lines.slice(1), ['Stryker was here!']);
});
