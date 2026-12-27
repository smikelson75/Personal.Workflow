// Pure selection of the fix commits made since a Phase's last full suite run.

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `commits` is [{ sha, subject }] oldest first. The boundary is the commit `since`. With `since` null, or not listed, it
// is the Phase's first start commit, `docs(<slug>): start <PNN>` or, in the `small` lane, the commit of its acceptance
// tests. Without a boundary there is nothing to name.
export function selectFixCommits(commits, slug, phase, since) {
  const s = escapeRegex(slug);
  const p = escapeRegex(phase);
  const startBoundary = new RegExp(`^(docs\\(${s}\\): start ${p}|test\\(${s}\\): add ${p} acceptance tests)$`);
  let last = commits.findIndex((commit) => commit.sha === since);
  if (last === -1) last = commits.findIndex((commit) => startBoundary.test(commit.subject));
  if (last === -1) return [];
  return commits
    .slice(last + 1)
    .filter((commit) => commit.subject.startsWith(`fix(${slug}): `))
    .map((commit) => `Fix commit: ${commit.sha.slice(0, 7)} ${commit.subject}`);
}
