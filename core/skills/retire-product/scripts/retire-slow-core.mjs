// Pure rules of the Slow Test List in a retirement: the Keep row of the list, and its entries without the outgoing
// paths. No file or git access.

// The list row of a retirement, or null when no entry names an outgoing file in `path` or `to`.
export function slowRow({ entries, isOutgoing }) {
  const count = entries.filter((entry) => [entry.path, ...(entry.to ?? [])].some(isOutgoing)).length;
  return count === 0 ? null : { count };
}

// The entries after the retirement. An outgoing path becomes `newPathOf(path)`, or goes when that is null. An entry
// goes with its `path`, or when its `to` is left empty.
export function retiredEntries(entries, { isOutgoing, newPathOf }) {
  const retired = (path) => (isOutgoing(path) ? newPathOf(path) : path);
  return entries.flatMap((entry) => {
    const path = retired(entry.path);
    if (path === null) return [];
    if (entry.to === undefined) return [{ ...entry, path }];
    const to = entry.to.map(retired).filter((next) => next !== null);
    return to.length === 0 ? [] : [{ ...entry, path, to }];
  });
}
