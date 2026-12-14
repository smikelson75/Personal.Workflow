import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { test } from 'node:test';
import { files, read, repoRoot } from '../../support/harness.mjs';

// The 104 titles held by the six suites before the moves (captured from the
// unit suites 19+23+22 and the integration CLI suites 11+15+14).
const EARLIER_TITLES = [
 "importing the library does not run the command line",
 "no audited Product gives no lines",
 "the Oracle ref is main without a Tests locked value",
 "the Oracle ref lists every Product in multi form",
 "a single small-lane Product names no lock ref",
 "a small-lane Product in a mixed multi list reads \"no lock\" beside a locked one",
 "several small-lane Products each read \"no lock\"",
 "a small-lane Product with an Oracle edit Card keeps the edit form",
 "a clean re-review round is counted, not reported as clean",
 "dropped findings keep commit order across Products and carry the slug",
 "a sibling sweep counts once per fix Card and only for fix Cards",
 "an Oracle edit Card takes its last verdict, or none",
 "findings sum over every recorded Phase and only unrecorded Phases are listed as such",
 "clean sweeps of several Phases share one clean line",
 "only Review fix Cards and Retry lines at the start of a line are counted as fixes",
 "retries without a fix Card are reported without a Card list",
 "a Files or Retry line broken by a line separator is not read",
 "a Review fix title broken by a line break is not a fix Card",
 "only an exact Verdict line counts, and approvals are counted",
 "the audit is built from the phase files and the branch commit trailers",
 "a Card heading or dropped trailer broken by a stray line ending is ignored",
 "an unscoped commit records nothing, even for a Product named undefined",
 "several audited Products are named, each with its own Tests locked ref",
 "a Tests locked value is read only from a whole list line of plan.md",
 "with no audited Product nothing is printed and no commit history is read",
 "a failing git log is reported on stderr with exit 1",
 "a git that cannot be started is reported with its own error",
 "any argument is a usage error",
 "HEAD on main stops with exit 3",
 "the command line runs only when the script itself is started",
 "importing the library does not run the command line",
 "parseCard reads one Card, with folder paths and the Adds list",
 "parseCard does not borrow fields from another Card",
 "parseDiff numbers removed lines by the old file and added lines by the new file",
 "parseDiff keeps the path of a deleted file",
 "findMisses orders by path then line, with ID misses last",
 "findMisses reports an empty Adds",
 "findMisses accepts a changed path under a Card folder but not a sibling with the same prefix",
 "findMisses in fixture scope flags only lines matching the assert regex",
 "parseCard starts a Card only at a second-level heading and strips backticks from Adds",
 "parseDiff reads multi-digit hunk ranges and keeps following file headers out of the hunk",
 "parseDiff reads a hunk header only at the start of a line",
 "parseDiff does not read the no-newline marker as an added line",
 "parseDiff takes the sign of a hunk line from its own prefix",
 "parseDiff strips quotes and line endings from headers but keeps a carriage return inside a line",
 "parseDiff attributes a hunk with no file header to no file",
 "parseDiff keeps a double quote that is part of a file name holding a line separator",
 "parseDiff spans a U+2028 inside a quoted header and decodes a \\\\t escape",
 "parseDiff decodes every C-style escape git writes in a quoted header",
 "parseDiff treats a header as quoted only when the quotes wrap the whole of it",
 "findMisses accepts new cases tagged with Adds IDs",
 "findMisses orders paths whichever order they arrive in",
 "findMisses accepts a path under any of several Card paths, or equal to one",
 "wrong arguments print usage and exit 2",
 "a missing plan, phase file, or Card stops with exit 3",
 "only a fixture or regression test-fix Card is checked",
 "a plan without an Oracle line of its own stops",
 "the latest phase file is read, and look-alike names are ignored",
 "the latest phase file is read whatever order the folder lists its files in",
 "a fixture Card without an assert line in the phase header is an error, not a pass",
 "a fixture edit passes until an assert line changes",
 "untracked files are read line by line, with or without a final newline",
 "a regression edit passes with a new case for every Adds ID and no assert line",
 "a regression edit reports outside changes, removed lines, stray tags, and missing cases",
 "a regression edit with two nearby added cases passes under a local diff.interHunkContext",
 "a Card with no Acceptance tests diffs no file",
 "the lane and the lock line decide which commit the edit is compared with",
 "a git failure exits 1 and reports the reason git gave",
 "importing the library does not run the command line",
 "oraclePaths reads every backticked path on the Oracle line only",
 "excluded covers .workflow and whole Oracle path segments",
 "a build, fix, or setup Card writing a product path makes a code Phase",
 "other Card kinds do not make a code Phase",
 "a code Card with no writable product path does not make a code Phase",
 "one product path among excluded ones is enough",
 "Kind and Files are read per Card, with CRLF line ends",
 "a section that is not a Card is ignored",
 "oraclePaths reads an LF plan, and only a line that starts with the Oracle label",
 "excluded matches any of several Oracle roots, and roots with several trailing slashes",
 "the Kind line accepts backticks and any spacing, and needs the whole kind word",
 "any one Card may make the Phase a code Phase",
 "only a heading that begins a line and names a Card number starts a Card",
 "only the Files line counts, not other lines that say create or edit",
 "bare paths in a Files line are split on commas and read up to the first space",
 "a Files part is a create or edit verb at its start, followed by space and paths",
 "Files parts may follow each other with any spacing, or none",
 "a create or edit on a line that is not the Files line adds no path",
 "any whitespace, including a line separator, may stand between the verb and its paths",
 "a path followed by a note holding U+2028, U+2029, or a lone CR still counts",
 "an excluded path holding a line separator is not cut short into a product path",
 "sweep lists the Working Branch files against main, minus .workflow and Oracle paths, sorted",
 "sweep of a Phase with no code Card runs no lens and exits 4",
 "sweep stops with exit 3 when the plan or Phase file cannot be read",
 "refix lists the files of the Working Branch commits after the pre-fix commit, not merges or what main brought in",
 "a ref that does not name a commit stops with exit 3, and is never read as a git option",
 "merge lists what the merge brought in that still differs from main",
 "a merge that brought in nothing differing from main runs no lens and exits 4",
 "a git failure with a multi-line message stops on one line with exit 3",
 "a git failure with no message names the git command that failed",
 "on main or a detached HEAD it stops: not on a Working Branch",
 "wrong arguments print the usage on stderr and exit 2",
 "a Phase id may be longer than two digits and a slug may start with a digit and hold dashes",
 "an error that is not a scope stop goes to stderr with exit 1",
 "imported as a library, the command line does not run"
];

const SCRIPTS = ['landing-audit', 'oracle-edit', 'review-scope'];
const TITLE_RE = /^\s*(?:test|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*,/gm;

function titlesOf(rel) {
  return [...read(rel).matchAll(TITLE_RE)].map((m) => m[2]);
}

function splitLines(text) {
  return text.split(/\r\n|\n/);
}

function gateSuiteLine(text, label) {
  const ls = splitLines(text);
  const gate = ls.findIndex((l) => /^\s*-\s*\*\*Gate:\*\*/.test(l));
  assert.ok(gate >= 0, `${label} has no Gate section`);
  for (let i = gate + 1; i < ls.length; i += 1) {
    if (/^\s*-\s*\*\*[^*]+:\*\*/.test(ls[i]) || /^##\s/.test(ls[i])) break;
    if (/^\s*-\s*suite:/.test(ls[i])) return ls[i];
  }
  assert.fail(`${label} has no Gate suite line`);
}

function checkGateRunsCli(phaseFile, text) {
  const line = gateSuiteLine(text, phaseFile);
  assert.ok(line.includes('"tests/cli/*.test.mjs"'), `${phaseFile}: Gate suite line lacks "tests/cli/*.test.mjs"`);
}

function highestPhase() {
  const dir = '.workflow/plans/workflow-core';
  const nums = readdirSync(join(repoRoot, dir))
    .map((n) => /^phase-(\d+)\.md$/.exec(n))
    .filter(Boolean)
    .map((m) => ({ n: Number(m[1]), name: m[0] }))
    .sort((a, b) => b.n - a.n);
  assert.ok(nums.length > 0, 'no phase files');
  return `${dir}/${nums[0].name}`;
}

test('[Q-spawn-free-mutated-suites] no unit suite spawns the three scripts, and the six suites hold all 104 earlier titles', () => {
  const nameRe = new RegExp(`(?<![\\w-])(?:${SCRIPTS.join('|')})\\.mjs`);
  const offenders = files('tests/unit')
    .filter((f) => f.endsWith('.test.mjs'))
    .filter((f) => {
      const src = read(f);
      return /child_process/.test(src) || nameRe.test(src);
    });
  assert.deepEqual(offenders, [], `unit suites that spawn or name a shell script: ${offenders.join(', ')}`);

  const unit = SCRIPTS.flatMap((n) => titlesOf(`tests/unit/${n}.test.mjs`));
  const cli = SCRIPTS.flatMap((n) => titlesOf(`tests/cli/${n}-cli.test.mjs`));
  const held = new Map();
  for (const t of [...unit, ...cli]) held.set(t, (held.get(t) ?? 0) + 1);
  const missing = [];
  for (const t of EARLIER_TITLES) {
    const n = held.get(t) ?? 0;
    if (n === 0) missing.push(t);
    else held.set(t, n - 1);
  }
  assert.deepEqual(missing, [], `earlier titles missing from the six suites: ${missing.join(' | ')}`);
  const importing = 'importing the library does not run the command line';
  assert.equal(unit.filter((t) => t === importing).length, 0, 'no unit suite holds the import title');
  assert.equal(cli.filter((t) => t === importing).length, 3, 'each CLI suite holds the import title');
});

test('[R168-10] the highest-numbered phase file Gate suite line runs tests/cli, and a copy without it fails naming that file', () => {
  const rel = highestPhase();
  const text = read(rel);
  checkGateRunsCli(rel, text);

  const dir = mkdtempSync(join(tmpdir(), 'p31s05-'));
  const copy = join(dir, basename(rel));
  const stripped = text.split(' "tests/cli/*.test.mjs"').join('').split('"tests/cli/*.test.mjs"').join('');
  assert.ok(!stripped.includes('tests/cli/*.test.mjs'), 'the copy no longer holds the glob');
  writeFileSync(copy, stripped);
  assert.throws(
    () => checkGateRunsCli(copy, readFileSync(copy, 'utf8')),
    (err) => err.message.includes(basename(rel)),
  );
});

test('[R168-11] the mutation config runs exactly the unit suites', () => {
  const name = [['stry', 'ker'].join(''), 'config', 'json'].join('.');
  const cfg = JSON.parse(read(name));
  assert.deepEqual(cfg.tap.testFiles, ['tests/unit/**/*.test.mjs']);
});
