// Landing Audit: prints the audit block for Phases completed on the Working Branch. Read-only.
// Exit 0: lines on stdout. Exit 2: usage on stderr. Exit 3: stop line on stdout. Exit 1: error on stderr.
// Usage: node landing-audit.mjs   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modifiedProducts, productState } from './land.mjs';

const USAGE = 'usage: node landing-audit.mjs';
const CARD_HEAD = /^## (S\d+) - (.+)$/;
const FIX_TITLE = /^Review round \d+ fix: (.+)$/;
const FILES_LINE = /^- \*\*Files:\*\*(.*)$/;
const RETRY_LINE = /^- \*\*Retry (\d+):\*\* (.+)$/;
const VERDICT_LINE = /^- \*\*Verdict:\*\* (approve|reject)$/;
const ORACLE_KINDS = [
  ['Repair fixtures for ', 'fixture repair'],
  ['Regression cases for ', 'regression case'],
];
const SCOPE = /^[a-z]+\(([^)]+)\)!?:/;
const REVIEW = /^Audit-Review: (P\d+) (sweep|refix|merge) contract=(\d+) trust=(\d+) sibling=(\d+) fix=(\d+) dropped=(\d+)$/;
const DROPPED = /^Audit-Dropped: (P\d+) (\S+:\d+ - .+)$/;
const SIBLING = /^Audit-Sibling: (P\d+) (S\d+)$/;

// The first capture of every line that matches.
const captures = (lines, pattern) => lines.map((line) => pattern.exec(line)).filter((match) => match !== null);

const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);

// Every Card of the audited Phases, in Product, Phase, Card order, with the facts the audit reads.
function cardFacts(products, prefix) {
  return products.flatMap((product) =>
    product.phases.flatMap((phase) =>
      phase.cards.map((card) => {
        const lines = card.body.split(/\r?\n/);
        const files = captures(lines, FILES_LINE)
          .flatMap((match) => match[1].split(';'))
          .filter((entry) => /^(create|edit) /.test(entry.trim()));
        return {
          key: `${product.slug} ${phase.id} ${card.id}`,
          name: `${prefix(product.slug)}${card.id}`,
          defect: FIX_TITLE.exec(card.title)?.[1] ?? null,
          files: files.length,
          retries: captures(lines, RETRY_LINE).map((match) => ({ n: match[1], diagnosis: match[2] })),
          oracle: ORACLE_KINDS.find(([start]) => card.title.startsWith(start))?.[1] ?? null,
          verdict: captures(lines, VERDICT_LINE).at(-1)?.[1] ?? 'none',
        };
      }),
    ),
  );
}

function reviewLines(products, prefix, multi) {
  const phases = products.flatMap((product) =>
    product.phases.map((phase) => ({
      slug: product.slug,
      label: multi ? `${product.slug} ${phase.id}` : phase.id,
      records: phase.records,
    })),
  );
  const isRecorded = (phase) => phase.records.some((record) => record.type === 'review');
  const recorded = phases.filter(isRecorded);
  const lines = [];
  if (recorded.length > 0) {
    const records = recorded.flatMap((phase) => phase.records.map((record) => ({ ...record, slug: phase.slug })));
    const reviews = records.filter((record) => record.type === 'review');
    const [c, t, s, m, d] = ['contract', 'trust', 'sibling', 'fix', 'dropped'].map((key) => sum(reviews, key));
    const r = reviews.filter((record) => record.kind !== 'sweep').length;
    const labels = recorded.map((phase) => phase.label).join(', ');
    if ([c, t, s, m, d, r].every((count) => count === 0)) {
      lines.push(`Review: ${labels}: clean (3 lenses, 0 findings)`);
    } else {
      lines.push(
        `Review: ${labels}: ${c + t + s} findings (${c} contract, ${t} trust, ${s} sibling) -> ${m} fix Cards, ${d} dropped, ${r} re-review rounds`,
        ...records
          .filter((record) => record.type === 'dropped')
          .sort((a, b) => a.order - b.order)
          .map((record) => `- ${prefix(record.slug)}dropped ${record.text}`),
      );
    }
  }
  return [...lines, ...phases.filter((phase) => !isRecorded(phase)).map((phase) => `Review: ${phase.label}: not recorded`)];
}

function fixLines(products, cards, multi) {
  const fixes = cards.filter((card) => card.defect !== null);
  const retries = cards.flatMap((card) => card.retries.map((retry) => ({ ...retry, name: card.name })));
  if (fixes.length === 0 && retries.length === 0) return ['Fixes: none'];
  const fixKeys = new Set(fixes.map((card) => card.key));
  const swept = new Set(
    products.flatMap((product) =>
      product.phases.flatMap((phase) =>
        phase.records
          .filter((record) => record.type === 'sibling')
          .map((record) => `${product.slug} ${phase.id} ${record.card}`)
          .filter((key) => fixKeys.has(key)),
      ),
    ),
  );
  const list = fixes.length > 0 ? ` (${fixes.map((card) => card.name).join(', ')})` : '';
  return [
    `Fixes: ${fixes.length} fix Cards${list}, ${swept.size} sibling sweeps, ${retries.length} senior retries`,
    ...fixes.map((card) => `- ${card.name}: ${card.defect} (${card.files} files)`),
    ...retries.map((retry) => `- ${retry.name}: senior retry ${retry.n} - ${retry.diagnosis}`),
  ];
}

function oracleLines(products, cards, multi) {
  const edits = cards.filter((card) => card.oracle !== null);
  if (edits.length === 0) {
    if (!multi && products[0].smallLane) return ['Oracle: unchanged, no lock (small lane)'];
    const refs = products.map((product) => {
      const hash = product.testsLocked ? product.testsLocked.replaceAll('`', '').slice(0, 7) : 'main';
      const ref = product.smallLane ? 'no lock (small lane)' : hash;
      return multi ? `${product.slug} ${ref}` : ref;
    });
    return [`Oracle: unchanged since ${refs.join(', ')}`];
  }
  const approved = edits.filter((card) => card.verdict === 'approve').length;
  return [
    `Oracle: ${edits.length} autonomous edits, test-reviewer approve ${approved}/${edits.length}`,
    ...edits.map((card) => `- ${card.name}: ${card.oracle} - ${card.verdict}`),
  ];
}

// The audit block's lines; no lines when no Product is audited.
export function formatAudit({ multi, products }) {
  if (products.length === 0) return [];
  const prefix = (slug) => (multi ? `${slug} ` : '');
  const cards = cardFacts(products, prefix);
  return [
    'Landing Audit:',
    ...reviewLines(products, prefix, multi),
    ...fixLines(products, cards, multi),
    ...oracleLines(products, cards, multi),
  ];
}

function git(args) {
  const res = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw res.error;
  return res;
}

// The Cards of a phase file text; a Card runs up to the next `## ` heading.
function parseCards(text) {
  const cards = [];
  let card = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      const head = CARD_HEAD.exec(line);
      card = head === null ? null : { id: head[1], title: head[2], body: '' };
      if (card !== null) cards.push(card);
    } else if (card !== null) card.body += `${line}\n`;
  }
  return cards;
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
        process.stdout.write(auditLines().map((line) => `${line}\n`).join(''));
      }
    } catch (err) {
      process.stderr.write(`landing-audit: ${err.message}\n`);
      process.exitCode = 1;
    }
  }
}
