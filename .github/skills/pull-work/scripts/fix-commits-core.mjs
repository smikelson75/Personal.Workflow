// Pure selection of the fix commits made since a Phase's previous Gate pass.

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `commits` is [{ sha, subject }] oldest first. The boundary is the Phase's last review-round plan or triage
// commit; without one it is the Phase's first start commit, and without that there is nothing to name.
// A later start (a mid-Phase re-review) never resets the range.
// With `since` (a sha, or null) the boundary is that commit instead, and the first start commit when it is not listed.
export function selectFixCommits(commits, slug, phase, since) {
  const s = escapeRegex(slug);
  const p = escapeRegex(phase);
  const reviewBoundary = new RegExp(`^docs\\(${s}\\): (plan ${p} review round \\d+|triage ${p})$`);
  const startBoundary = new RegExp(`^docs\\(${s}\\): start ${p}$`);
  let last =
    since === undefined
      ? commits.findLastIndex((commit) => reviewBoundary.test(commit.subject))
      : commits.findIndex((commit) => commit.sha === since);
  if (last === -1) last = commits.findIndex((commit) => startBoundary.test(commit.subject));
  if (last === -1) return [];
  return commits
    .slice(last + 1)
    .filter((commit) => commit.subject.startsWith(`fix(${slug}): `))
    .map((commit) => `Fix commit: ${commit.sha.slice(0, 7)} ${commit.subject}`);
}
