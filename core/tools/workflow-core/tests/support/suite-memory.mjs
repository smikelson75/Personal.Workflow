// In-memory Project Repo, test runners, and local record for the unit cases of the end-of-Phase commands: files and
// commits in memory, test files whose cases are data, and one `port` with every member that suite-command-core.mjs,
// phase-step-command-core.mjs, and late-command-core.mjs take. It starts no process and touches no file.
// It stands for `gateRepo()` of `support/gate-repo.mjs` and starts with the same files and branches.
// Limits: nothing is staged or ignored. A runner runs only the files written with `tests()`. A started command is `node
// --test`, `node -v`, `cd`, or `node <script>` of a file of the repository. `node --test` runs each `.mjs` file that a
// path names or a glob matches, and without a path the files that Node finds by itself; `node <script>` runs each
// `.mjs` file that a path, folder, or glob gives, as the plain TAP of Node. Paths in results use `/`. `ignoresCase()`
// is false until `ignoreCase(true)`, on every system. `standing` takes only the full sha of a record, and `atRev` gives
// the text of a file with its last line end. A negated class in a glob can match `/`. A `Late-Fix:` line is a trailer
// only in a last paragraph whose every line is `<key>:`, and the subject needs an empty line after it.
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { inspect } from 'node:util';
import { phaseText, planText, id, SUITE } from '../../support/gate-repo.mjs';

export { SCRIPT, SUITE, id, phaseText } from '../../support/gate-repo.mjs';

const SCRIPTS = '../../../../skills/pull-work/scripts';
const load = (name) => import(`${SCRIPTS}/${name}`).catch(() => ({}));
const lateCommandCore = await load('late-command-core.mjs');
const lateFixCore = await load('late-fix-core.mjs');
const recordCore = await load('phase-record-core.mjs');

const ROOT = '/memory-repo';
const REPORTER = 'file:///memory/gate-reporter.mjs';
const BRANCH = 'workflow/calc-p04';
const SHARED_FILE = 'suite.workflow.json';
const PLANS = '.workflow/plans';
const TAG_START = '<!-- tracked-doc:';
const TAG_RE = /^<!-- tracked-doc: ([a-z0-9]+(?:-[a-z0-9]+)*(?:, [a-z0-9]+(?:-[a-z0-9]+)*)*) -->$/;
const MODULE_FILE = /\.mjs$/;
// The files that `node --test` finds without a path.
const FOUND_BY_NODE = /(?:[.-]test|(?:^|\/)test\/.*)\.mjs$/;
const GLOB = /[*?[{]/;

function byUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

const bare = (path) => path.replace(/^\.\//, '').replace(/\/+$/, '');

// A path without './', '..' steps, and a slash at its end; '.' is the root of the repository.
const clean = (path) => posix.normalize(path).replace(/(?<=.)\/+$/, '');

// A wildcard does not match a dot at the start of a name, as in `fs.globSync`.
const NO_DOT = '(?!(?<=^|/)\\.)';

// The source of the regular expression for a glob over repository paths.
function globSource(glob) {
  const parts = glob.match(/\/\*\*$|\*\*\/|\*\*|\*|\?|\[[^\]]+\]|\{[^}]*\}|[\s\S]/g) ?? [];
  const source = parts.map((part) => {
    if (part === '/**') return '(?:/(?!\\.)[^/]+)*';
    if (part === '**/') return '(?:(?!\\.)[^/]+/)*';
    if (part === '**') return '(?:(?!\\.)[^/]+(?:/(?!\\.)[^/]+)*)?';
    if (part === '*') return `${NO_DOT}[^/]*`;
    if (part === '?') return `${NO_DOT}[^/]`;
    if (part.length > 1 && part.startsWith('[')) return `${NO_DOT}${part.replace(/^\[!/, '[^')}`;
    if (part.length > 1 && part.startsWith('{')) return `(?:${part.slice(1, -1).split(',').map(globSource).join('|')})`;
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return source.join('');
}

const globPattern = (glob) => new RegExp(`^(?:${globSource(glob)})$`);

// The text of a test file as `gateRepo` writes it, so that a search for a title finds the same spelling.
function caseText({ title, skip = false, nested }, scope = 'test') {
  if (nested === undefined) return `${scope}(${JSON.stringify(title)}, { skip: ${skip} }, () => {});`;
  const inner = nested.map((child) => `await ${caseText(child, 't.test')}`).join(' ');
  return `${scope}(${JSON.stringify(title)}, async (t) => { ${inner} });`;
}

// The words of one step of a shell line, without their quotes.
const shellWords = (step) =>
  (step.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) ?? []).map((word) => word.replace(/"([^"]*)"|'([^']*)'/g, '$1$2'));

const optionValues = (words, option) =>
  words.filter((word) => word.startsWith(`${option}=`)).map((word) => word.slice(option.length + 1));

const escapeTap = (title) => title.replaceAll('\\', '\\\\').replaceAll('#', '\\#');

const quoted = (value) => inspect(value, { colors: false, breakLength: Infinity });

// The YAML block of one result. `location` is written for a failing test, and with the gate reporter for every test;
// `started` only with the gate reporter and only for a file that ran a test.
function yamlLines(result, { indent, gate, location }) {
  const lines = ['duration_ms: 1', "type: 'test'"];
  const failed = result.status === 'not ok';
  if (location && (failed || gate)) lines.push(`location: ${quoted(result.location)}`);
  if (failed) {
    lines.push(`failureType: '${result.failure}'`, "error: 'broken'", "code: 'ERR_TEST_FAILURE'");
  }
  if (gate && result.started !== undefined) lines.push(`started: ${quoted(result.started)}`);
  return ['---', ...lines, '...'].map((line) => `${indent}  ${line}`);
}

function resultLines(results, settings, indent = '') {
  return results.flatMap((result, index) => {
    const nested = result.nested ?? [];
    const inner = `${indent}    `;
    const below = nested.length === 0 ? [] : [...resultLines(nested, settings, inner), `${inner}1..${nested.length}`];
    const directive = result.skipped ? ' # SKIP' : '';
    return [
      ...(result.empty ? ['1..0'] : []),
      `${indent}# Subtest: ${escapeTap(result.title)}`,
      ...below,
      `${indent}${result.status} ${index + 1} - ${escapeTap(result.title)}${directive}`,
      ...yamlLines(result, { ...settings, indent }),
    ];
  });
}

function tapText(results, settings) {
  const failed = results.filter((result) => result.status === 'not ok').length;
  return [
    'TAP version 13',
    ...resultLines(results, settings),
    `1..${results.length}`,
    `# tests ${results.length}`,
    `# pass ${results.length - failed}`,
    `# fail ${failed}`,
    '',
  ].join('\n');
}

// A repository on `workflow/calc-p04` with `calc` (Oracle tests/calc, P04 gating) and the sibling Products of
// `products`, which maps each slug to its Oracle path. The options are those of `gateRepo()`.
export function memorySuites({ products = { ledger: 'tests/ledger' }, suite = SUITE, known = [], trace } = {}) {
  const work = new Map();
  const testCases = new Map();
  const commits = new Map();
  const results = new Map();
  const records = new Map();
  const failedOnce = new Set();
  const refs = { main: null, head: null };
  let branch = 'main';
  let made = 0;
  let log = [];
  let starts = 0;
  let ignoreCase = false;
  let runnerSettings = { location: true, unnamed: false };

  const read = (path) => work.get(path) ?? null;
  const write = (path, text) => {
    work.set(path, text);
  };
  const remove = (path) => {
    work.delete(path);
    testCases.delete(path);
  };
  const tests = (path, cases, text) => {
    testCases.set(path, cases);
    const generated = ["import { test } from 'node:test';", ...cases.map((one) => caseText(one)), ''].join('\n');
    write(path, text ?? generated);
  };

  // --- commits ---

  const treeOf = (sha) => commits.get(sha)?.tree ?? new Map();

  function addCommit(message, parents, tree) {
    made += 1;
    const sha = createHash('sha1').update(`commit ${made}`).digest('hex');
    commits.set(sha, { sha, message, parents, tree, order: made });
    return sha;
  }

  function moveHead(sha) {
    refs.head = sha;
    if (branch === 'main') refs.main = sha;
  }

  // Commits every file of the working tree and returns the commit sha.
  function commit(message) {
    const sha = addCommit(message, refs.head === null ? [] : [refs.head], new Map(work));
    moveHead(sha);
    return sha;
  }

  function ancestors(sha) {
    const found = new Set();
    const open = [sha];
    while (open.length > 0) {
      const next = open.pop();
      if (next === null || next === undefined || found.has(next)) continue;
      found.add(next);
      open.push(...commits.get(next).parents);
    }
    return found;
  }

  // The sha that `HEAD`, `main`, a sha, or a sha prefix names, with `^` or `^<n>` for a parent; or null.
  function rev(name) {
    const [, base, ...steps] = /^([^^]+)((?:\^\d*)*)$/.exec(name) ?? [];
    let sha;
    if (base === 'HEAD') sha = refs.head;
    else if (base === 'main') sha = refs.main;
    else sha = [...commits.keys()].find((one) => base !== undefined && one.startsWith(base)) ?? null;
    for (const step of steps.join('').match(/\^\d*/g) ?? []) {
      sha = commits.get(sha)?.parents[Number(step.slice(1) || 1) - 1] ?? null;
    }
    return sha;
  }

  const atRev = (name, path) => treeOf(rev(name)).get(path) ?? null;

  const changedPaths = (from, to) =>
    [...new Set([...from.keys(), ...to.keys()])].filter((path) => from.get(path) !== to.get(path)).sort(byUnit);

  // One commit as the logs of the scripts give it.
  function entryOf(sha) {
    const { message, parents, tree } = commits.get(sha);
    const [subject, ...body] = message.split('\n');
    // Trailers stand in the last paragraph, which holds nothing else.
    const last = body
      .join('\n')
      .trim()
      .split(/\n{2,}/)
      .at(-1)
      .split('\n');
    const block = last.every((line) => /^[A-Za-z\d-]+[ \t]*:/.test(line)) ? last : [];
    const trailers = block
      .flatMap((line) => /^late-fix[ \t]*:(.*)$/i.exec(line)?.[1].split(',') ?? [])
      .map((value) => value.trim());
    return {
      sha,
      parents: [...parents],
      subject,
      trailers,
      paths: changedPaths(treeOf(parents[0]), tree),
    };
  }

  // The first-parent commits of HEAD that `since` does not reach, oldest first.
  function firstParentAfter(since) {
    const old = ancestors(since);
    const found = [];
    for (let sha = refs.head; sha !== undefined && !old.has(sha); sha = commits.get(sha).parents[0]) {
      found.unshift(sha);
    }
    return found;
  }

  const byAge = (shas) => [...shas].sort((a, b) => commits.get(a).order - commits.get(b).order);

  // Commits one change on `main` and merges it into the Working Branch; returns the merge commit sha.
  function mergeMain(path = 'notes.txt') {
    const text = `${path}\n`;
    refs.main = addCommit('docs: move main', [refs.main], new Map([...treeOf(refs.main), [path, text]]));
    write(path, text);
    const tree = new Map([...treeOf(refs.head), [path, text]]);
    moveHead(addCommit(`Merge branch 'main' into ${branch}`, [refs.head, refs.main], tree));
    return refs.head;
  }

  // The first-parent merges since `main`, oldest first.
  const mainMerges = () => firstParentAfter(refs.main).filter((sha) => commits.get(sha).parents.length > 1);

  // --- files ---

  const isDir = (path) =>
    path !== '' && (clean(path) === '.' || [...work.keys()].some((file) => file.startsWith(`${clean(path)}/`)));
  // Every folder of the repository, without the root.
  const folders = () =>
    [...work.keys()].flatMap((file) =>
      file.split('/').flatMap((_, depth, parts) => (depth === 0 ? [] : [parts.slice(0, depth).join('/')])),
    );
  // The files and folders that a glob matches, as `fs.globSync` gives them.
  const expand = (glob) => {
    const pattern = globPattern(bare(glob));
    return [...new Set([...work.keys(), ...folders()])].filter((path) => pattern.test(path)).sort(byUnit);
  };
  // The file `path`, or the files under the folder `path` without those in `node_modules` and `.git`.
  const walk = (path) => {
    if (work.has(path)) return [path];
    const prefix = path === '.' ? '' : `${path}/`;
    return [...work.keys()]
      .filter((file) => file.startsWith(prefix))
      .filter((file) => !/(?:^|\/)(?:node_modules|\.git)(?:\/|$)/.test(file.slice(prefix.length)))
      .sort(byUnit)
      .map((file) => (path === '.' ? `./${file}` : file));
  };
  const filesAt = (entry) => {
    const path = bare(entry);
    return GLOB.test(path) ? expand(path).flatMap(walk) : walk(path);
  };
  const filesUnder = (entries) => new Set(entries.flatMap(filesAt));

  function insideRepository(location) {
    if (!location) return null;
    const path = clean(location.startsWith(`${ROOT}/`) ? location.slice(ROOT.length + 1) : location);
    if (path === '.' || path.startsWith('/') || path.startsWith('..')) return null;
    return work.has(path) || isDir(path) ? path : null;
  }

  // --- runners ---

  // Runs one case and returns its result; `ran` takes the title of each leaf case whose body runs.
  function runCase(one, { file, key, skips, ran }) {
    const location = `${ROOT}/${file}:1:1`;
    const result = { title: one.title, location, started: `${ROOT}/${file}`, status: 'ok', nested: [] };
    if (one.skip) return { ...result, skipped: true };
    if (one.nested !== undefined) {
      result.nested = one.nested
        .filter((child) => !skips.some((pattern) => pattern.test(child.title)))
        .map((child) => runCase(child, { file, key: `${key}\n${child.title}`, skips, ran }));
    } else {
      ran.push(one.title);
    }
    const first = one.failsOnce === true && !failedOnce.has(key);
    if (first) failedOnce.add(key);
    const own = first || (typeof one.fail === 'function' ? one.fail() : one.fail === true);
    if (own) return { ...result, status: 'not ok', failure: 'testCodeFailure' };
    if (result.nested.some((child) => child.status === 'not ok')) {
      return { ...result, status: 'not ok', failure: 'subtestsFailed' };
    }
    return result;
  }

  // The results of one test file. A file of which no test runs gives the one test that Node names after the file.
  function runFile(file, { names, skips, name }) {
    const ran = [];
    const selected = testCases
      .get(file)
      .filter((one) => names.length === 0 || names.some((pattern) => pattern.test(one.title)))
      .filter((one) => !skips.some((pattern) => pattern.test(one.title)));
    const found = selected.map((one) => runCase(one, { file, key: `${file}\n${one.title}`, skips, ran }));
    log.push({ start: starts, name, file, cases: ran });
    if (found.length > 0) return found;
    return [{ title: file, location: `${ROOT}/${file}:1:1`, status: 'ok', empty: true }];
  }

  // The files that the paths of `node --test` give: each named file and each match of a glob, or what Node finds.
  function nodeFiles(paths) {
    if (paths.length === 0) {
      return [...testCases.keys()].filter((file) => FOUND_BY_NODE.test(file) && !/(?:^|\/)node_modules\//.test(file));
    }
    return paths.map(bare).flatMap((path) => (GLOB.test(path) ? expand(path) : [path]));
  }

  // Runs the `.mjs` files with cases among `selected`, with the options of `words`; returns `{ status, text }`.
  function runTests(words, selected, { name, gate, location, unnamed }) {
    const patterns = (option) => optionValues(words, option).map((value) => new RegExp(value));
    const options = { names: patterns('--test-name-pattern'), skips: patterns('--test-skip-pattern'), name };
    const files = [...new Set(selected.map(bare))]
      .filter((file) => MODULE_FILE.test(file) && testCases.has(file))
      .sort(byUnit);
    const found = files.flatMap((file) => runFile(file, options));
    const failed = unnamed || found.some((result) => result.status === 'not ok');
    return { status: failed ? 1 : 0, text: tapText(found, { gate, location }) };
  }

  // One step of a command line as `{ status, text }`.
  function runStep(words, name) {
    const [program, ...args] = words;
    if (program === 'cd') return { status: 0, text: '' };
    if (program === 'node' && args.length === 1 && args[0] === '-v') return { status: 0, text: `${process.version}\n` };
    const paths = (from) => from.filter((word) => !word.startsWith('-'));
    if (program === 'node' && args.includes('--test')) {
      const gate = optionValues(args, '--test-reporter').includes(REPORTER);
      return runTests(args, nodeFiles(paths(args)), { name, gate, location: true, unnamed: false });
    }
    if (program === 'node' && work.has(args[0])) {
      return runTests(args, [...filesUnder(paths(args.slice(1)))], { name, gate: false, ...runnerSettings });
    }
    throw new Error(`the memory repository runs no command: ${words.join(' ')}`);
  }

  function start(slug, phase, { command, name, append }) {
    starts += 1;
    const steps = command.argv ? [command.argv] : command.shell.split(' && ').map(shellWords);
    let status = 0;
    let text = '';
    for (const words of steps) {
      const step = runStep(words, name);
      text += step.text;
      status = step.status;
      if (status !== 0) break;
    }
    const folder = folderOf(slug, phase);
    const file = `${name}.tap`;
    folder.set(file, `${append ? (folder.get(file) ?? '') : ''}${text}`);
    return { status };
  }

  // --- results and record ---

  const keyOf = (slug, phase) => `${slug}-${phase}`;
  function folderOf(slug, phase) {
    const key = keyOf(slug, phase);
    if (!results.has(key)) results.set(key, new Map());
    return results.get(key);
  }
  const resultsAt = (slug, phase) => ({ gitPath: `.git/workflow-core/gate/${keyOf(slug, phase)}`, head: refs.head });
  const tapNames = (slug, phase) => [...(results.get(keyOf(slug, phase)) ?? new Map()).keys()].sort(byUnit);

  // Saves `text` as the record file of a Phase, as a hand edit or an older version does.
  const writeRecordText = (slug, phase, text) => {
    folderOf(slug, phase);
    records.set(keyOf(slug, phase), text);
  };
  const readRecord = (slug, phase) => recordCore.parseRecord(records.get(keyOf(slug, phase)) ?? '');

  const recordedPhases = () =>
    [...results.keys()].flatMap((name) => {
      const found = /^([a-z0-9][a-z0-9-]*)-(P\d{2,})$/.exec(name);
      return found === null ? [] : [{ slug: found[1], phase: found[2] }];
    });

  // --- what the scripts read from Git ---

  function modifiedProducts() {
    const own = ancestors(refs.head);
    const base = byAge([...ancestors(refs.main)].filter((sha) => own.has(sha))).at(-1);
    const slugs = changedPaths(treeOf(base), treeOf(refs.head)).flatMap((path) => {
      const found = /^\.workflow\/plans\/([^/]+)\/|^\.workflow\/specs\/(.+)-spec\.md$/.exec(path);
      return found === null ? [] : [found[1] ?? found[2]];
    });
    return [...new Set(slugs)].sort(byUnit);
  }

  // The tracked Markdown files whose one tag line names one of `slugs`.
  function taggedDocs(slugs) {
    return [...treeOf(refs.head).keys()].filter((path) => {
      if (!path.endsWith('.md') || !work.has(path)) return false;
      const tags = work
        .get(path)
        .split('\n')
        .filter((line) => line.startsWith(TAG_START));
      const found = tags.length === 1 ? TAG_RE.exec(tags[0].replace(/\r$/, '')) : null;
      return found !== null && found[1].split(', ').some((slug) => slugs.includes(slug));
    });
  }

  const planFile = (slug) => `${PLANS}/${slug}/plan.md`;
  const phaseFile = (slug, phase) => `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;

  // What `standingFor()` of phase-record.mjs gives.
  function standing(slug, phase) {
    const none = { sha: null, reason: 'other' };
    const found = readRecord(slug, phase).suite;
    if (found?.ended !== true || typeof found.head !== 'string') return none;
    if (!ancestors(refs.head).has(found.head)) return none;
    const after = firstParentAfter(found.head).map(entryOf);
    if (after.length === 0) return null;
    const text = read(phaseFile(slug, phase));
    const cards = text === null ? [] : lateFixCore.lateFixCards(text).map((card) => ({ ...card, slug }));
    const sharedAt = (name) => {
      try {
        const { shared } = JSON.parse(atRev(name, SHARED_FILE));
        return Array.isArray(shared) ? shared.filter((path) => typeof path === 'string') : [];
      } catch {
        return [];
      }
    };
    return lateFixCore.standing(after, {
      cards,
      shared: cards.flatMap((card) => (card.preFix === null ? [] : sharedAt(card.preFix))),
      docs: taggedDocs(modifiedProducts()),
      ignoreCase,
    });
  }

  // What `lateSince()` of late-fix.mjs gives.
  function lateSince(slug, phase, since) {
    if (rev(since) === null) return null;
    return lateCommandCore.lateChanges({
      slug,
      phase,
      commits: firstParentAfter(rev(since)).map(entryOf),
      before: {
        planText: atRev(since, planFile(slug)) ?? '',
        phaseText: atRev(since, phaseFile(slug, phase)) ?? '',
      },
      now: { planText: read(planFile(slug)) ?? '', phaseText: read(phaseFile(slug, phase)) ?? '' },
    });
  }

  const port = {
    read,
    exists: (path) => work.has(clean(path)) || isDir(path),
    isDir,
    planSlugs: () =>
      [...new Set([...work.keys()].flatMap((path) => /^\.workflow\/plans\/([^/]+)\//.exec(path)?.[1] ?? []))].sort(
        byUnit,
      ),
    phaseFiles: (slug) =>
      [...work.keys()]
        .filter((path) => path.startsWith(`${PLANS}/${slug}/`))
        .map((path) => path.slice(`${PLANS}/${slug}/`.length))
        .filter((name) => !name.includes('/'))
        .sort(byUnit),
    filesUnder,
    expand,
    repositoryFiles: () => [...work.keys()].sort(byUnit),
    insideRepository,
    openResults: (slug, phase) => {
      folderOf(slug, phase);
      return resultsAt(slug, phase);
    },
    resultsAt,
    clearResults: (slug, phase) => folderOf(slug, phase).clear(),
    tapNames,
    readResult: (slug, phase, name) => results.get(keyOf(slug, phase))?.get(name) ?? null,
    start,
    atRev,
    ignoresCase: () => ignoreCase,
    fixLog: () => ({ commits: byAge(ancestors(refs.head)).map(entryOf) }),
    lateSince,
    standing,
    recordedPhases,
    modifiedProducts: () => ({ slugs: modifiedProducts() }),
    mainMerges,
    isAncestor: (sha, head) => rev(head) !== null && ancestors(rev(head)).has(rev(sha)),
    readRecord,
    writeRecord: (slug, phase, record) => writeRecordText(slug, phase, `${JSON.stringify(record)}\n`),
    cmd: false,
    reporter: REPORTER,
    // main..HEAD, newest first.
    commits: () => {
      const onMain = ancestors(refs.main);
      return byAge([...ancestors(refs.head)].filter((sha) => !onMain.has(sha)))
        .reverse()
        .map((sha) => ({ sha, subject: entryOf(sha).subject }));
    },
    // The phase file at the newest merge of `main`, or ''.
    mergedPhase: (slug, phase) => {
      const newest = mainMerges()
        .reverse()
        .find((sha) => ancestors(refs.main).has(commits.get(sha).parents[1]));
      return newest === undefined ? '' : (atRev(newest, phaseFile(slug, phase)) ?? '');
    },
    head: () => refs.head,
  };

  write('.workflow/language.md', '# Language\n');
  for (const [slug, oracle] of Object.entries(products)) {
    write(planFile(slug), planText({ oracle, phases: [['P01', 'completed']], next: 'done' }));
  }
  tests('tests/unit/parser.test.mjs', [{ title: 'parser reads a row' }]);
  for (const [slug, oracle] of Object.entries(products)) {
    tests(`${oracle}/total.test.mjs`, [{ title: `[${id('R2', '01')}] ${slug} total` }]);
  }
  commit('docs: start main');
  branch = BRANCH;
  write(planFile('calc'), planText({ oracle: 'tests/calc' }));
  write(phaseFile('calc', 'P04'), phaseText({ suite, known, trace }));
  tests('tests/calc/sum.test.mjs', [{ title: `[${id('R3', '01')}] sum adds` }]);
  commit('docs(calc): start P04');

  return {
    port,
    write,
    remove,
    // The text of a file of the working tree, or null.
    text: read,
    // Writes a test file and the cases that a runner runs from it, each `{ title, fail, skip, failsOnce, nested }`.
    // `fail` is true, or a function that says at each run whether the case fails. `text` replaces the file text.
    tests,
    commit,
    // The sha that `HEAD`, `main`, a sha, or a sha prefix names, with `^` for a parent.
    rev,
    mergeMain,
    // The test files started since the last call, sorted, with repeats.
    ran() {
      const files = log.map((entry) => entry.file).sort(byUnit);
      log = [];
      return files;
    },
    // The same starts in order, without forgetting them: `{ start, name, file, cases }`, where `start` numbers the
    // command, `name` is its result file, and `cases` holds the titles of the cases without nested ones that ran.
    starts: () => log.map((entry) => ({ ...entry, cases: [...entry.cases] })),
    // Sets what each `node <script>` runner does: `location: false` leaves out every `location:` line, and `unnamed`
    // makes it fail although its TAP names no failing test.
    runner(settings) {
      runnerSettings = { ...runnerSettings, ...settings };
    },
    // Sets the Git setting `core.ignorecase`.
    ignoreCase(value) {
      ignoreCase = value;
    },
    writeRecordText,
    readRecord,
  };
}
