// The squash commit of Branch Landing with the plan ref sync. No file, Git, or process access: the repository is read
// and written only through the `port` object that the caller passes, as `landing-port.mjs` builds it.

const planPathOf = (slug) => `.workflow/plans/${slug}/plan.md`;
const nonEmpty = (text) => text.split(/\r?\n/).filter((line) => line !== '');
const outputLines = (res) =>
  nonEmpty(res.stdout)
    .concat(nonEmpty(res.stderr))
    .filter((line) => line.trim() !== '');

// The plan text with ref lines synced to the landed commit; same text when nothing needs it.
function syncedPlan(port, text, { m7, specEdited, pre }) {
  return text
    .split(/(\r?\n)/)
    .map((part) => {
      let m = /^(- Tests locked: `)([0-9a-f]{7,40})(`.*)$/s.exec(part);
      if (m) return `${m[1]}${m7}${m[3]}`;
      m = /^(- Reconciled: `)([0-9a-f]{7,40})(`.*)$/s.exec(part);
      if (m && (specEdited || !port.isAncestor(m[2], pre))) return `${m[1]}${m7}${m[3]}`;
      m = /^- Phase base: `([0-9a-f]{7,40})`/.exec(part);
      if (m && !port.isAncestor(m[1], pre)) return null;
      return part;
    })
    .reduce((acc, part, i, parts) => {
      if (part === null) return acc;
      // Drop the line break that followed a deleted line.
      if (i > 0 && parts[i - 1] === null && /^\r?\n$/.test(part)) return acc;
      return acc + part;
    }, '');
}

// The stop when the squash commit is rejected: main is reset and the Working Branch is kept.
function rejectedLanding(port, { branch, pre, commit }) {
  port.undoSquash(branch);
  return {
    code: 5,
    lines: [
      `Landing stopped (hook-rejected): main stays at ${pre.slice(0, 7)}; ${branch} is kept.`,
      ...outputLines(commit),
    ],
  };
}

// Writes the ref lines of each Plan that changed; returns the Plans written.
function syncPlanRefs(port, slugs, { m7, pre, m }) {
  const diff = port.pathsBetween(pre, m);
  const updated = [];
  for (const s of slugs) {
    const path = planPathOf(s);
    const text = port.read(path);
    if (text === null) continue;
    const next = syncedPlan(port, text, { m7, specEdited: diff.includes(`.workflow/specs/${s}-spec.md`), pre });
    if (next !== text) {
      port.write(path, next);
      updated.push({ slug: s, path });
    }
  }
  return updated;
}

// Commits the synced Plan files. A hook rejection returns the stop to report.
function commitRefSync(port, updated, m7) {
  const message =
    updated.length === 1
      ? `docs(${updated[0].slug}): sync plan refs after landing`
      : 'docs: sync plan refs after landing';
  const paths = updated.map((u) => u.path);
  const sync = port.commitPlans(paths, message);
  if (sync.status === 0) return { message };
  return {
    stop: {
      code: 6,
      lines: [
        `Ref sync stopped (hook-rejected): ${m7} is on main; these plan files are updated but not committed:`,
        ...paths.map((p) => `- ${p}`),
        ...outputLines(sync),
      ],
    },
  };
}

// Squashes `branch` onto main as `subject`, deletes it, and syncs the ref lines of the Plans of `slugs`.
export function squashLanding({ branch, subject, slugs }, port) {
  const pre = port.shaOf('main');
  const commit = port.squash(branch, subject);
  if (commit.status !== 0) return rejectedLanding(port, { branch, pre, commit });
  const m = port.shaOf('HEAD');
  const m7 = port.shortOf(m);
  port.deleteBranch(branch);
  const updated = syncPlanRefs(port, slugs, { m7, pre, m });
  const lines = [`Landed: ${m7} ${subject}`];
  if (updated.length === 0) {
    lines.push('Ref sync: none');
  } else {
    const sync = commitRefSync(port, updated, m7);
    if (sync.stop) return sync.stop;
    lines.push(`Ref sync: ${port.shortOf('HEAD')} ${sync.message}`);
  }
  lines.push(`Deleted branch: ${branch}`);
  return { code: 0, lines };
}
