import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, lines, read } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const AGENTS = ['core/agents/junior-engineer.agent.md', 'core/agents/senior-engineer.agent.md'];
const SCANNED = ['core/skills/pull-work', 'core/skills/work-planner', 'core/agents'];
const SCRIPT = 'focused-lint.mjs';
const CONFIG = 'lint.workflow.json';

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `${heading} missing in ${path}`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex((line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(sectionLines, prefix) {
  const found = sectionLines.filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `expected exactly one line starting ${prefix}, found ${found.length}`);
  return found[0];
}

const plain = (text) => text.replace(/`/g, '').toLowerCase();
const hasWord = (text, marker) => plain(text).includes(plain(marker));

test('[R193-24] pull-work Dispatch has one Lint setup line naming the ready check, its exit 3 stop, every Dispatch, and Fixture Repair', () => {
  const line = only(section(PULL, '## Dispatch'), '- Lint setup:');
  assert.ok(line.includes(`${SCRIPT} ready pull-work <slug>`), 'line lacks the focused-lint.mjs ready pull-work <slug> command');
  assert.ok(hasWord(line, 'exit 3'), 'line lacks "exit 3"');
  assert.ok(hasWord(line, 'not dispatched'), 'line lacks "not dispatched"');
  assert.match(line, /\bNext\b/, 'line lacks Next');
  assert.ok(hasWord(line, 'every Dispatch'), 'line lacks "every Dispatch"');
  assert.ok(hasWord(line, 'Fixture Repair'), 'line lacks "Fixture Repair"');
});

test('[R193-25] pull-work Outside cause and Exit 1 lines name Lint stopped:, and Exit 3 materializes Done when before senior-engineer', () => {
  const outside = only(section(PULL, '## Escalation'), '- Outside cause:');
  assert.ok(outside.includes('Lint stopped:'), 'Outside cause line lacks "Lint stopped:"');
  const rounds = section(PULL, '## Mutation Fix Rounds');
  const exit1 = only(rounds, '- Exit 1:');
  assert.ok(exit1.includes('Lint stopped:'), 'Exit 1 line lacks "Lint stopped:"');
  const exit3 = only(rounds, '- Exit 3:');
  const command = exit3.indexOf('done-when.mjs tap --card <slug> <PNN> SNN');
  const engineer = exit3.indexOf('senior-engineer');
  assert.notEqual(command, -1, 'Exit 3 line lacks the done-when.mjs tap --card command');
  assert.notEqual(engineer, -1, 'Exit 3 line lacks senior-engineer');
  assert.ok(command < engineer, 'Exit 3 line names senior-engineer before the done-when.mjs tap --card command');
});

test('[R193-26] each engineer agent has one Lint fixes line naming focused-lint.mjs, check, fix, and `Files`', () => {
  for (const path of AGENTS) {
    const found = lines(path).filter((line) => line.startsWith('- **Lint fixes:**'));
    assert.equal(found.length, 1, `expected exactly one Lint fixes line in ${path}, found ${found.length}`);
    const line = found[0];
    const body = line.slice('- **Lint fixes:**'.length);
    assert.ok(body.includes(SCRIPT), `${path} line lacks ${SCRIPT}`);
    assert.match(body, /\bcheck\b/, `${path} line lacks check`);
    assert.match(body, /\bfix\b/, `${path} line lacks fix`);
    assert.ok(body.includes('`Files`'), `${path} line lacks \`Files\``);
  }
});

test('[R193-27] PHASE-FORMAT names the added focused check under Materializing Done When and says it never runs in the Pre-Dispatch Check', () => {
  const added = section(FORMAT, '## Materializing Done When').filter(
    (line) => line.includes(`${SCRIPT} check <slug> <PNN> <SNN>`) && line.includes(CONFIG),
  );
  assert.equal(added.length, 1, `expected one line naming the focused check command and ${CONFIG}, found ${added.length}`);
  const never = section(FORMAT, '## Pre-Dispatch Check').filter(
    (line) => hasWord(line, 'focused check') && hasWord(line, 'never runs here'),
  );
  assert.equal(never.length, 1, `expected one line saying the focused check never runs here, found ${never.length}`);
});

test('[R193-28] pull-work adds the focused check to Dispatch and not to Gate, and no Workflow Core skill or agent file names a lint or format tool', () => {
  const gate = section(PULL, '## Gate');
  assert.ok(gate.some((line) => line.trim() !== ''), 'Gate section is empty');
  for (const line of gate) {
    assert.ok(!line.includes(SCRIPT), `Gate names ${SCRIPT}: ${line}`);
    assert.ok(!line.includes(CONFIG), `Gate names ${CONFIG}: ${line}`);
  }
  // Built from parts so that this file does not spell either tool name.
  const tools = [['es', 'lint'].join(''), ['pret', 'tier'].join('')];
  for (const folder of SCANNED) {
    const paths = files(folder);
    assert.ok(paths.length > 0, `no files under ${folder}`);
    for (const path of paths) {
      const text = read(path).toLowerCase();
      tools.forEach((tool, i) => {
        assert.ok(!text.includes(tool), `${path} names tool ${i + 1} of the R193 Stack-neutral rule`);
      });
    }
  }
  assert.ok(
    section(PULL, '## Dispatch').some((line) => line.includes(SCRIPT)),
    `Dispatch does not name ${SCRIPT}`,
  );
});
