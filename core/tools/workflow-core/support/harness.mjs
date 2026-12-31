import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

export function read(rel) {
  return readFileSync(join(repoRoot, rel), 'utf8');
}

export function lines(rel) {
  return read(rel).split(/\r?\n/);
}

export function files(relDir) {
  const out = [];
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const childRel = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(join(abs, entry.name), childRel);
      else out.push(childRel);
    }
  };
  walk(join(repoRoot, relDir), relDir.replace(/\\/g, '/').replace(/\/+$/, ''));
  return out.sort();
}

function gitIn(dir) {
  return (...args) => {
    const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
}

function readIfPresent(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

// The commit ID of HEAD as the files of `.git` hold it, or undefined when only Git can tell.
function headFromFiles(gitDir) {
  try {
    const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
    const name = /^ref: (.+)$/.exec(head)?.[1];
    let id = head;
    if (name !== undefined) {
      id =
        readIfPresent(join(gitDir, name))?.trim() ??
        readIfPresent(join(gitDir, 'packed-refs'))
          ?.split('\n')
          .map((line) => line.trim().split(' '))
          .find(([, ref]) => ref === name)?.[0];
    }
    return /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

function repoAt(dir) {
  const git = gitIn(dir);
  return {
    dir,
    write(rel, text) {
      const target = join(dir, rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text);
    },
    commit(message) {
      git('add', '-A');
      git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--allow-empty', '-m', message);
      return headFromFiles(join(dir, '.git')) ?? git('rev-parse', 'HEAD');
    },
    run(scriptRel, args = [], opts = {}) {
      const res = spawnSync(process.execPath, [join(repoRoot, scriptRel), ...args], {
        cwd: dir,
        input: opts.input ?? '',
        encoding: 'utf8',
      });
      return { status: res.status, stdout: res.stdout, stderr: res.stderr };
    },
    cleanup() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

const templates = [];

process.on('exit', () => {
  for (const dir of templates) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // The exit code of the process must stay.
    }
  }
});

// Returns a function that gives a new repository copied from the template. `build()` returns the folder of the
// template and runs on the first call; after a throw it runs again on the next call.
export function fromTemplate(build) {
  let template;
  return () => {
    if (template === undefined) {
      template = build();
      templates.push(template);
    }
    const dir = mkdtempSync(join(tmpdir(), 'wfcore-'));
    cpSync(template, dir, { recursive: true });
    return repoAt(dir);
  };
}

export const tempRepo = fromTemplate(() => {
  const dir = mkdtempSync(join(tmpdir(), 'wfcore-'));
  const git = gitIn(dir);
  try {
    git('init', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  return dir;
});
