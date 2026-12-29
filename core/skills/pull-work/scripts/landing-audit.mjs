// Landing Audit: prints the audit block for Phases completed on the Working Branch. Read-only.
// Exit 0: lines on stdout. Exit 2: usage on stderr. Exit 3: stop line on stdout. Exit 1: error on stderr.
// Usage: node landing-audit.mjs   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DROPPED, FOLLOW_UP, formatAudit, parseCards, REVIEW, SCOPE, SIBLING } from './landing-audit-core.mjs';
import { modifiedProducts, productState } from './land.mjs';

const USAGE = 'usage: node landing-audit.mjs';

function git(args) {
  const res = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw res.error;
  return res;
}

function readCards(slug, phase) {
  const path = `.workflow/plans/${slug}/phase-${String(Number(phase.slice(1))).padStart(2, '0')}.md`;
  return existsSync(path) ? parseCards(readFileSync(path, 'utf8')) : [];
}

// A Product's lock facts from its plan.md: the locked tests' hash, and whether it is a small-lane Product.
function readLock(slug) {
  const text = readFileSync(`.workflow/plans/${slug}/plan.md`, 'utf8');
  return {
    testsLocked: /^- Tests locked:\s*`([0-9a-f]{7,40})`/m.exec(text)?.[1] ?? null,
    smallLane: /^- Tests locked: none \(small lane\)\s*$/m.test(text),
  };
}

// Adds each branch commit's audit trailers to the audited Phase they name, numbered in commit order.
function addRecords(products) {
  const res = git(['log', '--reverse', '--format=%H%x1f%s%x1f%B%x1e', 'main..HEAD']);
  if (res.status !== 0) throw new Error(`git log failed: ${res.stderr.trim()}`);
  const phases = new Map(products.flatMap((p) => p.phases.map((phase) => [`${p.slug} ${phase.id}`, phase])));
  let order = 0;
  const add = (slug, id, record) => phases.get(`${slug} ${id}`)?.records.push({ ...record, order: order++ });
  for (const commit of res.stdout.split('\x1e')) {
    const [, subject = '', body = ''] = commit.split('\x1f');
    const slug = SCOPE.exec(subject)?.[1];
    if (slug === undefined) continue;
    for (const line of body.split(/\r?\n/)) {
      let m = REVIEW.exec(line);
      if (m !== null) {
        const [contract, trust, sibling, fix, dropped] = m.slice(3).map(Number);
        add(slug, m[1], { type: 'review', kind: m[2], contract, trust, sibling, fix, dropped });
      } else if ((m = DROPPED.exec(line)) !== null) {
        add(slug, m[1], { type: 'dropped', text: m[2] });
      } else if ((m = SIBLING.exec(line)) !== null) {
        add(slug, m[1], { type: 'sibling', card: m[2] });
      } else if ((m = FOLLOW_UP.exec(line)) !== null) {
        add(slug, m[1], { type: 'follow-up', path: m[2], line: m[3], defect: m[4], owner: m[5] });
      }
    }
  }
}

function auditLines() {
  const products = modifiedProducts()
    .map(productState)
    .filter((state) => state.hasPlan && state.completed.length > 0)
    .map(({ slug, completed }) => ({
      slug,
      ...readLock(slug),
      phases: completed.map((id) => ({ id, cards: readCards(slug, id), records: [] })),
    }));
  if (products.length === 0) return [];
  addRecords(products);
  return formatAudit({ multi: products.length > 1, products });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    try {
      if (git(['symbolic-ref', '-q', '--short', 'HEAD']).stdout.trim() === 'main') {
        process.stdout.write('Landing Audit: HEAD is on main.\n');
        process.exitCode = 3;
      } else {
        process.stdout.write(
          auditLines()
            .map((line) => `${line}\n`)
            .join(''),
        );
      }
    } catch (err) {
      process.stderr.write(`landing-audit: ${err.message}\n`);
      process.exitCode = 1;
    }
  }
}
