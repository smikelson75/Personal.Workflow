// Branch library for route.mjs: reads git state and stops on a bad branch state. Never writes.
import { spawnSync } from 'node:child_process';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// A stop: lines for stdout; the exit code is 3.
export class BranchStop extends Error {
  constructor(lines) {
    super(lines.join('\n'));
    this.lines = lines;
    this.code = 3;
  }
}

export function git(args) {
  const res = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw res.error;
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

// The changed paths from git, as the paths git reports (a rename keeps its new path).
// -z keeps names unquoted; a rename or copy is followed by its original path, which is skipped.
export function changedPaths() {
  const res = git(['status', '--porcelain', '-z', '--untracked-files=all']);
  if (res.status !== 0) throw new Error(`git status failed: ${res.stderr.trim()}`);
  const fields = res.stdout.split('\0');
  if (fields[fields.length - 1] === '') fields.pop();
  const paths = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    paths.push(field.slice(3));
    if (/[RC]/.test(field.slice(0, 2))) i++;
  }
  return paths;
}

// The `- <folder>: <files>` lines for the paths, grouped by folder.
export function folderLines(paths) {
  const folders = new Map();
  for (const path of paths) {
    const dir = posix.dirname(path);
    const folder = dir === '.' ? './' : `${dir}/`;
    folders.set(folder, [...(folders.get(folder) ?? []), posix.basename(path)]);
  }
  return [...folders.keys()].sort().map((folder) => `- ${folder}: ${folders.get(folder).sort().join(', ')}`);
}

// The workflow/ branches that may hold the slug's Phase work (all of them for a null slug).
export function candidates(slug) {
  const res = git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/workflow/']);
  if (res.status !== 0) throw new Error(`git for-each-ref failed: ${res.stderr.trim()}`);
  const all = res.stdout.split(/\r?\n/).filter((name) => name !== '' && !name.startsWith('workflow/retire-'));
  const kept = all.filter((name) => {
    if (slug === null) return true;
    if (name === `workflow/${slug}` || name.startsWith(`workflow/${slug}-`)) return true;
    const diff = git(['diff', '--name-only', `main...${name}`, '--', `.workflow/plans/${slug}/plan.md`]);
    return diff.status === 0 && diff.stdout.trim() !== '';
  });
  return [...new Set(kept)].sort();
}

// On main, switches to the one matching Working Branch; returns its name, or null when none applies.
export function resumeFromMain(command, slug) {
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status !== 0 || head.stdout.trim() !== 'main') return null;
  if (command === 'work-planner' && slug === null) return null;
  const found = candidates(slug);
  if (found.length === 0) return null;
  if (found.length > 1) {
    throw new BranchStop([
      `Ambiguous Working Branches${slug === null ? '' : ` for ${slug}`}: ${found.join(', ')}`,
      `Switch to the intended Working Branch or delete stale branches, then rerun /${command}${slug === null ? '' : ` ${slug}`}.`,
    ]);
  }
  const branch = found[0];
  const changed = changedPaths();
  if (changed.length > 0) {
    throw new BranchStop([
      `Uncommitted changes stop /${command} from switching to ${branch}:`,
      ...folderLines(changed),
      `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /${command}.`,
    ]);
  }
  const res = git(['switch', branch]);
  if (res.status !== 0) throw new Error(`git switch failed: ${res.stderr.trim()}`);
  return branch;
}

// Merges main into a clean Working Branch that lacks it; returns the new HEAD sha, or null when skipped.
export function syncMain(command, slug, branch) {
  if (branch === 'main') return null;
  if (changedPaths().length > 0) return null;
  if (git(['merge-base', '--is-ancestor', 'main', 'HEAD']).status === 0) return null;
  const res = git(['merge', '--no-ff', '--no-edit', '-m', `chore: merge main into ${branch}`, 'main']);
  if (res.status === 0) return git(['rev-parse', 'HEAD']).stdout.trim();
  const files = git(['diff', '--name-only', '-z', '--diff-filter=U'])
    .stdout.split('\0')
    .filter((name) => name !== '')
    .sort();
  if (files.length > 0) {
    throw new BranchStop([
      `Merge conflict stops /${command}: main did not merge cleanly into ${branch}.`,
      ...files.map((file) => `- ${file}`),
      `Resolve the conflicts, commit the merge, then rerun /${command}${slug === null ? '' : ` ${slug}`}.`,
    ]);
  }
  throw new BranchStop([
    `Merge of main into ${branch} failed:`,
    ...res.stderr.split(/\r?\n/).filter((line) => line.trim() !== ''),
  ]);
}

// Puts HEAD on the Phase's Working Branch, creating it off clean main when none matches; returns its name.
export function cutBranch(slug, phase) {
  const branch = checkHead('work-planner', slug);
  if (branch !== 'main') return branch;
  const resumed = resumeFromMain('work-planner', slug);
  if (resumed !== null) return resumed;
  const changed = changedPaths();
  if (changed.length > 0) {
    throw new BranchStop([
      'Uncommitted changes stop /work-planner:',
      ...folderLines(changed),
      'Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /work-planner.',
    ]);
  }
  const name = `workflow/${slug}-p${phase.slice(1)}`;
  const res = git(['switch', '-c', name, 'main']);
  if (res.status !== 0) throw new Error(`git switch failed: ${res.stderr.trim()}`);
  return name;
}

// The checked-out branch name; a BranchStop for a detached HEAD. Checks nothing else and never writes.
export function headBranch(command) {
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status !== 0) {
    throw new BranchStop([`Detached HEAD stops /${command}: switch to main or a Working Branch and rerun.`]);
  }
  return head.stdout.trim();
}

const USAGE = 'usage: node branch.mjs <cut <slug> <PNN>|head <command>>';
const RETIRE_CMD = ['retire', 'product'].join('-');

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const [verb, slug, phase, ...rest] = argv;
  const isCut =
    verb === 'cut' && rest.length === 0 && /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2}$/.test(phase ?? '');
  const isHead = verb === 'head' && argv.length === 2 && /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '');
  if (!isCut && !isHead) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      process.stdout.write(isHead ? `Branch: ${headBranch(slug)}\n` : `Working Branch: ${cutBranch(slug, phase)}\n`);
    } catch (err) {
      if (err instanceof BranchStop) {
        process.stdout.write(`${err.lines.join('\n')}\n`);
        process.exitCode = err.code;
      } else {
        process.stderr.write(`${err.message}\n`);
        process.exitCode = 1;
      }
    }
  }
}

// The current branch name, or a BranchStop for a detached HEAD, missing main, or a merge in progress.
export function checkHead(command, slug) {
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  if (head.status !== 0) {
    throw new BranchStop([`Detached HEAD stops /${command}: switch to main or a Working Branch and rerun.`]);
  }
  const branch = head.stdout.trim();
  if (git(['show-ref', '--verify', '--quiet', 'refs/heads/main']).status !== 0) {
    throw new BranchStop([`Branch 'main' not found: /${command} requires a local 'main' branch.`]);
  }
  if (git(['rev-parse', '-q', '--verify', 'MERGE_HEAD']).status === 0) {
    const files = git(['diff', '--name-only', '-z', '--diff-filter=U'])
      .stdout.split('\0')
      .filter((name) => name !== '')
      .sort();
    throw new BranchStop([
      `Merge in progress stops /${command} on ${branch}:`,
      ...files.map((file) => `- ${file}`),
      `Resolve the conflicts, commit the merge, then rerun /${command}${slug === null ? '' : ` ${slug}`}.`,
    ]);
  }
  if ((command === 'work-planner' || command === 'pull-work') && branch.startsWith('workflow/retire-')) {
    const retireSlug = branch.slice('workflow/retire-'.length);
    throw new BranchStop([
      `retire-branch: /${command} does not run on ${branch}.`,
      `Continue: run /${RETIRE_CMD} ${retireSlug}.`,
    ]);
  }
  return branch;
}
