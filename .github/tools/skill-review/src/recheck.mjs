import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readReviewRecord } from './review-record.mjs';

const USAGE = 'skill-review recheck <input folder>';
const IMPACTS = ['Critical', 'High', 'Medium', 'Low'];
const CAP = 10;
const PREAMBLE = 'Did this Conversation show each Cause below? Answer each one as its own item.';

function fail(category, detail) {
  return { lines: [`skill-review failed: ${category}: ${detail}`], code: 1 };
}

// Lower rank sorts first. A Cause with no Impact sorts after Low.
function impactRank(impact) {
  const i = IMPACTS.indexOf(impact);
  return i === -1 ? IMPACTS.length : i;
}

const numberOf = (id) => Number(String(id).slice(1));

// The Causes the Recheck can ask about, in ask order, split at the cap.
// Qualifies: part is the skill and state is changed or watching.
// Order: changed before watching, then Impact, then more Observations, then smaller ID number.
export function selectRecheck(record, skill) {
  const causes = (record.causes ?? []).filter(
    (c) => c.part === skill && (c.state === 'changed' || c.state === 'watching'),
  );
  const stateRank = (c) => (c.state === 'changed' ? 0 : 1);
  causes.sort(
    (a, b) =>
      stateRank(a) - stateRank(b) ||
      impactRank(a.impact) - impactRank(b.impact) ||
      (b.observations ?? []).length - (a.observations ?? []).length ||
      numberOf(a.id) - numberOf(b.id),
  );
  return { asked: causes.slice(0, CAP), notAsked: causes.slice(CAP) };
}

// `recheck <input folder>`: writes the bundled question about the skill's changed and watching Causes.
export function recheckCommand(args, env) {
  const [dirArg] = args;
  if (!dirArg) return fail('usage', USAGE);

  const home = env.WORKFLOW_HOME;
  if (!home || !existsSync(home) || !statSync(home).isDirectory()) {
    return fail('home-layout-required', 'start the Harness with the Launch Script');
  }

  let record;
  try {
    record = readReviewRecord(home);
  } catch (err) {
    if (err.category) return fail(err.category, err.detail);
    throw err;
  }

  const dir = resolve(dirArg);
  if (!existsSync(join(dir, 'locked-report.json'))) return fail('not-locked', dir);
  let meta;
  try {
    meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
  } catch {
    return fail('input-missing', dir);
  }
  const lockedRecheck = join(dir, 'locked-recheck.json');
  if (existsSync(lockedRecheck)) return fail('already-locked', lockedRecheck);

  const { asked, notAsked } = selectRecheck(record, meta.skill);
  const mdFile = join(dir, 'recheck-questions.md');
  const jsonFile = join(dir, 'recheck-questions.json');
  const askedIds = asked.map((c) => c.id);
  const notAskedIds = notAsked.map((c) => c.id);
  writeFileSync(
    jsonFile,
    `${JSON.stringify(
      {
        skill: meta.skill,
        asked: asked.map((c) => ({ id: c.id, part: c.part, step: c.step, description: c.description })),
        notAsked: notAskedIds,
      },
      null,
      2,
    )}\n`,
  );

  if (!asked.length) {
    rmSync(mdFile, { force: true });
    return { lines: ['skill-review: no Cause to recheck'], code: 0 };
  }

  const blocks = [
    '# Recheck',
    PREAMBLE,
    ...asked.map((c) => `## ${c.id}\n\nPart: ${c.part}\nStep: ${c.step}\n\n${c.description}`),
  ];
  writeFileSync(mdFile, `${blocks.join('\n\n')}\n`);

  const lines = [`skill-review: recheck questions: ${mdFile}`, `asked: ${askedIds.join(', ')}`];
  if (notAskedIds.length) lines.push(`not asked: ${notAskedIds.join(', ')}`);
  return { lines, code: 0 };
}
