// Temp Project Repo for the /queue tests: builds the Feature Queue, Sessions, specs, Plans, and Incubations, and runs queue.mjs.
// Every builder only writes files; call `commit(message)` to commit them. Call `cleanup()` in a finally block.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

export const SCRIPT = join(repoRoot, 'core/skills/queue/scripts/queue.mjs');
export const QUEUE_FILE = '.workflow/feature-queue.json';
export const NEXT_EMPTY = 'Next: none - the Feature Queue is empty. Add work with /queue <idea>.';
export const NEXT_ALL_DONE = 'Next: none - every Feature is done. Add work with /queue <idea>.';

// The output lines of a text that ends in one line feed.
export function linesOf(text) {
  const out = text.split('\n');
  if (out[out.length - 1] === '') out.pop();
  return out;
}

// The file text of a Feature Queue, in the layout that R186 names.
export function queueText({ features = [], relief = null } = {}) {
  return `${JSON.stringify({ features, relief }, null, 2)}\n`;
}

// A Session text. `tags` gives one tagged requirement per slug; with no tags the one requirement is untagged.
// `names` is an Incubation path that the text names. `supersedes` is a Session file name.
export function sessionText(file, { status = 'final', tags = [], names = null, supersedes = null } = {}) {
  const [, date, hour, minute] = /^context-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\.md$/.exec(file);
  const requirements = tags.length > 0
    ? tags.map((slug, i) => `- R${i + 1} - \`${slug}\`: it works. Accept: it passes.`)
    : ['- R1 - it works. Accept: it passes.'];
  return [
    `# Context - ${date} ${hour}:${minute}`,
    '',
    `- Status: ${status}`,
    `- Relationship: ${supersedes === null ? 'new' : 'amend'}`,
    '- Size: small',
    ...(supersedes === null ? [] : [`- Supersedes: \`${supersedes}\``]),
    '',
    '## Existing Solution',
    names === null ? '- none' : `- Background: \`${names}\` (graduated).`,
    '',
    '## Requirements',
    ...requirements,
    '',
  ].join('\n');
}

export function specText(slug, sessions, { note = 'base' } = {}) {
  const named = sessions.length === 0 ? 'none' : sessions.map((name) => `\`${name}\``).join(', ');
  return [
    `# ${slug} spec`,
    '',
    '## Sources',
    `- Sessions: ${named}`,
    '',
    '## Requirements',
    '',
    '### R1 - It works',
    `- Rules: ${note}`,
    '',
  ].join('\n');
}

// `rows` is [[phase, status]]. `reconciled` is a commit hash, or null for no Reconciled line.
export function planText(slug, { next, reconciled = null, rows = [['P01', 'completed']] }) {
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Lane: standard',
    `- Next: ${next}`,
    ...(reconciled === null ? [] : [`- Reconciled: \`${reconciled}\``]),
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    ...rows.map(([phase, status]) => `| ${phase} | work | ${status} | R1 | |`),
    '',
  ].join('\n');
}

// A phase file with one Card per [id, kind] pair.
export function phaseText(phase, cards) {
  return [
    `# ${phase} - work`,
    '',
    ...cards.flatMap(([id, kind]) => [`## ${id} - work`, '', `- **Kind:** ${kind}`, '- **Goal:** work', '']),
  ].join('\n');
}

// A repository on `main` with one commit that holds `.workflow/language.md` and `src/app.mjs`.
export function queueRepo() {
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stdout}${res.stderr}`);
    return res.stdout.trimEnd();
  };
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n');
  repo.write('src/app.mjs', 'export const app = 1;\n');
  repo.commit('docs: start');

  const run = (args = ['status'], { cwd = repo.dir, script = SCRIPT, env = process.env } = {}) => {
    const res = spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' });
    return { status: res.status, stdout: res.stdout, stderr: res.stderr };
  };

  const specPath = (slug) => `.workflow/specs/${slug}-spec.md`;
  return {
    dir: repo.dir,
    write: repo.write,
    commit: repo.commit,
    cleanup: repo.cleanup,
    git,
    run,
    // The stdout lines of a status run that must exit 0.
    status(opts) {
      const res = run(['status'], opts);
      if (res.status !== 0) throw new Error(`status exited ${res.status}: ${res.stderr}`);
      return linesOf(res.stdout);
    },
    queue(content) {
      repo.write(QUEUE_FILE, queueText(content));
    },
    incubation(slug, status) {
      repo.write(`.workflow/incubations/${slug}.md`, `# Incubation - ${slug}\n\nStatus: ${status}\n`);
    },
    session(file, opts) {
      repo.write(`.workflow/sessions/${file}`, sessionText(file, opts));
    },
    spec(slug, sessions, opts) {
      repo.write(specPath(slug), specText(slug, sessions, opts));
    },
    // Writes the Plan. With no `reconciled`, its line names the commit that last changed the committed spec.
    plan(slug, opts) {
      const point = opts.reconciled === undefined
        ? git('log', '-1', '--format=%H', '--', specPath(slug)) || null
        : opts.reconciled;
      repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, { ...opts, reconciled: point }));
    },
    phase(slug, phase, cards) {
      repo.write(`.workflow/plans/${slug}/phase-${phase.slice(1)}.md`, phaseText(phase, cards));
    },
    // Commits a spec that names the Sessions, then a Plan reconciled with it. Returns the Plan's commit.
    land(slug, sessions, { next = 'done', rows, note } = {}) {
      repo.write(specPath(slug), specText(slug, sessions, { note }));
      repo.commit(`docs(${slug}): spec`);
      this.plan(slug, { next, rows });
      return repo.commit(`docs(${slug}): plan`);
    },
  };
}
