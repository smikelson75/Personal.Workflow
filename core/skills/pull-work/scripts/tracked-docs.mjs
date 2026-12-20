// Tag-line tool: finds, checks, and writes `<!-- tracked-doc: <slug>[, <slug>...] -->` lines in Markdown docs.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeSpans } from './gate-core.mjs';
import { asRuntimePath, isWorkflowSource } from './workflow-source.mjs';

export const TAG_RE =
  /^<!-- tracked-doc: ([a-z0-9]+(?:-[a-z0-9]+)*(?:, [a-z0-9]+(?:-[a-z0-9]+)*)*) -->$/;

const USAGE = 'usage: node tracked-docs.mjs <find <slug>...|check|tag <path> <slug>>';

function git(args) {
  const res = spawnSync('git', args, { encoding: 'utf8' });
  if (res.error) throw res.error;
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const specExists = (slug) => existsSync(`.workflow/specs/${slug}-spec.md`);

// Every line starting a tag, across tracked Markdown files.
export function tagLines() {
  const res = git(['grep', '-n', '-I', '-e', '^<!-- tracked-doc:', '--', '*.md']);
  if (res.status === 1) return [];
  if (res.status !== 0) throw new Error(`git grep failed: ${res.stderr.trim()}`);
  const out = [];
  for (const raw of res.stdout.split('\n')) {
    const row = raw.replace(/\r$/, '');
    if (row === '') continue;
    const m = /^(.*?):(\d+):(.*)$/s.exec(row);
    if (m) out.push({ path: m[1], line: Number(m[2]), text: m[3] });
  }
  return out;
}

function byPath(lines) {
  const map = new Map();
  for (const t of lines) map.set(t.path, [...(map.get(t.path) ?? []), t]);
  return map;
}

export function findTagged(slugs) {
  const found = [];
  for (const [path, lines] of byPath(tagLines())) {
    if (lines.length !== 1) continue;
    const m = TAG_RE.exec(lines[0].text);
    if (!m) continue;
    const have = m[1].split(', ');
    if (slugs.some((s) => have.includes(s))) found.push({ path, slugs: m[1] });
  }
  return found.sort((a, b) => byText(a.path, b.path));
}

function humanFacing(path, workflowSource) {
  const runtime = asRuntimePath(path, workflowSource);
  if (!runtime.endsWith('.md')) return false;
  if (runtime.startsWith('.github/skills/') || runtime.startsWith('.workflow/')) return false;
  return runtime.startsWith('docs/') || posix.basename(runtime) === 'README.md';
}

function humanFolder(path) {
  return path === 'docs' || path === 'docs/' || path.startsWith('docs/');
}

function backticked(text) {
  return codeSpans(text);
}

function planFindings(file, marker, label, workflowSource) {
  const findings = [];
  readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .forEach((text, i) => {
      if (!text.startsWith(marker)) return;
      for (const path of backticked(text)) {
        if (humanFacing(path, workflowSource) || humanFolder(path)) {
          findings.push({ path: file, line: i + 1, msg: `${label} human-facing doc ${path}` });
        }
      }
    });
  return findings;
}

export function checkRepo() {
  const findings = [];
  const workflowSource = isWorkflowSource();
  for (const [path, lines] of byPath(tagLines())) {
    lines.slice(1).forEach((t) => findings.push({ path, line: t.line, msg: 'more than one tag line' }));
    const first = lines[0];
    const m = TAG_RE.exec(first.text);
    if (!m) {
      findings.push({ path, line: first.line, msg: 'malformed tag line' });
      continue;
    }
    const slugs = m[1].split(', ');
    const seen = new Set();
    const dups = new Set();
    for (const s of slugs) (seen.has(s) ? dups : seen).add(s);
    for (const s of dups) findings.push({ path, line: first.line, msg: `duplicate slug ${s}` });
    for (const s of new Set(slugs)) {
      if (!specExists(s)) findings.push({ path, line: first.line, msg: `unknown Product ${s}` });
    }
  }
  if (existsSync('.workflow/plans')) {
    for (const dir of readdirSync('.workflow/plans', { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const base = `.workflow/plans/${dir.name}`;
      if (existsSync(`${base}/plan.md`)) {
        findings.push(...planFindings(`${base}/plan.md`, '- Oracle:', 'Oracle names', workflowSource));
      }
      for (const f of readdirSync(base)) {
        if (/^phase-.*\.md$/.test(f)) {
          findings.push(...planFindings(`${base}/${f}`, '- **Acceptance tests:**', 'Acceptance tests name', workflowSource));
        }
      }
    }
  }
  return findings
    .sort((a, b) => byText(a.path, b.path) || a.line - b.line)
    .map((f) => `${f.path}:${f.line}: ${f.msg}`);
}

class TagError extends Error {}

export function tagDoc(path, slug) {
  const tracked = git(['ls-files', '--', path]);
  if (tracked.status !== 0 || tracked.stdout.trim() === '' || !path.endsWith('.md')) {
    throw new TagError(`not a tracked Markdown file: ${path}`);
  }
  if (!specExists(slug)) throw new TagError(`unknown Product ${slug}`);
  const lines = tagLines().filter((t) => t.path === path);
  if (lines.length > 1 || (lines.length === 1 && !TAG_RE.test(lines[0].text))) {
    throw new TagError(`fix tag lines first: ${path}`);
  }
  const text = readFileSync(path, 'utf8');
  if (lines.length === 1) {
    const have = TAG_RE.exec(lines[0].text)[1].split(', ');
    if (have.includes(slug)) return { result: 'unchanged', slugs: have };
    const slugs = [...have, slug];
    const next = text.replace(/^<!-- tracked-doc: [^\r\n]*?-->/m, () => `<!-- tracked-doc: ${slugs.join(', ')} -->`);
    writeFileSync(path, next);
    return { result: 'tagged', slugs };
  }
  const eol = /^[^\n]*\r\n/.test(text) ? '\r\n' : '\n';
  const body = text === '' || text.endsWith('\n') ? text : text + eol;
  writeFileSync(path, `${body}${eol}<!-- tracked-doc: ${slug} -->${eol}`);
  return { result: 'tagged', slugs: [slug] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [verb, ...rest] = process.argv.slice(2);
  if (!((verb === 'find' && rest.length >= 1) || (verb === 'check' && rest.length === 0) || (verb === 'tag' && rest.length === 2))) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      if (verb === 'find') {
        const rows = findTagged(rest).map((f) => `${f.path}: ${f.slugs}`);
        if (rows.length) process.stdout.write(`${rows.join('\n')}\n`);
      } else if (verb === 'check') {
        const rows = checkRepo();
        if (rows.length) {
          process.stdout.write(`${rows.join('\n')}\n`);
          process.exitCode = 1;
        }
      } else {
        const out = tagDoc(rest[0], rest[1]);
        process.stdout.write(
          out.result === 'tagged' ? `tagged ${rest[0]}: ${out.slugs.join(', ')}\n` : `unchanged ${rest[0]}\n`,
        );
      }
    } catch (err) {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 1;
    }
  }
}
