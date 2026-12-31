// Landing lint: prints the lint count line of the Phases completed on the Working Branch, then each unplanned Lint
// Exception that remains. Read-only.
// Exit 0: lines on stdout, none without a Lint Config. Exit 2: usage on stderr.
// Usage: node landing-lint.mjs   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { branchExceptions, branchPaths, changedPhaseCards, phaseCards } from './branch-exceptions.mjs';
import { foldPath } from './gate-core.mjs';
import { modifiedProducts, productState } from './land.mjs';
import { fromRoot } from './lint-paths-core.mjs';
import { ignoresCase } from './lint-paths.mjs';
import { readLintRecord } from './lint-record-core.mjs';
import { LINT_CONFIG_FILE } from './lint-stop-core.mjs';

const USAGE = 'usage: node landing-lint.mjs';
const CLEANUP = 'cleanup - old lint errors in ';

const git = (args) => spawnSync('git', args, { encoding: 'utf8' });
const failed = (command, res) => new Error(`git ${command} failed: ${res.error?.message ?? res.stderr.trim()}`);

// Whether HEAD holds the Lint Config.
function headHoldsConfig() {
  if (git(['cat-file', '-e', `HEAD:${LINT_CONFIG_FILE}`]).status === 0) return true;
  // Tells a file that HEAD lacks from a Git that cannot read HEAD.
  const head = git(['cat-file', '-e', 'HEAD']);
  if (head.status !== 0) throw failed('cat-file', head);
  return false;
}

function mergeBase() {
  const res = git(['merge-base', 'main', 'HEAD']);
  if (res.status !== 0) throw failed('merge-base', res);
  return res.stdout.trim();
}

// The branch's paths without `.workflow/` and without the folders that hold acceptance tests.
function productPaths(root, base) {
  const ignoreCase = ignoresCase(root);
  const key = (path) => foldPath(fromRoot(path), ignoreCase);
  const folders = changedPhaseCards(root, base)
    .flat()
    .flatMap((card) => card.tests)
    .filter((entry) => entry.endsWith('/'))
    .map(key);
  const skipped = [key('.workflow/'), ...folders];
  return branchPaths(root, base).filter((path) => !skipped.some((folder) => key(path).startsWith(folder)));
}

// The Cards of every Phase completed on the branch.
function completedCards(root) {
  return modifiedProducts()
    .map(productState)
    .flatMap(({ slug, completed }) =>
      completed.flatMap((id) =>
        phaseCards(root, `.workflow/plans/${slug}/phase-${String(Number(id.slice(1))).padStart(2, '0')}.md`),
      ),
    );
}

function countLine(cards, entries) {
  const records = cards.map((card) => readLintRecord(card.section));
  const checked = records.filter((record) => record.files >= 1).length;
  const escalations = records.reduce((sum, record) => sum + record.stops, 0);
  const unplanned = entries.filter((entry) => !entry.planned).length;
  const cleanup = cards.filter((card) => card.kind === 'fix' && card.restores.startsWith(CLEANUP)).length;
  return `Lint: Cards checked ${checked}; escalations ${escalations}; Lint Exceptions ${entries.length} (${unplanned} unplanned); cleanup Cards ${cleanup}`;
}

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

function itemLine({ file, line, rules, reason }) {
  const named = rules.length > 0 ? rules.join(',') : '(no rule)';
  return `- ${fromRoot(file)}:${line} - ${named} - ${oneLine(reason ?? '') || '(no reason)'}`;
}

const notAvailable = (cause) => [`Lint: not available - ${oneLine(cause)}`];

function landingLines(root) {
  if (!headHoldsConfig()) return [];
  if (!existsSync(join(root, LINT_CONFIG_FILE))) return notAvailable(`${LINT_CONFIG_FILE} is not on disk`);
  const base = mergeBase();
  const outcome = branchExceptions(root, base, productPaths(root, base));
  if (outcome.stopped !== undefined) return notAvailable(outcome.stopped);
  const { entries } = outcome;
  return [countLine(completedCards(root), entries), ...entries.filter((entry) => !entry.planned).map(itemLine)];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    let lines;
    try {
      lines = landingLines(process.cwd());
    } catch (err) {
      lines = notAvailable(err.message);
    }
    process.stdout.write(lines.map((line) => `${line}\n`).join(''));
  }
}
