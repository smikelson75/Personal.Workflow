// Pure parsing of a Phase file's Cards and formatting of the audit block, for landing-audit.mjs.
import { readChangedCalls } from './changed-call-core.mjs';

const CARD_HEAD = /^## (S\d+) - (.+)$/;
const FIX_TITLE = /^(?:Review round \d+ fix|Late Fix round \d+|Claim fix): (.+)$/;
const FILES_LINE = /^- \*\*Files:\*\*(.*)$/;
const RETRY_LINE = /^- \*\*Retry (\d+):\*\* (.+)$/;
const VERDICT_LINE = /^- \*\*Verdict:\*\* (approve|reject)$/;
const CALL_START = 'Changed calls for ';
const ORACLE_KINDS = [
  ['Repair fixtures for ', 'fixture repair'],
  ['Regression cases for ', 'regression case'],
  [CALL_START, 'changed call'],
];
export const SCOPE = /^[a-z]+\(([^)]+)\)!?:/;
export const REVIEW =
  /^Audit-Review: (P\d+) (sweep|refix|merge) contract=(\d+) trust=(\d+) sibling=(\d+) fix=(\d+) dropped=(\d+)$/;
export const DROPPED = /^Audit-Dropped: (P\d+) (\S+:\d+ - .+)$/;
export const SIBLING = /^Audit-Sibling: (P\d+) (S\d+)$/;
export const FOLLOW_UP = /^Audit-Follow-up: (P\d+) (.+?):(\d+) - (.+) - owner: (none|unknown|[\w-]+(?:, [\w-]+)*)$/;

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
        const verdict = captures(lines, VERDICT_LINE).at(-1)?.[1] ?? 'none';
        const isCall = card.title.startsWith(CALL_START);
        return {
          slug: product.slug,
          key: `${product.slug} ${phase.id} ${card.id}`,
          name: `${prefix(product.slug)}${card.id}`,
          defect: FIX_TITLE.exec(card.title)?.[1] ?? null,
          claim: card.title.startsWith('Claim fix: '),
          files: files.length,
          retries: captures(lines, RETRY_LINE).map((match) => ({ n: match[1], diagnosis: match[2] })),
          oracle: ORACLE_KINDS.find(([start]) => card.title.startsWith(start))?.[1] ?? null,
          verdict,
          served: isCall ? card.title.slice(CALL_START.length) : null,
          calls: isCall && verdict === 'approve' ? readChangedCalls(card.body).calls : [],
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
  return [
    ...lines,
    ...phases.filter((phase) => !isRecorded(phase)).map((phase) => `Review: ${phase.label}: not recorded`),
  ];
}

function fixLines(products, cards) {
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
    ...fixes.map((card) => `- ${card.name}: ${card.defect} (${card.files} files)${card.claim ? ', no Review' : ''}`),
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

// The changed calls of the approved call Cards, in Phase, Card, and entry order. An entry whose path and old shape
// equal an earlier line's path and new shape joins that line: it keeps its place and served Card, and takes the new shape.
function changedCallLines(cards, prefix) {
  const lines = [];
  for (const card of cards) {
    for (const call of card.calls) {
      const earlier = lines.find((line) => line.slug === card.slug && line.path === call.path && line.to === call.from);
      if (earlier !== undefined) earlier.to = call.to;
      else lines.push({ slug: card.slug, served: card.served, path: call.path, from: call.from, to: call.to });
    }
  }
  if (lines.length === 0) return [];
  return [
    `Changed calls: ${lines.length}`,
    ...lines.map((line) => `- ${prefix(line.slug)}${line.served}: ${line.path}: ${line.from} -> ${line.to}`),
  ];
}

// The follow-ups of each Product: one per path and defect class, in place of its first record and with its last line and owner.
function followUpLines(products, multi) {
  const found = products.flatMap((product) => {
    const records = product.phases
      .flatMap((phase) => phase.records.filter((record) => record.type === 'follow-up'))
      .sort((a, b) => a.order - b.order);
    const kept = new Map();
    for (const record of records) kept.set(`${record.path}\n${record.defect}`, { ...record, slug: product.slug });
    return [...kept.values()];
  });
  if (found.length === 0) return [];
  const prefix = (slug) => (multi ? `${slug} ` : '');
  return [
    `Follow-ups: ${found.length}`,
    ...found.map(
      (record) => `- ${prefix(record.slug)}${record.path}:${record.line} - ${record.defect} - owner: ${record.owner}`,
    ),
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
    ...fixLines(products, cards),
    ...oracleLines(products, cards, multi),
    ...changedCallLines(cards, prefix),
    ...followUpLines(products, multi),
  ];
}

// The Cards of a phase file text; a Card runs up to the next `## ` heading.
export function parseCards(text) {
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
