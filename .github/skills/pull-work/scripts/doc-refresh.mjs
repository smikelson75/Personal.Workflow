// Tracked-doc refresh library: discovers tagged docs, commits rewrites, and flags non-doc Gate reruns.
// Exit 0: ok. Exit 2: usage on stderr. Exit 3: non-doc paths changed. Exit 5: commit hook rejected.
// Usage: node doc-refresh.mjs <list [<slug>...]|commit [<slug>...] [--subject <text>]>
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedPaths, git } from './branch.mjs';
import { modifiedProducts } from './land.mjs';
import { findTagged } from './tracked-docs.mjs';

const USAGE = 'usage: node doc-refresh.mjs <list [<slug>...]|commit [<slug>...] [--subject <text>]>';
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

const nonEmpty = (text) => text.split(/\r?\n/).filter((line) => line !== '');

export function refreshSubject(slugs = modifiedProducts()) {
  return slugs.length === 1 ? `docs(${slugs[0]}): refresh tracked docs` : 'docs: refresh tracked docs';
}

export function formatTrackedDocsLine(slugs, matched, refreshed) {
  if (matched.length === 0) {
    return `Tracked Docs: none tagged for ${slugs.length > 0 ? slugs.join(', ') : 'none'}`;
  }
  const refreshedSet = new Set(refreshed);
  const unchanged = matched.filter((path) => !refreshedSet.has(path));
  const parts = [];
  if (refreshed.length > 0) parts.push(`refreshed ${refreshed.join(', ')}`);
  if (unchanged.length > 0) parts.push(`unchanged ${unchanged.join(', ')}`);
  return `Tracked Docs: ${parts.join('; ')}`;
}

export function listDocs(slugs = modifiedProducts()) {
  const paths = findTagged(slugs).map((entry) => entry.path);
  return {
    code: 0,
    lines: paths.length > 0 ? paths : [formatTrackedDocsLine(slugs, [], [])],
  };
}

export function commitRefresh(slugs = modifiedProducts(), subjectOverride = null) {
  const matched = findTagged(slugs).map((entry) => entry.path);
  const changed = changedPaths();
  if (changed.length === 0) {
    return { code: 0, lines: [formatTrackedDocsLine(slugs, matched, [])] };
  }

  const add = git(['add', '--', ...changed]);
  if (add.status !== 0) {
    throw new Error(`git add failed: ${(add.stderr || add.stdout).trim()}`);
  }

  const subject = subjectOverride ?? refreshSubject(slugs);
  const commit = git(['commit', '-m', subject]);
  if (commit.status !== 0) {
    const reset = git(['reset']);
    if (reset.status !== 0) {
      throw new Error(`git reset failed: ${(reset.stderr || reset.stdout).trim()}`);
    }
    const hookOutput = [...nonEmpty(commit.stdout), ...nonEmpty(commit.stderr)].filter(
      (line) => line.trim() !== '',
    );
    return {
      code: 5,
      lines: ['Refresh commit hook rejected (hook-rejected):', ...hookOutput],
    };
  }

  const short7Res = git(['rev-parse', '--short=7', 'HEAD']);
  if (short7Res.status !== 0) {
    throw new Error(`git rev-parse failed: ${short7Res.stderr.trim()}`);
  }
  const short7 = short7Res.stdout.trim();
  const matchedSet = new Set(matched);
  const refreshed = changed.filter((path) => matchedSet.has(path));
  const nonDoc = changed.filter((path) => !matchedSet.has(path));

  const lines = [`Refreshed: ${short7} ${subject}`];
  if (nonDoc.length > 0) {
    lines.push(`Non-doc paths changed (rerun Gate): ${nonDoc.join(', ')}`);
  }
  lines.push(formatTrackedDocsLine(slugs, matched, refreshed));
  return { code: nonDoc.length > 0 ? 3 : 0, lines };
}

function parseCli(argv) {
  if (argv.length === 0) return null;
  const [verb, ...rest] = argv;
  if (verb !== 'list' && verb !== 'commit') return null;

  const slugs = [];
  let subject = null;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === '--subject') {
      if (verb !== 'commit' || subject !== null || i + 1 >= rest.length) return null;
      const value = rest[++i];
      if (!value || value.startsWith('--')) return null;
      subject = value;
    } else if (arg.startsWith('-') || !SLUG_RE.test(arg)) {
      return null;
    } else {
      slugs.push(arg);
    }
  }
  return { verb, slugs, subject };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const parsed = parseCli(process.argv.slice(2));
  if (parsed === null) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      const slugs = parsed.slugs.length > 0 ? parsed.slugs : undefined;
      const out =
        parsed.verb === 'list' ? listDocs(slugs) : commitRefresh(slugs, parsed.subject);
      process.stdout.write(`${out.lines.join('\n')}\n`);
      process.exitCode = out.code;
    } catch (err) {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 1;
    }
  }
}
