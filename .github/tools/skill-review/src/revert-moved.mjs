// `revertMoved` (R72-23..32): take a change commit from before the move to `core/` out of the files at their
// present paths. Each file is merged three ways against HEAD, so later edits stay. Nothing is written to the
// index or the working tree unless every file merged.
import { spawnSync } from 'node:child_process';

function git(root, env, args) {
  return spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env });
}

function mustGit(root, env, args) {
  const res = git(root, env, args);
  if (res.status !== 0) {
    throw new Error(`${res.stderr ?? ''}`.trim() || res.error?.message || `git ${args[0]} failed`);
  }
  return res.stdout;
}

// The files the commit changed: [{ status, oldBlob, newBlob, path }].
function changedFiles(root, env, sha) {
  const parts = mustGit(root, env, ['diff-tree', '--root', '-r', '-z', '--no-renames', '--no-commit-id', sha]).split('\0');
  const files = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    if (!parts[i].startsWith(':')) break;
    const fields = parts[i].slice(1).split(' ');
    files.push({ oldBlob: fields[2], newBlob: fields[3], status: fields[4][0], path: parts[i + 1] });
  }
  return files;
}

const presentPath = (p) => (p.startsWith('.github/') ? `core/${p.slice('.github/'.length)}` : p);

export function revertMoved({ root, env, sha }) {
  const ignoreCase = git(root, env, ['config', '--bool', 'core.ignorecase']).stdout.trim() === 'true';
  const fold = (p) => (ignoreCase ? p.toLowerCase() : p);

  const headNames = mustGit(root, env, ['ls-tree', '-r', '-z', '--name-only', 'HEAD']).split('\0').filter(Boolean);
  const inHead = new Map();
  for (const name of headNames) if (!inHead.has(fold(name))) inHead.set(fold(name), name);

  const conflicts = [];
  const merges = [];
  for (const file of changedFiles(root, env, sha)) {
    const present = presentPath(file.path);
    const headPath = inHead.get(fold(present));
    if (file.status !== 'M' || headPath === undefined) {
      conflicts.push(headPath ?? present);
      continue;
    }
    const entry = mustGit(root, env, ['ls-tree', 'HEAD', '--', headPath]).split('\t')[0].split(' ');
    const [mode, , headBlob] = entry;
    const res = git(root, env, ['merge-file', '--object-id', headBlob, file.newBlob, file.oldBlob]);
    if (res.status === 0) {
      merges.push({ mode, blob: res.stdout.trim(), path: headPath });
    } else if (res.status >= 1 && res.status <= 127) {
      conflicts.push(headPath);
    } else {
      throw new Error(`${res.stderr ?? ''}`.trim() || res.error?.message || 'git merge-file failed');
    }
  }

  if (conflicts.length) return { conflicts: [...new Set(conflicts)].sort() };

  for (const m of merges) {
    mustGit(root, env, ['update-index', '--cacheinfo', `${m.mode},${m.blob},${m.path}`]);
    mustGit(root, env, ['checkout-index', '-f', '--', m.path]);
  }
  return { conflicts: [] };
}
