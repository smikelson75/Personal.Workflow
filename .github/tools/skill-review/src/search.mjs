import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from './logs.mjs';
import { buildPools, gitToplevel, knownSkills, nowOf } from './pool.mjs';
import { homeFor } from './record.mjs';
import { readReviewRecord } from './review-record.mjs';
import { maskLines } from './secrets.mjs';
import { classify } from './records.mjs';
import { clockOf } from './transcript.mjs';

const USAGE = 'skill-review search-input <skill> <statement> [--out <dir>]';
const NO_MATCH = 'skill-review: no Conversation matches the statement';
const RULES = fileURLToPath(new URL('./search-rules.md', import.meta.url));

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

function parseArgs(args) {
  const out = { positional: [], outDir: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out.outDir = args[++i] ?? null;
    else out.positional.push(args[i]);
  }
  return out;
}

function two(n) {
  return String(n).padStart(2, '0');
}

// Epoch ms of the first record that carries a valid timestamp, or null.
function startOf(lines) {
  for (const line of lines) {
    const rec = parseLine(line);
    const t = typeof rec?.timestamp === 'string' ? Date.parse(rec.timestamp) : NaN;
    if (!Number.isNaN(t)) return t;
  }
  return null;
}

// Local `YYYY-MM-DD HH:mm` of epoch ms.
function startedLabel(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// The digest of one Conversation: its start and the typed Developer and assistant text, masked.
function digest(conv, n, start) {
  const out = [`# K${n}`, `Started: ${start === null ? 'unknown' : startedLabel(start)}`];
  for (const line of conv.lines) {
    const rec = parseLine(line);
    if (rec === null) continue;
    const { role, text } = classify(rec, conv.harness);
    if (text === '') continue;
    const flat = text.replace(/\r\n|\r|\n/g, ' ');
    if (role === 'user' && rec.isMeta !== true) out.push(`${clockOf(rec)} user: ${flat}`);
    else if (role === 'assistant') out.push(`${clockOf(rec)} assistant: ${flat}`);
  }
  return maskLines(`${out.join('\n')}\n`).text;
}

// True when <dir> holds a meta.json whose kind is `search`.
function isSearchFolder(dir) {
  const file = join(dir, 'meta.json');
  if (!existsSync(file)) return false;
  try {
    return JSON.parse(readFileSync(file, 'utf8'))?.kind === 'search';
  } catch {
    return false;
  }
}

// Newest start first; ties by Conversation ID.
function newestFirst(a, b) {
  const ka = a.start ?? -Infinity;
  const kb = b.start ?? -Infinity;
  if (ka !== kb) return ka > kb ? -1 : 1;
  return a.conv.id < b.conv.id ? -1 : a.conv.id > b.conv.id ? 1 : 0;
}

// `search-input <skill> <statement> [--out <dir>]`: writes the search folder for matching Conversations.
export function searchInputCommand(args, env, cwd) {
  const { positional, outDir: outArg } = parseArgs(args);
  const home = homeFor(env);
  if (!home) return fail('home-layout-required', 'start the Harness with the Launch Script');

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return fail(err.category, err.detail);
    throw err;
  }

  const [skill, statementArg] = positional;
  if (skill === undefined || statementArg === undefined) return fail('usage', USAGE);
  const known = knownSkills(home);
  if (!known.includes(skill)) {
    return { lines: [`skill-review failed: unknown-skill: ${skill}`, `known skills: ${known.join(', ')}`], code: 1 };
  }
  const statement = statementArg.trim();
  if (statement === '') return { lines: ['skill-review failed: empty-statement'], code: 1 };

  const projectRoot = gitToplevel(cwd);
  const now = nowOf(env);
  const { notices, pools } = buildPools({ home, projectRoot, env, now, record, known, includeDeep: true });
  const members = (pools.get(skill) ?? []).map((conv) => ({ conv, start: startOf(conv.lines) })).sort(newestFirst);
  const lines = [...notices];
  if (!members.length) {
    lines.push(NO_MATCH);
    return { lines, code: 0 };
  }

  const outDir = resolve(outArg ?? join(tmpdir(), `skill-review-search-${basename(projectRoot ?? cwd)}-${skill}`));
  // Replace only a folder this command made earlier; never delete anything else.
  if (existsSync(outDir)) {
    if (!statSync(outDir).isDirectory()) return fail('out-not-empty', outDir);
    const empty = readdirSync(outDir).length === 0;
    if (!empty && !isSearchFolder(outDir)) return fail('out-not-empty', outDir);
    rmSync(outDir, { recursive: true, force: true });
  }

  const candidates = {};
  const digests = {};
  members.forEach(({ conv, start }, i) => {
    const ref = `K${i + 1}`;
    candidates[ref] = { harness: conv.harness, id: conv.id, file: conv.file };
    digests[`${ref}.md`] = digest(conv, i + 1, start);
  });

  const meta = {
    kind: 'search',
    skill,
    projectRoot,
    createdAt: new Date(now).toISOString(),
    notices,
    candidates,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  writeFileSync(join(outDir, 'statement.txt'), `${statement}\n`);
  copyFileSync(RULES, join(outDir, 'instructions.md'));
  for (const [name, text] of Object.entries(digests)) writeFileSync(join(outDir, name), text);

  lines.push(`skill-review: search folder: ${outDir}`, `skill-review: ${members.length} Conversations to compare`);
  return { lines, code: 0 };
}
