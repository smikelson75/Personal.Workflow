// Turns /pull-work and /work-planner arguments into a slug and a bug description.
// Prints JSON {"slug","bug"} to stdout. Problems go to stderr, one per line.
// Exit 0 (ok), 2 (usage error).
// Usage: node parse-args.mjs [--command <work-planner|pull-work>] [<argument text>...]   (run from the repository root)

const PLANNER_USAGE = '/work-planner [<slug>] bug: <description>';
const PULL_USAGE = '/pull-work [<slug>]';
const SCRIPT_USAGE = 'usage: node parse-args.mjs [--command <work-planner|pull-work>] [<argument text>...]';
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const BUG = /^(?:(\S+?)\s+)?bug:([\s\S]*)$/;

function fail(line) {
  console.error(line);
  process.exit(2);
}

function print(slug, bug) {
  process.stdout.write(`${JSON.stringify({ slug, bug })}\n`);
  process.exit(0);
}

let command = 'pull-work';
let rest = process.argv.slice(2);
if (rest[0] === '--command') {
  command = rest[1];
  rest = rest.slice(2);
  if (command !== 'work-planner' && command !== 'pull-work') {
    fail(SCRIPT_USAGE);
  }
}

const text = rest.join(' ').trim();

// Both commands parse the same grammar; only the usage line for an invalid input differs.
// An empty bug description always points to /work-planner, which owns defect reports.
const INVALID_USAGE = command === 'work-planner' ? PLANNER_USAGE : PULL_USAGE;

const match = BUG.exec(text);
if (match) {
  const slug = match[1] ?? null;
  const bug = match[2].trim();
  if (slug !== null && !SLUG.test(slug)) {
    fail(INVALID_USAGE);
  }
  if (bug === '') {
    fail(PLANNER_USAGE);
  }
  print(slug, bug);
}

if (text !== '' && !SLUG.test(text)) {
  fail(INVALID_USAGE);
}

print(text === '' ? null : text, null);
