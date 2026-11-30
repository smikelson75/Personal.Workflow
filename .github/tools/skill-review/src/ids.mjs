// Orders Observation IDs by their number, so O100 follows O99.
export function compareIds(a, b) {
  return Number(a.slice(1)) - Number(b.slice(1));
}
