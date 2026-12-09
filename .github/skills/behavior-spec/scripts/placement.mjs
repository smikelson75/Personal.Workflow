// Product placement tool: resolves target Product slug, classifies placement, and validates New Product answers.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const USAGE = 'usage: node placement.mjs <check [<slug>]|resolve <slug> <answer>>';

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function listExistingSpecs() {
  if (!existsSync('.workflow/specs')) return [];
  return readdirSync('.workflow/specs', { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('-spec.md'))
    .map((d) => d.name.slice(0, -'-spec.md'.length))
    .sort(byText);
}

function mdTokens(text) {
  return [...text.matchAll(/[A-Za-z0-9._-]+\.md/g)].map((m) => m[0]);
}

function specSources(slug) {
  const path = `.workflow/specs/${slug}-spec.md`;
  if (!existsSync(path)) return new Set();
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  let inSources = false;
  const collected = [];
  for (const line of lines) {
    if (/^## Sources\s*$/.test(line)) {
      inSources = true;
      continue;
    }
    if (inSources && /^## /.test(line)) break;
    if (inSources) collected.push(line);
  }
  return new Set(mdTokens(collected.join('\n')));
}

export function resolveFromAncestry(existing) {
  if (!existsSync('.workflow/sessions')) return null;
  const finals = readdirSync('.workflow/sessions', { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.md'))
    .map((d) => d.name)
    .filter((name) => /^- Status:\s*final\s*$/m.test(readFileSync(`.workflow/sessions/${name}`, 'utf8')))
    .sort((a, b) => byText(b, a));
  if (finals.length === 0) return null;

  const queue = [finals[0]];
  const visited = new Set(queue);
  const ancestry = [];
  while (queue.length > 0) {
    const current = queue.shift();
    ancestry.push(current);
    const path = `.workflow/sessions/${current}`;
    if (!existsSync(path)) continue;
    const buildsOnLines = readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .filter((line) => /^- Builds on:/.test(line));
    for (const token of mdTokens(buildsOnLines.join('\n'))) {
      if (!visited.has(token)) {
        visited.add(token);
        queue.push(token);
      }
    }
  }

  const sourcesBySlug = new Map(existing.map((slug) => [slug, specSources(slug)]));
  for (const session of ancestry) {
    for (const slug of existing) {
      if (sourcesBySlug.get(slug).has(session)) return slug;
    }
  }
  return null;
}

export function checkPlacement(slugArg) {
  const existing = listExistingSpecs();
  const slug = slugArg === undefined ? resolveFromAncestry(existing) : slugArg;
  if (slug === null) {
    return { slug: null, kind: 'unresolved', existing, placement: null };
  }
  if (existing.includes(slug)) {
    return { slug, kind: 'existing', existing, placement: `Placement: ${slug} (existing Product)` };
  }
  if (existing.length === 0) {
    return { slug, kind: 'first', existing, placement: `Placement: ${slug} (first Product)` };
  }
  return { slug, kind: 'new', existing, placement: null };
}

export function resolveAnswer(slug, answerParts) {
  const existing = listExistingSpecs();
  const answer = answerParts.join(' ').trim();
  if (answer === '' || /^stop$/i.test(answer)) {
    return { code: 3, out: 'new-product-declined' };
  }
  const createMatch = /^create(?:\s+(\S+))?$/i.exec(answer);
  if (createMatch && (!createMatch[1] || createMatch[1].toLowerCase() === slug.toLowerCase())) {
    return {
      code: 0,
      out: JSON.stringify({ action: 'create', slug, placement: `Placement: ${slug} (new Product)` }),
    };
  }
  const foldMatch = /^fold\s+into\s+(\S+)$/i.exec(answer);
  if (foldMatch) {
    const rawTarget = foldMatch[1];
    const target = rawTarget.toLowerCase();
    if (existing.includes(target)) {
      return {
        code: 0,
        out: JSON.stringify({ action: 'fold', slug: target, placement: `Placement: ${target} (existing Product)` }),
      };
    }
    return {
      code: 1,
      out: `Unknown Product ${rawTarget}: choose create ${slug}, fold into <existing-slug>, or stop.`,
    };
  }
  return {
    code: 1,
    out: `Invalid choice: choose create ${slug}, fold into <existing-slug>, or stop.`,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [verb, ...rest] = process.argv.slice(2);
  if (verb === 'check' && rest.length <= 1 && (rest.length === 0 || SLUG_RE.test(rest[0]))) {
    process.stdout.write(`${JSON.stringify(checkPlacement(rest[0]))}\n`);
  } else if (verb === 'resolve' && rest.length >= 1 && SLUG_RE.test(rest[0])) {
    const res = resolveAnswer(rest[0], rest.slice(1));
    process.stdout.write(`${res.out}\n`);
    process.exitCode = res.code;
  } else {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  }
}
