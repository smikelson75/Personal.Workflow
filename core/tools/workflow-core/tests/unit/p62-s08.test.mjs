// Locked unit suite for the cases of P48 S03 that prove only which `Lint Exception`s a later `Review` round judges
// again, over an in-memory repository without Git. A run of `review-exceptions.mjs` is `reviewExceptions([...], port)`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const core = await import('../../../../skills/pull-work/scripts/review-exceptions-core.mjs').catch(() => ({}));

// Moved from acceptance/p48-s03.test.mjs.
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const API = 'src/api.mjs';
const REASON = 'callback API fixes the name';
const TRAILER = 'Audit-Review: P04 sweep contract=1 trust=0 sibling=0 fix=0 dropped=0';

const off = (rules, { scope = 'line', reason = REASON } = {}) =>
  `// lint-off ${JSON.stringify({ scope, rules, reason, until: null })}`;

// A module of `count` lines; `at` maps a line number to the text of that line.
function source(name, at = {}, count = 10) {
  const lines = Array.from({ length: count }, (_, index) => at[index + 1] ?? `export const ${name}${index + 1} = 1;`);
  return `${lines.join('\n')}\n`;
}

// src/api.mjs with 60 lines; `at` replaces lines.
const api = (at = {}) => source('api', at, 60);

// src/api.mjs as the branch holds it: the unplanned exception at line 30.
const branchApi = (at = {}, options = {}) => api({ 30: off(['no-shadow'], options), ...at });

const printed = (line, reason = REASON) => `Lint Exception: ${API}:${line} - no-shadow - ${reason}`;

const HEADER = [
  '# P04 - Totals',
  '',
  '- **Outcome:** a user can read a total',
  '- **Covers:** R1',
  '- **Invariants:** ES modules, zero dependencies.',
  '- **Harness:**',
  '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex>"`; exclude `--test-skip-pattern="<regex>"`',
  '  - tag: test title starts with `[R1-01]`',
  '  - count: the `# pass N` line',
  '  - assert: `^\\s*assert|\\btest\\(`',
  '- **Old lint errors:** none',
  '- **Gate:**',
  '  - suite: `node --test --test-reporter=tap "tests/acceptance/*.test.mjs"`',
  '  - lock: `git diff --exit-code <Tests locked> -- tests/acceptance`',
  '  - mutation: none',
  '',
];

const BUILD_CARD = [
  '## S02 - Totals',
  '',
  '- **Kind:** build',
  '- **Goal:** the totals.',
  '- **Depends on:** none',
  '- **Tier:** senior - the callback signature is fixed',
  '- **Scenarios:**',
  '  - R1-01: Given the module, when it is imported, then `total1` is 1.',
  '- **Acceptance tests:** `tests/acceptance/p04-s02.test.mjs`',
  '- **Files:** edit `src/total.mjs`; edit `src/api.mjs`; edit `src/old.mjs`',
  '- **Lint exceptions:**',
  `  - add src/total.mjs - no-shadow - line - ${REASON}`,
  '- **Patterns:** `src/old.mjs:1 - export form`',
  '- **Decisions:** the modules export named constants only.',
  '- **Do not:** edit `tests/acceptance/**`; add dependencies',
  '- **Done when:** `node --test tests/acceptance/p04-s02.test.mjs` exits 0',
  '- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts',
  '- **Lint checked:** 3 files',
  `  - unplanned \`${API}\` - no-shadow - line - ${REASON}`,
  '',
];

// The Card of a round that ended in a stop.
const blockedCard = (diagnosis) => [
  '## S07 - Review round 1 fix: totals',
  '',
  '- **Kind:** fix',
  '- **Goal:** the totals are right.',
  '- **Depends on:** S02',
  '- **Tier:** senior - one module',
  '- **Files:** edit `src/total.mjs`',
  '- **Done when:** `node --test tests/acceptance/p04-s02.test.mjs` exits 0',
  `- **Diagnosis:** ${diagnosis}`,
  '',
];

const phaseText = (...cards) => [...HEADER, ...cards.flat()].join('\n');

const linesOf = (text) => text.split('\n').slice(0, -1);

const hunk = (oldStart, oldCount, newStart, newCount) => `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@\n`;

// One `-U0` hunk per run of differing lines when both texts have the same number of lines, else one hunk between
// their common first and last lines. A side with no line names the line before the change.
function unifiedHunks(oldText, newText) {
  const before = linesOf(oldText);
  const after = linesOf(newText);
  if (before.length === after.length) {
    let out = '';
    for (let start = 0; start < before.length; start += 1) {
      if (before[start] === after[start]) continue;
      let end = start + 1;
      while (end < before.length && before[end] !== after[end]) end += 1;
      out += hunk(start + 1, end - start, start + 1, end - start);
      start = end;
    }
    return out;
  }
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < shorter - head && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  const removed = before.length - head - tail;
  const added = after.length - head - tail;
  return hunk(removed === 0 ? head : head + 1, removed, added === 0 ? head : head + 1, added);
}

// The `lint-off` comments of a text, each with its line.
const commentsOf = (text) =>
  linesOf(text).flatMap((line, index) => {
    const at = line.indexOf('lint-off ');
    return at === -1 ? [] : [{ comment: line.slice(at + 'lint-off '.length), line: index + 1 }];
  });

// main holds `src/api.mjs`; the branch's first commit adds the Phase file and the exception at line 30.
function branchRepo({ apiText = branchApi() } = {}) {
  const history = [];
  const commit = (message, files) => {
    const sha = `c${history.length + 1}`.padEnd(40, '0');
    history.push({ sha, message, files: { ...history.at(-1)?.files, ...files } });
    return sha;
  };
  const base = commit('chore: base', { [API]: api() });
  commit('feat(calc): Export the totals', { [PHASE_FILE]: phaseText(BUILD_CARD), [API]: apiText });

  const head = () => history.at(-1);
  const at = (sha) => history.find((entry) => entry.sha === sha);
  const port = {
    hasConfig: () => true,
    scope: () => ({ status: 0, stdout: `file: ${API}\n`, stderr: '' }),
    branchExceptions: (ref) => {
      const held = new Set(commentsOf(at(ref).files[API]).map(({ comment }) => comment));
      const entries = commentsOf(head().files[API])
        .filter(({ comment }) => !held.has(comment))
        .map(({ comment, line }) => {
          const { scope, rules, reason } = JSON.parse(comment);
          return { file: API, line, rules, scope, reason, planned: false };
        });
      return { entries };
    },
    mergeBase: () => base,
    commitOf: (ref) => at(ref).sha,
    // The commits of main..HEAD, newest first.
    commits: () =>
      history
        .slice(1)
        .reverse()
        .map(({ sha, message }) => ({ sha, subject: message.split('\n')[0], body: message })),
    holdsConfig: () => true,
    subjectOf: (sha) => at(sha).message.split('\n')[0],
    textAt: (sha, path) => at(sha).files[path] ?? null,
    diff: (sha, path) => unifiedHunks(at(sha).files[path], head().files[path]),
  };
  return { port, commit, head: () => head().sha };
}

// Exit 0 and stdout exactly these lines.
function assertPrints(res, lines, label = '') {
  const note = `${label}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`;
  assert.equal(res.code, 0, note);
  assert.equal(res.stdout.replace(/\r\n/g, '\n'), lines.map((line) => `${line}\n`).join(''), note);
}

// Commits new content of src/api.mjs on the branch.
function commitApi(repo, text, subject = 'fix(calc): Change the api') {
  return repo.commit(subject, { [API]: text });
}

test('[R198-02] refix prints an exception only when its comment or the code under it changed, or when it is new', () => {
  const cases = [
    { label: 'only line 5 changes', text: branchApi({ 5: 'export const api5 = 5;' }), lines: [] },
    { label: '2 lines inserted at the top', text: `// first\n// second\n${branchApi()}`, lines: [] },
    {
      label: 'the code line under the comment',
      text: branchApi({ 31: 'export const api31 = 31;' }),
      lines: [printed(30)],
    },
    {
      label: "the comment's reason",
      text: branchApi({}, { reason: 'the caller fixes the name' }),
      lines: [printed(30, 'the caller fixes the name')],
    },
    {
      label: 'a second exception at line 50',
      text: branchApi({ 50: off(['no-shadow'], { reason: 'second callback' }) }),
      lines: [printed(50, 'second callback')],
    },
  ];
  for (const { label, text, lines } of cases) {
    const repo = branchRepo();
    const preFix = repo.head();
    commitApi(repo, text);

    const res = core.reviewExceptions(['refix', 'calc', preFix], repo.port);
    assertPrints(res, lines, label);
  }
});

test('[R198-03] refix judges a function exception again for a change below it, not above it', () => {
  const cases = [
    { line: 45, lines: [printed(30)] },
    { line: 10, lines: [] },
  ];
  for (const { line, lines } of cases) {
    const repo = branchRepo({ apiText: branchApi({}, { scope: 'function' }) });
    const preFix = repo.head();
    commitApi(repo, branchApi({ [line]: `export const api${line} = ${line};` }, { scope: 'function' }));

    const res = core.reviewExceptions(['refix', 'calc', preFix], repo.port);
    assertPrints(res, lines, `only line ${line} changes`);
  }
});

test('[R198-04] sweep leaves out what an earlier round of the Phase judged and kept', () => {
  const quiet = 'the fix round stopped on a failing test of src/total.mjs';
  // The commit that ends a round: it writes Card S07 and carries the round's trailer.
  const blockRound = (repo, { scope = 'calc', phase = 'P04', diagnosis = quiet } = {}) => {
    repo.commit(`docs(${scope}): block S07\n\n${TRAILER.replace('P04', phase)}`, {
      [PHASE_FILE]: phaseText(BUILD_CARD, blockedCard(diagnosis)),
    });
  };
  const sweep = (repo) => core.reviewExceptions(['sweep', 'calc', 'P04'], repo.port);

  const kept = branchRepo();
  blockRound(kept);
  const unchanged = sweep(kept);
  assertPrints(unchanged, [], 'nothing changed after the round');

  commitApi(kept, branchApi({ 31: 'export const api31 = 310;' }));
  const changed = sweep(kept);
  assertPrints(changed, [printed(30)], 'the code line under the comment changed after the round');

  for (const [label, options] of [
    ['the trailer names P03', { phase: 'P03' }],
    ["the commit's scope is ledger", { scope: 'ledger' }],
  ]) {
    const repo = branchRepo();
    blockRound(repo, options);
    const res = sweep(repo);
    assertPrints(res, [printed(30)], label);
  }

  const named = branchRepo();
  blockRound(named, { diagnosis: `the change at ${API}:30 broke a locked test` });
  const inPlace = sweep(named);
  assertPrints(inPlace, [printed(30)], 'the Diagnosis names the line');

  commitApi(named, `// first\n// second\n${branchApi()}`);
  const moved = sweep(named);
  assertPrints(moved, [printed(32)], 'the named line moved down by 2');

  const longer = branchRepo();
  blockRound(longer, { diagnosis: `the change at ${API}:300 broke a locked test` });
  const other = sweep(longer);
  assertPrints(other, [], 'a longer line number is another line');
});
