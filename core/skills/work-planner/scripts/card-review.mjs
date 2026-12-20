// Checks a card-reviewer report, prints its findings, and saves which Cards were checked.
// Exit 0: usable. Exit 1: unusable. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node card-review.mjs report <slug> <PNN> <report-file> <SNN>... [--recheck]   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardFields, cardLines, checkProblems, checkedText, headerCheck, isDue, mergeState, namedPaths, plannedCards, readReport, readState, sweepProblems } from './card-review-core.mjs';

const USAGE =
  'usage: node card-review.mjs <report <slug> <PNN> <report-file> <SNN>... [--recheck]|due <slug> <PNN> [--setup]|record <slug> <PNN> <SNN>...|ready <slug> <PNN> [--setup]>';

const stop = (text) => ({ code: 3, line: `card-review: ${text}` });
const sha = (data) => createHash('sha256').update(data).digest('hex');
const splitLines = (text) => text.split('\n').map((l) => l.replace(/\r$/, ''));

function git(...args) {
  const res = spawnSync('git', args, { encoding: 'utf8' });
  return res.status === 0 ? res.stdout.trim() : null;
}

function report(slug, phase, reportFile, ids, recheck) {
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  if (!existsSync(phaseFile)) return stop(`no phase file ${phaseFile}`);
  const phaseText = readFileSync(phaseFile, 'utf8');
  const specFile = `.workflow/specs/${slug}-spec.md`;
  if (!existsSync(specFile)) return stop(`no spec file ${specFile}`);
  const specLines = splitLines(readFileSync(specFile, 'utf8'));
  for (const id of ids) {
    if (cardFields(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  if (!existsSync(reportFile)) return stop(`no report file ${reportFile}`);
  const linesOf = (source) => {
    if (source.card) return cardLines(phaseText, source.card);
    if (source.spec) return specLines;
    try {
      return splitLines(readFileSync(source.path, 'utf8'));
    } catch {
      return null;
    }
  };
  const result = readReport(readFileSync(reportFile, 'utf8'), { ids, linesOf, specPath: specFile });
  if (!result.ok) return { code: 1, line: `Card Check report unusable: ${result.cause}` };

  saveState(slug, phase, phaseText, specFile, ids, result.findings);

  const out = [...result.ignored];
  if (recheck) {
    if (result.findings.length === 0) out.push(`Recheck: ${ids[0]} - no fault`);
    else for (const f of result.findings) out.push(`Recheck: ${ids[0]} - ${f}`);
  } else if (result.findings.length === 0) out.push('Faults: none');
  else out.push(...result.findings);
  return { code: 0, line: out.join('\n') };
}

function currentCard(phaseText, id, spec) {
  const fields = cardFields(phaseText, id);
  const files = {};
  for (const path of namedPaths(fields)) {
    try {
      files[path] = sha(readFileSync(path));
    } catch {
      files[path] = null;
    }
  }
  return { text: sha(checkedText(fields)), spec, files };
}

function due(slug, phase, setup) {
  const planFile = `.workflow/plans/${slug}/plan.md`;
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const planned = existsSync(planFile) ? plannedCards(readFileSync(planFile, 'utf8'), phase) : null;
  if (planned === null) return stop(`no ${phase} slices in ${planFile}`);
  const phaseText = existsSync(phaseFile) ? readFileSync(phaseFile, 'utf8') : '';
  for (const id of planned) {
    if (cardLines(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  const isSetup = (id) => cardLines(phaseText, id).some((l) => /^- \*\*Kind:\*\*\s*setup\s*$/.test(l));
  const presented = setup ? planned.filter(isSetup) : planned;
  const specFile = `.workflow/specs/${slug}-spec.md`;
  const spec = git('log', '-1', '--format=%H', '--', specFile) ?? '';
  const statePath = git('rev-parse', '--git-path', `workflow-core/card-check/${slug}-${phase}.json`);
  let text = '';
  if (statePath !== null) {
    try {
      text = readFileSync(resolve(statePath), 'utf8');
    } catch {
      // missing state reads as empty
    }
  }
  const state = readState(text);
  const needed = presented.filter((id) => isDue(state.cards[id], currentCard(phaseText, id, spec)));
  const out = [`Check due: ${needed.length > 0 ? needed.join(', ') : 'none'}`];
  const check = headerCheck(phaseText);
  for (const sub of check ? check.subs : []) {
    out.push(`Unresolved: ${sub}`);
    const who = /^(S\d{2,}): disputed\b/.exec(sub);
    if (who) out.push(...state.findings.filter((f) => f.startsWith(`Fault: ${who[1]} `)));
  }
  return { code: 0, line: out.join('\n') };
}

function saveState(slug, phase, phaseText, specFile, ids, findings) {
  const statePath = git('rev-parse', '--git-path', `workflow-core/card-check/${slug}-${phase}.json`);
  if (statePath === null) return;
  const file = resolve(statePath);
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    // missing state reads as empty
  }
  const spec = git('log', '-1', '--format=%H', '--', specFile) ?? '';
  const cards = {};
  for (const id of ids) {
    const fields = cardFields(phaseText, id);
    const files = {};
    for (const path of namedPaths(fields)) {
      try {
        files[path] = sha(readFileSync(path));
      } catch {
        files[path] = null;
      }
    }
    cards[id] = { text: sha(checkedText(fields)), spec, files };
  }
  const merged = mergeState(readState(text), { ids, cards, findings });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(merged)}\n`);
}

function loadState(slug, phase) {
  const statePath = git('rev-parse', '--git-path', `workflow-core/card-check/${slug}-${phase}.json`);
  let text = '';
  if (statePath !== null) {
    try {
      text = readFileSync(resolve(statePath), 'utf8');
    } catch {
      // missing state reads as empty
    }
  }
  return readState(text);
}

function record(slug, phase, ids) {
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  if (!existsSync(phaseFile)) return stop(`no phase file ${phaseFile}`);
  const phaseText = readFileSync(phaseFile, 'utf8');
  for (const id of ids) {
    if (cardFields(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  if (Object.keys(loadState(slug, phase).cards).length === 0) return stop(`no usable report for ${slug} ${phase}`);
  saveState(slug, phase, phaseText, `.workflow/specs/${slug}-spec.md`, ids, []);
  return { code: 0, line: `Recorded: ${ids.join(', ')}` };
}

function ready(slug, phase, setup) {
  const planFile = `.workflow/plans/${slug}/plan.md`;
  const phaseFile = `.workflow/plans/${slug}/phase-${phase.slice(1)}.md`;
  const planned = existsSync(planFile) ? plannedCards(readFileSync(planFile, 'utf8'), phase) : null;
  if (planned === null) return stop(`no ${phase} slices in ${planFile}`);
  const phaseText = existsSync(phaseFile) ? readFileSync(phaseFile, 'utf8') : '';
  for (const id of planned) {
    if (cardLines(phaseText, id) === null) return stop(`no Card ${id} in ${phaseFile}`);
  }
  const isSetup = (id) => cardLines(phaseText, id).some((l) => /^- \*\*Kind:\*\*\s*setup\s*$/.test(l));
  const presented = setup ? planned.filter(isSetup) : planned;
  if (presented.length === 0) return stop(`no planned Card in ${slug} ${phase}`);
  const spec = git('log', '-1', '--format=%H', '--', `.workflow/specs/${slug}-spec.md`) ?? '';
  const state = loadState(slug, phase);
  const unchecked = presented.filter((id) => isDue(state.cards[id], currentCard(phaseText, id, spec)));
  const lineAt = (path, n) => {
    try {
      return splitLines(readFileSync(path, 'utf8'))[n - 1] ?? null;
    } catch {
      return null;
    }
  };
  const problems = [...(setup ? [] : sweepProblems(phaseText)), ...checkProblems(phaseText, { presented, unchecked, lineAt })];
  if (problems.length > 0) return { code: 1, line: problems.join('\n') };
  return { code: 0, line: `Checkpoint ready: ${presented.join(', ')}` };
}

function runCli(argv) {
  const [verb, slug, phase, file, ...rest] = argv;
  if (verb === 'due') {
    const extra = [file, ...rest].filter((a) => a !== undefined);
    const okDue =
      /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '') && extra.length <= 1 && extra.every((a) => a === '--setup');
    return okDue ? due(slug, phase, extra.length === 1) : { code: 2 };
  }
  if (verb === 'record') {
    const ids = [file, ...rest].filter((a) => a !== undefined);
    const okRec = /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '') && ids.length > 0 && ids.every((id) => /^S\d{2,}$/.test(id));
    return okRec ? record(slug, phase, ids) : { code: 2 };
  }
  if (verb === 'ready') {
    const extra = [file, ...rest].filter((a) => a !== undefined);
    const okReady =
      /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') && /^P\d{2,}$/.test(phase ?? '') && extra.length <= 1 && extra.every((a) => a === '--setup');
    return okReady ? ready(slug, phase, extra.length === 1) : { code: 2 };
  }
  if (verb !== 'report') return { code: 2 };
  const recheck = rest.includes('--recheck');
  const ids = rest.filter((a) => a !== '--recheck');
  const ok =
    /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') &&
    /^P\d{2,}$/.test(phase ?? '') &&
    file !== undefined &&
    ids.length > 0 &&
    ids.every((id) => /^S\d{2,}$/.test(id)) &&
    (!recheck || ids.length === 1);
  return ok ? report(slug, phase, file, ids, recheck) : { code: 2 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, line } = runCli(process.argv.slice(2));
  if (code === 2) process.stderr.write(`${USAGE}\n`);
  else process.stdout.write(`${line}\n`);
  process.exitCode = code;
}
