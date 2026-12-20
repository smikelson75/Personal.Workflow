// Pure readers of a Plan's `Next:` line. No file or git access.
// The Card kind of a `PNN SNN` part comes in as the callback `kindOf(phase, id)`, which returns a kind or null.

// The trimmed text after `- Next:` in a plan text, or null without a Next line.
export function nextOf(planText) {
  if (planText === null || planText === undefined) return null;
  const line = planText.split(/\r?\n/).find((l) => /^- Next:/.test(l));
  return line === undefined ? null : line.replace(/^- Next:/, '').trim();
}

export const partsOf = (next) => (next === null ? [] : next.split(';').map((p) => p.trim()));

// Card IDs a `PNN S03, S04` part names, with its phase number, or null.
export function sliceIdsOf(part) {
  const match = /^P(\d+)\s+(S\d+(?:\s*,\s*S\d+)*)$/.exec(part);
  if (!match) return null;
  return { phase: match[1], ids: match[2].match(/S\d+/g) };
}

// The first setup card a `PNN S..` part of the parts names, or null.
export function setupCardIn(parts, kindOf) {
  for (const part of parts) {
    const slices = sliceIdsOf(part);
    if (!slices) continue;
    const id = slices.ids.find((sid) => kindOf(slices.phase, sid) === 'setup');
    if (id) return id;
  }
  return null;
}

// The first reason planning is due for the plan, or null when execution may proceed.
// plan: { hasPlan, spec ('changed' | 'unchanged' | ...), parts }.
export function planningDueReason(plan, kindOf) {
  if (!plan.hasPlan) return 'the spec has no Plan';
  if (plan.spec === 'changed') return 'the spec changed since the Plan last reconciled';
  for (const part of plan.parts) {
    if (/^(plan P\d+|phase review P\d+|carry-forward(?:\s+P\d+)?)$/.test(part)) return `Next: ${part}`;
  }
  for (const part of plan.parts) {
    const blocked = /^blocked (S\d+)/.exec(part);
    if (blocked) return `Next: blocked ${blocked[1]}`;
  }
  const setup = setupCardIn(plan.parts, kindOf);
  if (setup !== null) return `setup Card ${setup} is not built`;
  return null;
}
