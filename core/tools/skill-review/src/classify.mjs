export const KINDS = ['rule adherence', 'Developer contribution', 'growth without payoff', 'token cost'];
export const LABELS = ['capture miss', 'decomposition miss', 'translation miss', 'requirements miss'];
export const EFFICIENCY = ['restated or re-verified', 'section never used'];

// The skill side a Miss Label or efficiency kind lands on by default.
const DEFAULT_SIDE = {
  'capture miss': 'writing',
  'decomposition miss': 'writing',
  'section never used': 'writing',
  'translation miss': 'using',
  'restated or re-verified': 'using',
};

const str = (v) => (typeof v === 'string' ? v : '');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// A non-blank string, or null when the value is not given.
const given = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null);

// Parses areas.md: `## <artifact>` headings, each followed by `- <value>` lines.
export function parseAreas(text) {
  const areas = new Map();
  let current = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('## ')) {
      current = line.slice(3).trim();
      if (!areas.has(current)) areas.set(current, new Set());
    } else if (line.startsWith('- ') && current !== null) {
      areas.get(current).add(line.slice(2).trim());
    }
  }
  return areas;
}

// Classifies one What-went-wrong entry. Returns `{ problem: [suffix, message] }` or the classified fields.
// `areas` is the parseAreas Map, or null when areas.md does not exist.
export function classifyEntry(entry, meta, areas) {
  const e = isObj(entry) ? entry : {};
  const causes = Array.isArray(e.causes) ? e.causes : [];
  const area = Array.isArray(e.area) ? e.area.map(str) : [];
  const kind = given(e.kind);
  const missLabel = given(e.missLabel);
  const efficiency = given(e.efficiency);

  const count = [kind, missLabel, efficiency].filter((v) => v !== null).length;
  if (count !== 1) return { problem: ['', 'needs one of kind, missLabel, efficiency'] };

  const field = kind !== null ? 'kind' : missLabel !== null ? 'missLabel' : 'efficiency';
  const value = kind ?? missLabel ?? efficiency;
  const list = { kind: KINDS, missLabel: LABELS, efficiency: EFFICIENCY }[field];
  if (!list.includes(value)) return { problem: [`.${field}`, 'unknown'] };

  const isReq = missLabel === 'requirements miss';
  if (!isReq && area.length) return { problem: ['.area', 'only a requirements miss names an Area'] };

  const handoffArtifact = given(e.handoff);
  if (kind !== null && handoffArtifact !== null) return { problem: ['.handoff', 'a health kind has no Handoff'] };
  let handoff = null;
  if (kind === null) {
    const ch = (meta.handoffs ?? []).find((h) => h.artifact === handoffArtifact);
    if (!ch) return { problem: ['.handoff', 'unknown Handoff'] };
    handoff = { writingSkill: ch.writingSkill, usingSkill: meta.skill, artifact: ch.artifact };
  }

  const givenSide = given(e.side);
  const defaultSide = kind !== null || isReq ? null : DEFAULT_SIDE[value];
  if (kind !== null || isReq) {
    if (givenSide !== null) return { problem: ['.side', `does not match ${value}`] };
  } else if (givenSide !== null && givenSide !== defaultSide && givenSide !== 'both') {
    return { problem: ['.side', `does not match ${value}`] };
  }
  const side = kind !== null || isReq ? null : (givenSide ?? defaultSide);

  if (isReq) {
    if (causes.length) return { problem: ['.causes', 'a requirements miss has no Cause'] };
    for (const a of area) {
      const listed = areas === null || areas.get(handoff.artifact)?.has(a);
      if (!/^\d+: .+$/.test(a) || !listed) return { problem: ['.area', `unknown Area ${a}`] };
    }
  }

  if (side !== null) {
    const w = handoff.writingSkill;
    const u = handoff.usingSkill;
    const need = side === 'writing' ? [w] : side === 'using' ? [u] : [w, u];
    const parts = causes.map((c) => str(c?.part));
    const ok = parts.every((p) => need.includes(p)) && need.every((n) => parts.includes(n));
    if (!ok) return { problem: ['.causes', `side ${side} needs Cause parts ${need.join(', ')}`] };
  }

  return {
    kind,
    missLabel,
    efficiency,
    handoff,
    side,
  };
}
