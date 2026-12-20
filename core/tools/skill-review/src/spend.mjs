import { homedir } from 'node:os';
import { join } from 'node:path';
import { findCopilotConversations, parseLine } from './logs.mjs';
import { lastTimestamp } from './pool.mjs';

const KEYS = ['input', 'cacheRead', 'cacheWrite', 'output'];
// Copilot CLI tokenType -> the Extra spend token key.
const TOKEN_KEYS = new Map([
  ['input', 'input'],
  ['cache_read', 'cacheRead'],
  ['cache_write', 'cacheWrite'],
  ['output', 'output'],
]);
// Impact bands in AIU, lowest first. A band applies from its minimum up.
const BANDS = [
  { min: 1400, impact: 'Critical' },
  { min: 350, impact: 'High' },
  { min: 35, impact: 'Medium' },
];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function tokenDetailsOf(rec) {
  const items = rec?.data?.usage?.copilotUsage?.tokenDetails;
  return Array.isArray(items) ? items : [];
}

// AIU per token for one tokenDetails item.
function rateOf(item) {
  return item.costPerBatch / item.batchSize / 1e9;
}

// Per-token AIU rates for `model` from the newest Project Repo Copilot CLI log that prices it, or null.
export function copilotRates({ projectRoot, copilotHome, model }) {
  if (!projectRoot) return null;
  let best = null;
  for (const conv of findCopilotConversations(copilotHome, projectRoot)) {
    const priced = conv.lines.some((line) => tokenDetailsOf(parseLine(line)).some((i) => i?.model === model));
    if (!priced) continue;
    const t = lastTimestamp(conv) ?? -Infinity;
    if (best === null || t > best.t) best = { conv, t };
  }
  if (best === null) return null;
  const rates = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  for (const line of best.conv.lines) {
    for (const item of tokenDetailsOf(parseLine(line))) {
      const key = TOKEN_KEYS.get(item?.tokenType);
      if (key && item.model === model) rates[key] = rateOf(item);
    }
  }
  return rates;
}

export function tokenSum(tokens) {
  if (!isObj(tokens)) return 0;
  return KEYS.reduce((n, k) => n + (Number.isFinite(tokens[k]) ? tokens[k] : 0), 0);
}

// The AIU an Extra spend stands for, or null when unknown.
export function aiuOf(extraSpend, meta, env) {
  if (!isObj(extraSpend)) return null;
  if (Number.isFinite(extraSpend.aiu)) return extraSpend.aiu;
  if (typeof extraSpend.model !== 'string') return null;
  const copilotHome = env?.SKILL_REVIEW_COPILOT_HOME || join(homedir(), '.copilot');
  const rates = copilotRates({ projectRoot: meta?.projectRoot, copilotHome, model: extraSpend.model });
  if (!rates) return null;
  const tokens = isObj(extraSpend.tokens) ? extraSpend.tokens : {};
  return KEYS.reduce((n, k) => n + (Number.isFinite(tokens[k]) ? tokens[k] * rates[k] : 0), 0);
}

// The Impact an AIU amount bands to, or null when below every band or unknown.
export function bandOf(aiu) {
  if (!Number.isFinite(aiu)) return null;
  const band = BANDS.find((b) => aiu >= b.min);
  return band ? band.impact : null;
}
