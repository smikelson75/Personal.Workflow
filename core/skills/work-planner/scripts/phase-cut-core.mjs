// Pure check of a Phase's walking skeleton: the first build Card titled `Walking skeleton: ...` and the module Cards
// after it. It reads no file; the shell hands it the phase text, the plan's lane, and whether Git ignores case.
import { posix } from 'node:path';
import { foldPath } from '../../pull-work/scripts/gate-core.mjs';
import { parseCards } from '../../pull-work/scripts/own-tests-core.mjs';
import { readPublicFunctions } from '../../pull-work/scripts/public-functions-core.mjs';
import { allDepends, cardLines } from './card-review-core.mjs';

const PREFIX = 'Walking skeleton: ';
const SCENARIO = /^\s+- (?:R\d+-\d+|Q-[a-z0-9-]+)(?: \(([^)]*)\))?/;

const titleOf = (phaseText, id) => cardLines(phaseText, id)[0].slice(`## ${id} - `.length);

// The first word after `- **<label>:**` in the Card's lines, or an empty string.
function fieldWord(lines, label) {
  const head = `- **${label}:**`;
  const line = lines.find((l) => l.startsWith(head)) ?? '';
  return line.slice(head.length).trim().split(/\s/)[0];
}

// True when a Scenarios line of the Card names an acceptance case; a Scenario with no kind counts as one.
function ownsAcceptance(lines) {
  const start = lines.findIndex((l) => l.startsWith('- **Scenarios:**'));
  if (start === -1) return false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('- **')) break;
    const m = SCENARIO.exec(line);
    if (m && (m[1] === undefined || m[1].trim() === 'acceptance')) return true;
  }
  return false;
}

// The values of `items` once each by folded key, in order.
function uniqueBy(items, key) {
  const seen = new Set();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// The problems of the walking skeleton of a Phase; [] when there is none or it is whole.
export function cutProblems(phaseText, { lane, ignoreCase }) {
  const cards = parseCards(phaseText);
  const builds = cards.filter((card) => card.kind === 'build');
  const skeleton = builds.find((card) => titleOf(phaseText, card.id).startsWith(PREFIX));
  if (skeleton === undefined) return [];
  if (lane === 'small') return [`${PREFIX}the small lane has none`];

  const key = (path) => foldPath(posix.normalize(path.trim().replaceAll('\\', '/')), ignoreCase);
  const skeletonLines = cardLines(phaseText, skeleton.id);
  const skeletonKeys = new Set(skeleton.files.map(key));
  const listed = readPublicFunctions(skeletonLines.join('\n')).map((entry) => entry.path);
  const modules = uniqueBy(listed, key).filter((path) => skeletonKeys.has(key(path)));

  const problems = [];
  if (builds[0] !== skeleton) problems.push(`${PREFIX}${skeleton.id} is not the first build Card`);
  if (fieldWord(skeletonLines, 'Tier') !== 'senior') problems.push(`${PREFIX}${skeleton.id} is not Tier senior`);
  if (!ownsAcceptance(skeletonLines)) problems.push(`${PREFIX}${skeleton.id} owns no acceptance Scenario`);
  if (modules.length < 2) problems.push(`${PREFIX}${skeleton.id} lists fewer than 2 modules in Public functions`);

  const commandFile = titleOf(phaseText, skeleton.id).slice(PREFIX.length).replaceAll('`', '').split(/\s/)[0];
  const commandKey = commandFile !== '' && skeletonKeys.has(key(commandFile)) ? key(commandFile) : null;

  const moduleKeys = new Set(modules.map(key));
  const after = builds.slice(builds.indexOf(skeleton) + 1);
  const moduleCards = after.filter((card) => card.files.some((path) => moduleKeys.has(key(path))));
  for (const card of moduleCards) {
    if (!allDepends(cards, card.id).includes(skeleton.id)) {
      problems.push(`${PREFIX}${card.id} must depend on ${skeleton.id}`);
    }
    const named = card.files.find((path) => commandKey !== null && key(path) === commandKey);
    if (named !== undefined) problems.push(`${PREFIX}${card.id} names the command's file ${named}`);
  }

  moduleCards.forEach((earlier, i) => {
    const earlierKeys = new Set(earlier.files.map(key));
    for (const later of moduleCards.slice(i + 1)) {
      for (const path of uniqueBy(later.files, key)) {
        if (earlierKeys.has(key(path))) {
          problems.push(`${PREFIX}${earlier.id} and ${later.id} both name ${path} in Files`);
        }
      }
    }
  });
  return problems;
}
