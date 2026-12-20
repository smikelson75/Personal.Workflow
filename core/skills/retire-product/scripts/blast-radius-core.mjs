// Pure blast-radius logic for /retire-product: argument parsing, requirement parsing, and Oracle path matching.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const USAGE = 'Usage: /retire-product <slug> [into <target>[, <target>...]]';

export class UsageError extends Error {
  constructor(message = USAGE) {
    super(message);
    this.code = 2;
  }
}

export function backticked(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
}

export function normalizeOraclePath(p) {
  return p.replace(/\/+$/, '');
}

// Matches an Oracle path only as a whole repo-root path: for Oracle `tests/x`, `tests/x/a.mjs` matches,
// `.github/tools/y/tests/x` and `tests/x-old` do not.
export function oracleRefPattern(oraclePath) {
  const escaped = normalizeOraclePath(oraclePath).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w.\\-/\\\\])${escaped}(?![\\w\\-]|\\.\\w)`, 'g');
}

// True when a line names the outgoing Product itself: its slug, spec, or plan folder.
// Only such lines are swept; a line that matches only an Oracle path may be a generic
// convention (PLAN-FORMAT's default Oracle path) and is reported instead.
export function namesProduct(line, slug) {
  return [slug, `${slug}-spec.md`, `.workflow/plans/${slug}`].filter(Boolean).some((n) => line.includes(n));
}

export function parseOverrideExpr(expr, targets) {
  const m = /^\s*(.+?)\s*->\s*(drop|keep|move\s+(\S+))\s*$/is.exec(expr);
  if (!m) throw new UsageError();
  const item = m[1].trim();
  if (!item) throw new UsageError();
  const action = m[2].toLowerCase();
  if (action === 'drop' || action === 'keep') {
    return { item, action, target: null };
  }
  const target = m[3];
  if (!SLUG_RE.test(target) || !targets.includes(target)) {
    throw new UsageError();
  }
  return { item, action: 'move', target };
}

export function parseArgs(argv) {
  if (!Array.isArray(argv) || argv.length < 2 || argv[0] !== 'plan') {
    throw new UsageError();
  }

  let json = false;
  let approve = false;
  const rawOverrides = [];
  const positionals = [];

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--approve') {
      approve = true;
    } else if (arg === '--override') {
      if (i + 1 >= argv.length) throw new UsageError();
      rawOverrides.push(argv[++i]);
    } else if (arg.startsWith('--override=')) {
      rawOverrides.push(arg.slice('--override='.length));
    } else if (arg.startsWith('-')) {
      throw new UsageError();
    } else {
      positionals.push(arg);
    }
  }

  if (positionals.length === 0) throw new UsageError();
  const slug = positionals[0];
  if (!SLUG_RE.test(slug)) throw new UsageError();

  let targets = [];
  if (positionals.length > 1) {
    if (positionals[1] !== 'into' || positionals.length === 2) {
      throw new UsageError();
    }
    const rawTargetStr = positionals.slice(2).join(' ');
    const parts = rawTargetStr.split(',').map((s) => s.trim());
    if (parts.some((p) => !SLUG_RE.test(p))) {
      throw new UsageError();
    }
    targets = [...new Set(parts)];
  }

  const overrides = rawOverrides.map((expr) => parseOverrideExpr(expr, targets));
  return { slug, targets, overrides, json, approve };
}

export function parseRequirements(specText) {
  if (!specText) return [];
  const lines = specText.split(/\r?\n/);
  const reqs = [];
  let current = null;
  for (const line of lines) {
    const m = /^### (R\d+)\s*-\s*(.+?)\s*$/s.exec(line);
    if (m) {
      if (current) reqs.push(current);
      current = { id: m[1], title: m[2], bodyLines: [] };
      continue;
    }
    if (/^## /.test(line)) {
      if (current) {
        reqs.push(current);
        current = null;
      }
      continue;
    }
    if (current) current.bodyLines.push(line);
  }
  if (current) reqs.push(current);
  return reqs.map((r) => {
    const body = r.bodyLines.join('\n');
    const tokens = [...new Set(backticked(body))];
    return { id: r.id, title: r.title, body, tokens };
  });
}
