// The rules that choose, order, and print the Causes `/fix-cause` offers (R67, R68). Pure: nothing here reads or writes.
import { compareIds } from './ids.mjs';

const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];

const rankOf = (impact) => {
  const rank = IMPACTS.indexOf(impact);
  return rank === -1 ? IMPACTS.length : rank;
};

// The confirmed `part change` Causes, question gaps included, in the order they are offered: highest Impact,
// then most Observations, then oldest ID.
export function offeredCauses(record) {
  return (record.causes ?? [])
    .filter((c) => c.state === 'confirmed' && c.outcome === 'part change')
    .sort(
      (a, b) =>
        rankOf(a.impact) - rankOf(b.impact) ||
        (b.observations ?? []).length - (a.observations ?? []).length ||
        compareIds(a.id, b.id),
    );
}

// The `change` sentence of the newest of the Cause's Observations that has one.
function newestChange(record, cause) {
  const own = new Set(cause.observations ?? []);
  const newest = (record.observations ?? [])
    .filter((o) => own.has(o.id) && o.change)
    .sort((a, b) => compareIds(b.id, a.id))[0];
  return newest?.change ?? 'none recorded';
}

// The `fix-list` lines, not yet masked: two for each offered Cause, or that there is nothing to fix.
export function fixListLines(record) {
  const lines = offeredCauses(record).flatMap((c) => [
    `${c.id} ${c.impact} ${c.part} ${c.step} - ${(c.observations ?? []).length} Observations`,
    `Change to consider: ${newestChange(record, c)}`,
  ]);
  return lines.length ? lines : ['fix-cause: nothing to fix'];
}
