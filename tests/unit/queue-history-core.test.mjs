import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRelevant, parseLog, reconciledOf, reconciledRequests, refKey, replay } from '../../core/skills/queue/scripts/queue-history-core.mjs';

const S1 = 'context-2026-01-01-0900.md';
const S2 = 'context-2026-01-02-0900.md';
const QUEUE = '.workflow/feature-queue.json';
const queue = (...features) => `${JSON.stringify({ features: features.map(([name, products]) => ({ name, products, focus: name })), relief: null }, null, 2)}\n`;
const session = (tag = 'calc') => `# Context\n\n- Status: final\n\n## Requirements\n- R1 - \`${tag}\`: ok.\n`;
const spec = (...names) => `# spec\n\n## Sources\n- Sessions: ${names.map((n) => `\`${n}\``).join(', ')}\n\n## Requirements\n`;
const plan = (next, ref) => `# plan\n\n- Next: ${next}\n- Reconciled: \`${ref}\`\n`;
const REF = 'abcdef1234567';
const step = (files, onMain = true) => ({ hash: 'h', onMain, files });

test('parseLog reads the hash and the changes of each commit', () => {
  const text = '\u0001aaa\0\nA\0.workflow/specs/x-spec.md\0M\0.workflow/plans/x/plan.md\0\u0001bbb\0\nD\0.workflow/sessions/s.md\0';
  assert.deepEqual(parseLog(text), [
    { hash: 'aaa', changes: [{ status: 'A', path: '.workflow/specs/x-spec.md' }, { status: 'M', path: '.workflow/plans/x/plan.md' }] },
    { hash: 'bbb', changes: [{ status: 'D', path: '.workflow/sessions/s.md' }] },
  ]);
});

test('reconciledRequests lists each Reconciled commit of a landed Plan once', () => {
  const steps = [
    step({ '.workflow/plans/calc/plan.md': plan('done', REF) }),
    step({ '.workflow/plans/calc/plan.md': plan('done', REF) }),
    step({ '.workflow/plans/report/plan.md': plan('P02 S01', REF) }),
  ];
  assert.deepEqual(reconciledRequests(steps), [{ ref: REF, slug: 'calc' }]);
});

const landing = (slug, names) => [
  step({ [`.workflow/specs/${slug}-spec.md`]: spec(...names) }),
  step({ [`.workflow/plans/${slug}/plan.md`]: plan('done', REF) }),
];
const refSpecs = (slug, names) => ({ [refKey(REF, slug)]: spec(...names) });

test('replay marks a Feature done at the Plan that lands its Session, and keeps it done', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]) }),
    step({ [`.workflow/sessions/${S1}`]: session() }),
    ...landing('calc', [S1]),
    step({ [`.workflow/sessions/${S2}`]: session() }),
  ];
  const { entries } = replay({ steps, refSpecs: refSpecs('calc', [S1]) });
  assert.deepEqual(entries.map((e) => [e.feature.name, e.done]), [['a', true]]);
});

test('replay gives a Session to the Entry current at its first commit', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']], ['b', ['calc']]) }),
    step({ [`.workflow/sessions/${S1}`]: session() }),
    ...landing('calc', [S1]),
    step({ [`.workflow/sessions/${S2}`]: session() }),
  ];
  const { entries } = replay({ steps, refSpecs: refSpecs('calc', [S1]) });
  assert.deepEqual(entries.map((e) => [e.feature.name, e.done, e.owned]), [['a', true, []], ['b', false, [S2]]]);
});

test('replay gives a Session committed before the queue file to no Entry', () => {
  const steps = [
    step({ [`.workflow/sessions/${S2}`]: session() }),
    step({ [QUEUE]: queue(['a', ['calc']]) }),
  ];
  const { entries } = replay({ steps });
  assert.deepEqual(entries.map((e) => e.owned), [[]]);
});

test('replay does not count a Plan whose spec differs from the Reconciled spec', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
    step({ '.workflow/specs/calc-spec.md': spec(S1) }),
    step({ '.workflow/plans/calc/plan.md': plan('done', REF) }),
  ];
  const { entries } = replay({ steps, refSpecs: { [refKey(REF, 'calc')]: spec() } });
  assert.deepEqual(entries.map((e) => [e.done, e.landed]), [[false, []]]);
});

test('replay ignores a version of the queue file that does not parse', () => {
  const steps = [step({ [QUEUE]: queue(['a', ['calc']]) }), step({ [QUEUE]: '{ broken' })];
  assert.deepEqual(replay({ steps }).entries.map((e) => e.feature.name), ['a']);
});

test('replay treats a name that leaves and returns as a new Entry', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
    step({ [QUEUE]: queue(['b', ['calc']]) }),
    step({ [QUEUE]: queue(['a', ['calc']], ['b', ['calc']]) }),
  ];
  const { entries } = replay({ steps });
  assert.deepEqual(entries.map((e) => [e.feature.name, e.owned]), [['a', []], ['b', []]]);
});

// Round 1 survivor tests.
const INC = '.workflow/incubations/x.md';
const REF2 = 'fedcba7654321';
const qtext = (...features) => `${JSON.stringify({ features, relief: null }, null, 2)}\n`;
const feat = (name, products, extra) => ({ name, products, ...(extra ?? { focus: name }) });
const sFile = (file) => `.workflow/sessions/${file}`;
const named = (tag) => `${session(tag)}\nSee ${INC}\n`;
const planFile = (slug) => `.workflow/plans/${slug}/plan.md`;
const specFile = (slug) => `.workflow/specs/${slug}-spec.md`;
const rows = (entries) => entries.map((e) => [e.feature.name, e.done, e.owned, e.landed]);

test('isRelevant accepts the queue file, Sessions, specs, and Plans by exact path', () => {
  for (const path of [QUEUE, `.workflow/sessions/${S1}`, '.workflow/specs/calc-spec.md', '.workflow/plans/calc/plan.md']) {
    assert.equal(isRelevant(path), true, path);
  }
  for (const path of [
    `x/${QUEUE}`, `${QUEUE}.bak`, 'x/.workflow/sessions/context-a.md', '.workflow/sessions/context-a.md.bak', '.workflow/sessions/notes.md',
    '.workflow/sessions/sub/context-a.md', 'x/.workflow/specs/a-spec.md', '.workflow/specs/a-spec.md.bak', '.workflow/specs/a/b-spec.md',
    '.workflow/specs/-spec.md', 'x/.workflow/plans/a/plan.md', '.workflow/plans/a/plan.md.bak', '.workflow/plans/a/b/plan.md',
  ]) {
    assert.equal(isRelevant(path), false, path);
  }
});

test('parseLog trims the hash of a commit', () => {
  assert.deepEqual(parseLog('\u0001aaa\n\0M\0.workflow/x\0'), [{ hash: 'aaa', changes: [{ status: 'M', path: '.workflow/x' }] }]);
});

test('reconciledOf reads the hash after a Reconciled line only', () => {
  assert.equal(reconciledOf(`- Reconciled: \`${REF}\``), REF);
  assert.equal(reconciledOf(`- Reconciled:\`${REF}\``), REF);
  assert.equal(reconciledOf(`- Reconciled:   \`${REF}\``), REF);
  assert.equal(reconciledOf(`# p\n\n- Reconciled: \`${REF}\`\n`), REF);
  assert.equal(reconciledOf(`see - Reconciled: \`${REF}\``), null);
  assert.equal(reconciledOf('# p\n'), null);
  assert.equal(reconciledOf('- Reconciled: `abc`'), null);
});

test('reconciledRequests asks for each slug and ref pair of a landed Plan on main', () => {
  const noRef = [step({ [planFile('calc')]: '# plan\n\n- Next: done\n' })];
  assert.deepEqual(reconciledRequests(noRef), []);
  const two = [step({ [planFile('calc')]: plan('done', REF), [planFile('report')]: plan('carry-forward', REF) })];
  assert.deepEqual(reconciledRequests(two), [{ ref: REF, slug: 'calc' }, { ref: REF, slug: 'report' }]);
  assert.deepEqual(reconciledRequests([step({ [planFile('calc')]: plan('carry-forward P02', REF) })]), []);
  assert.deepEqual(reconciledRequests([step({ [planFile('calc')]: plan('done', REF) }, false)]), []);
  const mixed = [step({ [QUEUE]: queue(['a', ['calc']]), [planFile('calc')]: plan('done', REF) })];
  assert.deepEqual(reconciledRequests(mixed), [{ ref: REF, slug: 'calc' }]);
  const later = [step({ [planFile('calc')]: plan('done', REF) }, false), step({ [specFile('calc')]: spec(S1) })];
  assert.deepEqual(reconciledRequests(later), [{ ref: REF, slug: 'calc' }]);
  assert.deepEqual(reconciledRequests([step({ [specFile('calc')]: spec(S1) })]), []);
});

test('replay lists the Sessions of an Entry in file name order', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]) }),
    step({ [`.workflow/sessions/${S2}`]: session() }),
    step({ [`.workflow/sessions/${S1}`]: session() }),
  ];
  assert.deepEqual(replay({ steps }).entries.map((e) => e.owned), [[S1, S2]]);
});

test('replay compares the spec at the Reconciled commit with the spec text, not its line endings', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
    ...landing('calc', [S1]),
  ];
  const crlf = { [refKey(REF, 'calc')]: spec(S1).replace(/\n/g, '\r\n') };
  assert.deepEqual(replay({ steps, refSpecs: crlf }).entries.map((e) => e.done), [true]);
});

test('replay counts Next carry-forward as landed and not carry-forward with a Phase', () => {
  const run = (next) => replay({
    steps: [
      step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
      step({ [specFile('calc')]: spec(S1) }),
      step({ [planFile('calc')]: plan(next, REF) }),
    ],
    refSpecs: refSpecs('calc', [S1]),
  }).entries.map((e) => e.done);
  assert.deepEqual(run('carry-forward'), [true]);
  assert.deepEqual(run('carry-forward P02'), [false]);
  assert.deepEqual(run('done'), [true]);
  assert.deepEqual(run('P02 S01'), [false]);
});

test('replay reads only the Sources section of a spec for the Sessions it names', () => {
  const run = (specText) => replay({
    steps: [
      step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
      step({ [specFile('calc')]: specText }),
      step({ [planFile('calc')]: plan('done', REF) }),
    ],
    refSpecs: { [refKey(REF, 'calc')]: specText },
  }).entries.map((e) => e.done);
  assert.deepEqual(run(`# spec\n\nSee ${S1} first.\n\n## Sources\n- Sessions: \`${S2}\`\n\n## Requirements\n`), [false]);
  assert.deepEqual(run(`# spec\n\n## Sources\n- Sessions: \`${S2}\`\n\n## Requirements\n- ${S1}\n`), [false]);
  assert.deepEqual(run(`# spec\n\n## Other ## Sources\n- Sessions: \`${S1}\`\n`), [false]);
  assert.deepEqual(run(`# spec\n\n## Sources\n- Sessions: \`${S1}\` (see ## notes)\n`), [true]);
  assert.deepEqual(run(`# spec\n\n## Sources\n- Sessions: \`${S1}\`\n\n## Requirements\n`), [true]);
});

test('replay counts a Plan only when its commit is on main', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
    step({ [specFile('calc')]: spec(S1) }),
    step({ [planFile('calc')]: plan('done', REF) }, false),
  ];
  assert.deepEqual(replay({ steps, refSpecs: refSpecs('calc', [S1]) }).entries.map((e) => e.done), [false]);
});

test('replay does not count a Plan without a spec, a spec without a Plan, or a Plan that is not finished', () => {
  const base = [step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() })];
  const done = (extra) => replay({ steps: [...base, ...extra], refSpecs: refSpecs('calc', [S1]) }).entries.map((e) => e.done);
  assert.deepEqual(done([step({ [planFile('calc')]: plan('done', REF) })]), [false]);
  assert.deepEqual(done([step({ [specFile('calc')]: spec(S1) })]), [false]);
  assert.deepEqual(done([step({ [specFile('calc')]: spec(S1) }), step({ [planFile('calc')]: plan('P02 S01', REF) })]), [false]);
  assert.deepEqual(done([step({ [specFile('calc')]: spec(S1) }), step({ [planFile('calc')]: '# plan\n\n- Next: done\n' })]), [false]);
});

test('replay does not count a Plan whose Reconciled spec is unknown', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
    ...landing('calc', [S1]),
  ];
  assert.deepEqual(replay({ steps }).entries.map((e) => e.done), [false]);
  assert.deepEqual(replay({ steps, refSpecs: { [refKey(REF, 'calc')]: null } }).entries.map((e) => e.done), [false]);
  assert.deepEqual(replay({ steps, refSpecs: { [refKey(REF, 'report')]: spec(S1) } }).entries.map((e) => e.done), [false]);
});

test('replay keeps every landed spec of a Product, not only the latest', () => {
  const steps = [
    step({ [specFile('calc')]: spec(S1) }),
    step({ [planFile('calc')]: plan('done', REF) }),
    step({ [specFile('calc')]: spec(S2), [planFile('calc')]: plan('done', REF2) }),
    step({ [QUEUE]: queue(['a', ['calc']]) }),
    step({ [`.workflow/sessions/${S1}`]: session() }),
  ];
  const refs = { [refKey(REF, 'calc')]: spec(S1), [refKey(REF2, 'calc')]: spec(S2) };
  assert.deepEqual(replay({ steps, refSpecs: refs }).entries.map((e) => e.done), [true]);
});

test('replay lists landed Products of an open Entry and none for a done one', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc', 'other']]) }),
    step({ [`.workflow/sessions/${S1}`]: session('calc') }),
    step({ [specFile('other')]: spec(S1), [planFile('other')]: plan('done', REF) }),
    ...landing('calc', [S1]),
  ];
  const refs = { ...refSpecs('calc', [S1]), ...refSpecs('other', [S1]) };
  assert.deepEqual(rows(replay({ steps, refSpecs: refs }).entries), [['a', false, [S1], ['calc']]]);
  const done = [
    step({ [QUEUE]: queue(['a', ['calc']]), [`.workflow/sessions/${S1}`]: session() }),
    ...landing('calc', [S1]),
  ];
  assert.deepEqual(rows(replay({ steps: done, refSpecs: refSpecs('calc', [S1]) }).entries), [['a', true, [], []]]);
});

test('replay ignores draft Sessions and needs every final Session named', () => {
  const run = (files, names) => replay({
    steps: [step({ [QUEUE]: queue(['a', ['calc']]), ...files }), ...landing('calc', names)],
    refSpecs: refSpecs('calc', names),
  }).entries.map((e) => e.done);
  const draft = session().replace('final', 'draft');
  assert.deepEqual(run({ [sFile(S1)]: session(), [sFile(S2)]: draft }, [S1]), [true]);
  assert.deepEqual(run({ [sFile(S1)]: session(), [sFile(S2)]: session() }, [S1]), [false]);
  assert.deepEqual(run({ [sFile(S1)]: session(), [sFile(S2)]: session() }, [S1, S2]), [true]);
  assert.deepEqual(run({ [sFile(S2)]: draft }, [S2]), [false]);
});

test('replay assigns an untagged Session to the Product whose spec names it', () => {
  const untagged = '# Context\n\n- Status: final\n\n## Requirements\n- R1 - ok.\n';
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc', 'other']]) }),
    step({ [sFile(S1)]: untagged }),
    step({ [specFile('other')]: spec(S1), [planFile('other')]: plan('done', REF) }),
  ];
  assert.deepEqual(rows(replay({ steps, refSpecs: refSpecs('other', [S1]) }).entries), [['a', false, [S1], ['other']]]);
});

test('replay ignores a Session after it is removed', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [sFile(S1)]: session() }),
    step({ [sFile(S1)]: null }),
    step({ [specFile('calc')]: spec(S1) }),
  ];
  assert.deepEqual(rows(replay({ steps }).entries), [['a', false, [], []]]);
  const incubation = [
    step({ [QUEUE]: qtext(feat('a', ['calc'], { source: INC })) }),
    step({ [sFile(S1)]: named('calc') }),
    step({ [sFile(S1)]: null }),
  ];
  assert.deepEqual(rows(replay({ steps: incubation }).entries), [['a', false, [], []]]);
});

test('replay rebuilds its state from a full step', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [sFile(S1)]: session() }),
    { hash: 'h', onMain: true, full: true, files: { [QUEUE]: queue(['a', ['calc']]), [sFile(S2)]: session() } },
  ];
  assert.deepEqual(replay({ steps }).entries.map((e) => e.owned), [[S2]]);
  const gone = [step({ [QUEUE]: queue(['a', ['calc']]) }), { hash: 'h', onMain: true, full: true, files: { [specFile('calc')]: spec(S1) } }];
  assert.deepEqual(replay({ steps: gone }).entries, []);
});

test('replay gives a Session to the Entry whose source it is', () => {
  const steps = [
    step({ [QUEUE]: qtext(feat('c', ['calc']), feat('a', ['calc'], { source: sFile(S1) })) }),
    step({ [sFile(S1)]: session() }),
  ];
  assert.deepEqual(rows(replay({ steps }).entries).map((r) => [r[0], r[2]]), [['c', []], ['a', [S1]]]);
});

test('replay gives a Session to the one Entry whose Incubation it names, else to the current Entry', () => {
  const steps = [
    step({ [QUEUE]: qtext(feat('c', ['calc']), feat('a', ['calc'], { source: INC })) }),
    step({ [sFile(S1)]: named('calc') }),
  ];
  assert.deepEqual(rows(replay({ steps }).entries).map((r) => [r[0], r[2]]), [['c', []], ['a', [S1]]]);
  const other = '.workflow/sessions/context-other.md';
  const sessionSource = [
    step({ [QUEUE]: qtext(feat('c', ['calc']), feat('a', ['calc'], { source: other })) }),
    step({ [sFile(S1)]: `${session()}\nSee ${other}\n` }),
  ];
  assert.deepEqual(rows(replay({ steps: sessionSource }).entries).map((r) => [r[0], r[2]]), [['c', [S1]], ['a', []]]);
  const twice = [
    step({ [QUEUE]: qtext(feat('c', ['calc']), feat('a', ['calc'], { source: INC }), feat('b', ['calc'], { source: INC })) }),
    step({ [sFile(S1)]: named('calc') }),
  ];
  assert.deepEqual(rows(replay({ steps: twice }).entries).map((r) => [r[0], r[2]]), [['c', [S1]], ['a', []], ['b', []]]);
});

test('replay keeps an Entry and its Sessions when the queue file changes around it', () => {
  const steps = [
    step({ [QUEUE]: qtext(feat('a', ['calc'])) }),
    step({ [sFile(S1)]: session() }),
    step({ [QUEUE]: qtext(feat('a', ['calc']), feat('c', ['calc'])) }),
  ];
  assert.deepEqual(rows(replay({ steps }).entries).map((r) => [r[0], r[2]]), [['a', [S1]], ['c', []]]);
});

test('replay does not give a Session to an Entry that left the queue file', () => {
  const steps = [
    step({ [QUEUE]: qtext(feat('a', ['calc'], { source: INC })) }),
    step({ [QUEUE]: qtext(feat('c', ['calc']), feat('b', ['calc'], { source: INC })) }),
    step({ [sFile(S1)]: named('calc') }),
  ];
  assert.deepEqual(rows(replay({ steps }).entries).map((r) => [r[0], r[2]]), [['c', []], ['b', [S1]]]);
});

const laterEntries = (sessionStep) => {
  const queue3 = qtext(feat('a', ['calc'], { source: INC }), feat('c', ['zz']), feat('b', ['rep'], { source: INC }));
  const reps = { [sFile(S2)]: named('rep') };
  const steps = [
    step({ [QUEUE]: queue3 }),
    step({ [sFile(S1)]: session('calc') }),
    step({ [specFile('calc')]: spec(S1) }),
    step({ [planFile('calc')]: plan('done', REF), ...(sessionStep === 'same' ? reps : {}) }),
  ];
  if (sessionStep === 'later') steps.push(step(reps));
  steps.push(step({ [specFile('zz')]: spec() }));
  return rows(replay({ steps, refSpecs: refSpecs('calc', [S1]) }).entries).map((r) => [r[0], r[2]]);
};

test('replay gives a Session to a done Entry only when it was committed no later than the Entry was done', () => {
  assert.deepEqual(laterEntries('later'), [['a', []], ['c', []], ['b', [S2]]]);
  assert.deepEqual(laterEntries('same'), [['a', []], ['c', []], ['b', []]]);
});

test('replay keeps a done Entry as the owner of a Session after it leaves the queue file', () => {
  const queue3 = qtext(feat('a', ['calc'], { source: INC }), feat('c', ['zz']), feat('b', ['rep'], { source: INC }));
  const steps = [
    step({ [QUEUE]: queue3 }),
    step({ [sFile(S1)]: session('calc') }),
    step({ [sFile(S2)]: named('rep') }),
    step({ [specFile('calc')]: spec(S1), [planFile('calc')]: plan('done', REF) }),
    step({ [QUEUE]: qtext(feat('c', ['zz']), feat('b', ['rep'], { source: INC })) }),
  ];
  const out = replay({ steps, refSpecs: refSpecs('calc', [S1]) }).entries;
  assert.deepEqual(rows(out).map((r) => [r[0], r[2]]), [['c', []], ['b', []]]);
});

// Round 2 survivor tests.
test('replay lists the Sessions of an Entry in file name order when they arrive out of order', () => {
  const S3 = 'context-2026-01-03-0900.md';
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]) }),
    step({ [sFile(S1)]: session() }),
    step({ [sFile(S3)]: session() }),
    step({ [sFile(S2)]: session() }),
  ];
  assert.deepEqual(replay({ steps }).entries.map((e) => e.owned), [[S1, S2, S3]]);
});

test('replay does not count a Plan without a Reconciled commit, whatever the known specs hold', () => {
  const steps = [
    step({ [QUEUE]: queue(['a', ['calc']]), [sFile(S1)]: session() }),
    step({ [specFile('calc')]: spec(S1) }),
    step({ [planFile('calc')]: '# plan\n\n- Next: done\n' }),
  ];
  const refs = { [refKey(null, 'calc')]: spec(S1) };
  assert.deepEqual(replay({ steps, refSpecs: refs }).entries.map((e) => e.done), [false]);
});
