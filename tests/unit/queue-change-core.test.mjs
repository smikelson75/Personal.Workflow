import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChanges,
  formatQueue,
  parseChanges,
  removeDone,
} from '../../core/skills/queue/scripts/queue-change-core.mjs';

const f = (name, extra = {}) => ({ name, products: ['calc'], focus: `work ${name}`, ...extra });
const queue = (names, relief = null) => ({ features: names.map((n) => f(n)), relief });
const detail = (changes) => {
  const res = parseChanges(JSON.stringify(changes));
  assert.equal(res.ok, false);
  return res.detail;
};
const names = (res) => res.queue.features.map((x) => x.name);

test('parseChanges accepts valid changes and an empty array', () => {
  assert.deepEqual(parseChanges('[]'), { ok: true, changes: [] });
  const changes = [
    { op: 'drop', name: 'a' },
    { op: 'move-feature', name: 'b', position: 2 },
  ];
  assert.deepEqual(parseChanges(JSON.stringify(changes)), { ok: true, changes });
});

test('parseChanges names the first fault', () => {
  assert.equal(parseChanges('x').detail, 'not a JSON array');
  assert.equal(detail([1]), 'changes[0] is not an object');
  assert.equal(detail([{ op: 'drop', name: 'a' }, { op: 'x' }]), 'changes[1].op is not a known op');
  assert.equal(detail([{ op: 'move-feature', name: 'a' }]), 'changes[0].position is missing');
  assert.equal(detail([{ op: 'drop', name: 'a', focus: 'z' }]), 'changes[0] has extra field focus');
  assert.equal(detail([{ op: 'drop', name: 'A' }]), 'changes[0].name is not lowercase kebab-case');
  assert.equal(detail([{ op: 'add-feature', name: 'a', products: [], focus: 'z' }]), 'changes[0].products is empty');
  assert.equal(
    detail([{ op: 'add-feature', name: 'a', products: ['c', 'c'], focus: 'z' }]),
    'changes[0].products[1] repeats c',
  );
  assert.equal(
    detail([{ op: 'add-feature', name: 'a', products: ['c'] }]),
    'changes[0] needs exactly one of source or focus',
  );
  assert.equal(detail([{ op: 'amend-feature', name: 'a' }]), 'changes[0] changes nothing');
  assert.equal(
    detail([{ op: 'amend-feature', name: 'a', source: 'x' }]),
    'changes[0].source is not a path to an Incubation or a Session',
  );
  assert.equal(detail([{ op: 'amend-feature', name: 'a', focus: ' ' }]), 'changes[0].focus is not one non-empty line');
  assert.equal(
    detail([{ op: 'move-feature', name: 'a', position: 1.5 }]),
    'changes[0].position is not an integer of 1 or more',
  );
  assert.equal(detail([{ op: 'add-relief', name: 'a' }]), 'changes[0].product is missing');
});

test('applyChanges adds at a position or at the end', () => {
  const add = (name, position) => ({ op: 'add-feature', name, products: ['p'], focus: 'x', position });
  const facts = { notDone: ['a', 'b'] };
  assert.deepEqual(names(applyChanges(queue(['a', 'b']), [add('d', 2)], facts)), ['a', 'd', 'b']);
  assert.deepEqual(names(applyChanges(queue(['a', 'b']), [add('d', 9)], facts)), ['a', 'b', 'd']);
  assert.deepEqual(names(applyChanges(queue(['a', 'b']), [add('d')], facts)), ['a', 'b', 'd']);
});

test('applyChanges counts positions among Features not done', () => {
  const res = applyChanges(queue(['done', 'a', 'b']), [{ op: 'move-feature', name: 'b', position: 1 }], {
    notDone: ['a', 'b'],
  });
  assert.deepEqual(names(res), ['done', 'b', 'a']);
});

test('applyChanges amends and keeps key order', () => {
  const res = applyChanges(
    queue(['a']),
    [{ op: 'amend-feature', name: 'a', source: '.workflow/sessions/s.md', products: ['x'] }],
    { notDone: ['a'], sources: { '.workflow/sessions/s.md': '' } },
  );
  assert.deepEqual(Object.keys(res.queue.features[0]), ['name', 'products', 'source']);
  assert.deepEqual(res.queue.features[0].products, ['x']);
});

test('applyChanges drops a Feature and the relief', () => {
  const relief = { name: 'fix', product: 'calc', route: 'defect', focus: 'z', phases: 1 };
  const res = applyChanges(
    queue(['a'], relief),
    [
      { op: 'drop', name: 'a' },
      { op: 'drop', name: 'fix' },
    ],
    { notDone: ['a'] },
  );
  assert.deepEqual(res.queue, { features: [], relief: null });
});

test('applyChanges reports duplicate and unknown names and leaves the input alone', () => {
  const q = queue(['a']);
  const facts = { notDone: ['a'] };
  assert.equal(
    applyChanges(q, [{ op: 'add-feature', name: 'a', products: ['p'], focus: 'x' }], facts).line,
    'queue: duplicate-name: a',
  );
  assert.equal(
    applyChanges(
      q,
      [
        { op: 'drop', name: 'a' },
        { op: 'drop', name: 'a' },
      ],
      facts,
    ).line,
    'queue: unknown-entry: a',
  );
  assert.deepEqual(q, queue(['a']));
});

test('formatQueue is 2-space JSON with one line feed', () => {
  assert.equal(formatQueue({ features: [], relief: null }), '{\n  "features": [],\n  "relief": null\n}\n');
});

// True when a Feature can be added from an Incubation with this text, false when it is not graduated.
const isGraduated = (text) => {
  const source = '.workflow/incubations/idea.md';
  const add = { op: 'add-feature', name: 'x', products: ['p'], source };
  const res = applyChanges(queue(['a']), [add], { notDone: ['a'], inFlight: null, sources: { [source]: text } });
  if (!res.ok) assert.match(res.line, /^queue: not-graduated: /);
  return res.ok;
};

test('applyChanges reads the first Status line of an Incubation', () => {
  assert.equal(isGraduated('# T\nStatus: graduated to x\n'), true);
  assert.equal(isGraduated('Status:graduated'), true);
  assert.equal(isGraduated('Status: incubating\nStatus: graduated'), false);
  assert.equal(isGraduated('# T\nnothing'), false);
});

test('applyChanges checks sources in order', () => {
  const inc = '.workflow/incubations/idea.md';
  const add = { op: 'add-feature', name: 'x', products: ['p'], source: inc };
  const run = (sources, change = add) =>
    applyChanges(queue(['a']), [change], { notDone: ['a'], inFlight: null, sources });
  assert.equal(run({ [inc]: null }).line, `queue: source-missing: ${inc}`);
  assert.match(run({ [inc]: 'Status: incubating' }).line, /^queue: not-graduated: .*\/incubate/);
  assert.equal(run({ [inc]: 'Status: graduated' }).ok, true);
  assert.equal(
    run({ [inc]: null }, { op: 'amend-feature', name: 'a', source: inc }).line,
    `queue: source-missing: ${inc}`,
  );
  assert.equal(run({ '.workflow/sessions/s.md': '' }, { ...add, source: '.workflow/sessions/s.md' }).ok, true);
  assert.equal(run({}, { op: 'amend-feature', name: 'zz', source: inc }).line, 'queue: unknown-entry: zz');
});

test('applyChanges keeps the Feature in flight first', () => {
  const facts = { notDone: ['a', 'b'], inFlight: 'a', sources: {} };
  const line = 'queue: feature-in-flight: a is in progress; add a Relief, or drop it first.';
  assert.equal(applyChanges(queue(['a', 'b']), [{ op: 'move-feature', name: 'b', position: 1 }], facts).line, line);
  assert.equal(
    applyChanges(queue(['a', 'b']), [{ op: 'add-feature', name: 'x', products: ['p'], focus: 'x', position: 1 }], facts)
      .line,
    line,
  );
  assert.equal(
    applyChanges(
      queue(['a', 'b']),
      [
        { op: 'drop', name: 'a' },
        { op: 'move-feature', name: 'b', position: 1 },
      ],
      facts,
    ).ok,
    true,
  );
  assert.equal(
    applyChanges(queue(['a', 'b']), [{ op: 'move-feature', name: 'b', position: 1 }], { ...facts, inFlight: null }).ok,
    true,
  );
});

test('removeDone returns a copy without the done Features and keeps the relief', () => {
  const input = queue(['a', 'b', 'c'], { name: 'r', products: ['calc'], focus: 'x' });
  const out = removeDone(input, ['a', 'c']);
  assert.deepEqual(
    out.features.map((x) => x.name),
    ['b'],
  );
  assert.deepEqual(out.relief, input.relief);
  assert.equal(input.features.length, 3);
  assert.deepEqual(
    removeDone(queue(['a']), []).features.map((x) => x.name),
    ['a'],
  );
  assert.deepEqual(removeDone(queue(['a']), ['a']), { features: [], relief: null });
});

const parses = (changes) => parseChanges(JSON.stringify(changes)).ok;
const SESSION = '.workflow/sessions/s.md';
const addWith = (extra) => ({ op: 'add-feature', name: 'x', products: ['p'], ...extra });

test('a Product slug and a Feature name are lowercase kebab-case, whole and in full', () => {
  for (const good of ['a', 'ab', 'a1', 'ab-cd', 'a-bc', 'ab-c-d', '9-x']) {
    assert.equal(parses([{ op: 'drop', name: good }]), true, good);
    assert.equal(parses([addWith({ products: [good], focus: 'z' })]), true, good);
  }
  for (const bad of ['_a', 'a_', 'a-', '-a', 'a--b', 'a-_b', 'a b', 'A', 'a\n', '', 'a-B']) {
    assert.equal(parses([{ op: 'drop', name: bad }]), false, JSON.stringify(bad));
    assert.equal(parses([addWith({ products: [bad], focus: 'z' })]), false, JSON.stringify(bad));
  }
});

test('a name that is not a string is not a Feature name', () => {
  assert.equal(detail([{ op: 'drop', name: 5 }]), 'changes[0].name is not lowercase kebab-case');
});

test('products must be an array of distinct Product slugs', () => {
  assert.equal(detail([addWith({ products: 'p', focus: 'z' })]), 'changes[0].products is not an array');
  assert.equal(detail([addWith({ products: [5], focus: 'z' })]), 'changes[0].products[0] is not a Product slug');
  assert.equal(
    detail([addWith({ products: ['ok', 'Bad'], focus: 'z' })]),
    'changes[0].products[1] is not a Product slug',
  );
});

test('a source path is an Incubation or a Session Markdown file, in full', () => {
  const amend = (source) => parses([{ op: 'amend-feature', name: 'a', source }]);
  for (const good of [
    '.workflow/incubations/ab.md',
    '.workflow/incubations/ab-cd.md',
    '.workflow/incubations/a-bc.md',
    '.workflow/incubations/ab-c-d.md',
    SESSION,
    '.workflow/sessions/ab.md',
    '.workflow/sessions/a b.md',
  ]) {
    assert.equal(amend(good), true, good);
  }
  for (const bad of [
    'x.workflow/sessions/s.md',
    '.workflow/sessions/s.md.bak',
    '.workflow/sessions/s.mdx',
    'xworkflow/sessions/s.md',
    '.workflow/sessions/a/b.md',
    '.workflow/sessions/.md',
    '.workflow/incubations/.md',
    '.workflow/incubations/_a.md',
    '.workflow/incubations/Ab.md',
    '.workflow/incubations/a_.md',
    '.workflow/incubations/a-_b.md',
    '.workflow/incubations/a-.md',
    '.workflow/incubations/a--b.md',
    '.workflow/incubations/a/b.md',
    'y/.workflow/incubations/ab.md',
    '.workflow/incubations/ab.md.bak',
    '.workflow/incubations/ab.mdx',
    '.workflow/other/ab.md',
  ]) {
    assert.equal(amend(bad), false, bad);
  }
  assert.equal(
    detail([{ op: 'amend-feature', name: 'a', source: 5 }]),
    'changes[0].source is not a path to an Incubation or a Session',
  );
});

test('a focus is one non-empty line without control characters', () => {
  const msg = 'changes[0].focus is not one non-empty line';
  const amend = (focus) => parses([{ op: 'amend-feature', name: 'a', focus }]);
  assert.equal(amend('plain text'), true);
  assert.equal(amend('x'), true);
  for (const bad of [
    '',
    ' ',
    'a\nb',
    'a\rb',
    'a\u0000b',
    'a\u001Fb',
    'a\u007Fb',
    'a\u009Fb',
    'a\u2028b',
    'a\u2029b',
    'a\tb',
  ]) {
    assert.equal(amend(bad), false, JSON.stringify(bad));
  }
  assert.equal(detail([{ op: 'amend-feature', name: 'a', focus: 5 }]), msg);
  assert.equal(detail([{ op: 'amend-feature', name: 'a', focus: 'a\nb' }]), msg);
});

test('a position is an integer of 1 or more', () => {
  const move = (position) => parses([{ op: 'move-feature', name: 'a', position }]);
  assert.equal(move(1), true);
  assert.equal(move(2), true);
  for (const bad of [0, -1, 1.5, '2', null]) assert.equal(move(bad), false, String(bad));
  assert.equal(parses([addWith({ focus: 'z', position: 1 })]), true);
});

test('each op accepts its fields, needs its required fields, and rejects the rest', () => {
  assert.equal(parses([addWith({ focus: 'z', position: 3 })]), true);
  assert.equal(parses([addWith({ source: SESSION, position: 3 })]), true);
  assert.equal(detail([{ op: 'add-feature', products: ['p'], focus: 'z' }]), 'changes[0].name is missing');
  assert.equal(detail([{ op: 'add-feature', name: 'x', focus: 'z' }]), 'changes[0].products is missing');
  assert.equal(detail([{ op: 'amend-feature' }]), 'changes[0].name is missing');
  assert.equal(parses([{ op: 'amend-feature', name: 'a', products: ['p'] }]), true);
  assert.equal(parses([{ op: 'amend-feature', name: 'a', source: SESSION }]), true);
  assert.equal(parses([{ op: 'amend-feature', name: 'a', focus: 'z' }]), true);
  assert.equal(
    detail([{ op: 'amend-feature', name: 'a', products: ['p'], position: 1 }]),
    'changes[0] has extra field position',
  );
  assert.equal(detail([{ op: 'move-feature', position: 1 }]), 'changes[0].name is missing');
  assert.equal(
    detail([{ op: 'move-feature', name: 'a', position: 1, focus: 'z' }]),
    'changes[0] has extra field focus',
  );
  assert.equal(detail([{ op: 'drop' }]), 'changes[0].name is missing');
  assert.equal(detail([{ op: 'drop', name: 'a', position: 1 }]), 'changes[0] has extra field position');
  assert.equal(parses([{ op: 'drop', name: 'a' }]), true);
});

test('an add needs exactly one of source or focus, and an amend at most one', () => {
  const one = 'changes[0] needs exactly one of source or focus';
  assert.equal(detail([addWith({})]), one);
  assert.equal(detail([addWith({ source: SESSION, focus: 'z' })]), one);
  assert.equal(parses([addWith({ source: SESSION })]), true);
  assert.equal(parses([addWith({ focus: 'z' })]), true);
  assert.equal(detail([{ op: 'amend-feature', name: 'a', source: SESSION, focus: 'z' }]), one);
});

test('a change that is not an object, an op that is not a string, and the relief ops need their fields', () => {
  for (const bad of [null, [], 'x', 5]) assert.equal(detail([bad]), 'changes[0] is not an object');
  assert.equal(detail([{ name: 'a' }]), 'changes[0].op is not a known op');
  assert.equal(detail([{ op: 5, name: 'a' }]), 'changes[0].op is not a known op');
  assert.equal(detail([{ op: 'add-relief', name: 'a' }]), 'changes[0].product is missing');
  assert.equal(detail([{ op: 'amend-relief', name: 'a' }]), 'changes[0] changes nothing');
});

test('parseChanges rejects JSON that is not an array', () => {
  for (const text of ['{}', '5', 'null', '"x"']) assert.equal(parseChanges(text).detail, 'not a JSON array');
});

test('applyChanges with no relief leaves the relief null and fails with ok false', () => {
  const res = applyChanges(queue(['a']), [], { notDone: ['a'] });
  assert.equal(res.ok, true);
  assert.equal(res.queue.relief, null);
  const dup = applyChanges(queue(['a']), [{ op: 'add-feature', name: 'a', products: ['p'], focus: 'x' }], {
    notDone: ['a'],
  });
  assert.equal(dup.ok, false);
  assert.equal(applyChanges(queue(['a']), [{ op: 'drop', name: 'zz' }], { notDone: ['a'] }).ok, false);
  assert.equal(
    applyChanges(queue(['a']), [{ op: 'move-feature', name: 'zz', position: 1 }], { notDone: ['a'] }).ok,
    false,
  );
});

test('an add cannot reuse the name of the relief', () => {
  const relief = { name: 'fix', product: 'calc', route: 'defect', focus: 'z', phases: 1 };
  const res = applyChanges(queue(['a'], relief), [{ op: 'add-feature', name: 'fix', products: ['p'], focus: 'x' }], {
    notDone: ['a'],
  });
  assert.equal(res.line, 'queue: duplicate-name: fix');
});

test('an add keeps the source or the focus it was given', () => {
  const facts = { notDone: ['a'], sources: { [SESSION]: '' } };
  const withSource = applyChanges(queue(['a']), [addWith({ source: SESSION })], facts);
  assert.deepEqual(withSource.queue.features[1], { name: 'x', products: ['p'], source: SESSION });
  const withFocus = applyChanges(queue(['a']), [addWith({ focus: 'do it' })], facts);
  assert.deepEqual(withFocus.queue.features[1], { name: 'x', products: ['p'], focus: 'do it' });
});

test('a source fault fails with ok false, and missing sources facts mean the source is missing', () => {
  const inc = '.workflow/incubations/idea.md';
  const facts = { notDone: ['a'], sources: { [inc]: null } };
  assert.equal(applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', source: inc }], facts).ok, false);
  assert.equal(applyChanges(queue(['a']), [addWith({ source: inc })], facts).ok, false);
  const bare = applyChanges(queue(['a']), [addWith({ source: SESSION })], { notDone: ['a'] });
  assert.equal(bare.line, `queue: source-missing: ${SESSION}`);
  const bareAmend = applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', source: SESSION }], {
    notDone: ['a'],
  });
  assert.equal(bareAmend.line, `queue: source-missing: ${SESSION}`);
});

test('applyChanges needs an Incubation line to start with Status: then graduated', () => {
  assert.equal(isGraduated('Status: not graduated'), false);
  assert.equal(isGraduated('Status: incubating, graduated later'), false);
  assert.equal(isGraduated('Status:   graduated'), true);
});

test('an amend keeps the origin and the products it does not change', () => {
  const facts = { notDone: ['a'], sources: { [SESSION]: '' } };
  const withSource = { features: [{ name: 'a', products: ['p'], source: SESSION }], relief: null };
  const keepSource = applyChanges(withSource, [{ op: 'amend-feature', name: 'a', products: ['q'] }], facts);
  assert.deepEqual(keepSource.queue.features[0], { name: 'a', products: ['q'], source: SESSION });
  const keepFocus = applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', products: ['q'] }], facts);
  assert.deepEqual(keepFocus.queue.features[0], { name: 'a', products: ['q'], focus: 'work a' });
  const toFocus = applyChanges(withSource, [{ op: 'amend-feature', name: 'a', focus: 'new' }], facts);
  assert.deepEqual(toFocus.queue.features[0], { name: 'a', products: ['p'], focus: 'new' });
  const toSource = applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', source: SESSION }], facts);
  assert.deepEqual(toSource.queue.features[0], { name: 'a', products: ['calc'], source: SESSION });
});

test('the in-flight rule holds only while the in-flight Feature is in the queue and not first', () => {
  const move = [{ op: 'move-feature', name: 'b', position: 1 }];
  assert.equal(applyChanges(queue(['a', 'b']), move, { notDone: ['a', 'b'], inFlight: 'zz' }).ok, true);
  const append = [{ op: 'add-feature', name: 'x', products: ['p'], focus: 'x' }];
  assert.equal(applyChanges(queue(['a', 'b']), append, { notDone: ['a', 'b'], inFlight: 'a' }).ok, true);
  const behindDone = applyChanges(queue(['d', 'a', 'b']), append, { notDone: ['a', 'b'], inFlight: 'a' });
  assert.equal(behindDone.ok, true);
  const line = 'queue: feature-in-flight: a is in progress; add a Relief, or drop it first.';
  const blocked = applyChanges(queue(['a', 'b']), move, { notDone: ['a', 'b'], inFlight: 'a' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.line, line);
  const noneLive = applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', focus: 'n' }], {
    notDone: [],
    inFlight: 'a',
  });
  assert.equal(noneLive.line, line);
});

test('a source or a focus that is not a string is rejected even when its text form would pass', () => {
  const srcMsg = 'changes[0].source is not a path to an Incubation or a Session';
  const focusMsg = 'changes[0].focus is not one non-empty line';
  assert.equal(detail([{ op: 'amend-feature', name: 'a', source: [SESSION] }]), srcMsg);
  assert.equal(detail([addWith({ source: [SESSION] })]), srcMsg);
  assert.equal(detail([{ op: 'amend-feature', name: 'a', focus: ['work'] }]), focusMsg);
  assert.equal(detail([{ op: 'amend-feature', name: 'a', focus: {} }]), focusMsg);
  assert.equal(detail([addWith({ focus: ['work'] })]), focusMsg);
});

test('an op that is not a string is not a known op, even when its text form names one', () => {
  assert.equal(detail([{ op: ['drop'], name: 'a' }]), 'changes[0].op is not a known op');
  assert.equal(detail([{ op: ['move-feature'], name: 'a', position: 1 }]), 'changes[0].op is not a known op');
});

test('applyChanges needs Status: at the start of an Incubation line, not later in it', () => {
  assert.equal(isGraduated('Status: draft Status: graduated'), false);
  assert.equal(isGraduated('Status: draft, Status: graduated'), false);
  assert.equal(isGraduated('Status: graduated'), true);
});

test('an op that is an inherited Object.prototype name is not a known op, at any index', () => {
  for (const op of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '__defineGetter__']) {
    assert.equal(detail([{ op, name: 'a' }]), 'changes[0].op is not a known op');
    assert.match(
      detail([
        { op: 'drop', name: 'a' },
        { op, name: 'b' },
      ]),
      /^changes\[1\]\.op is not a known op$/,
    );
  }
});

const RELIEF = { name: 'fix', product: 'calc', route: 'defect', focus: 'z', phases: 1 };
const addRelief = (extra = {}) => ({
  op: 'add-relief',
  name: 'new',
  product: 'calc',
  route: 'change',
  focus: 'y',
  ...extra,
});
const amendRelief = (extra) => ({ op: 'amend-relief', name: 'fix', ...extra });
const reliefFacts = (reliefState, newReliefState = 'active') => ({ notDone: ['a'], reliefState, newReliefState });

test('parseChanges names relief value faults in the order name, product, route, focus, phases', () => {
  const bad = { name: 'A', product: 'B', route: 'x', focus: '' };
  assert.equal(detail([addRelief(bad)]), 'changes[0].name is not lowercase kebab-case');
  assert.equal(detail([addRelief({ ...bad, name: 'a' })]), 'changes[0].product is not a Product slug');
  assert.equal(detail([addRelief({ product: ['calc'] })]), 'changes[0].product is not a Product slug');
  assert.equal(detail([addRelief({ route: 'x', focus: '' })]), 'changes[0].route is not defect or change');
  assert.equal(detail([amendRelief({ name: 'A' })]), 'changes[0].name is not lowercase kebab-case');
  assert.equal(detail([amendRelief({ focus: '', phases: 0 })]), 'changes[0].focus is not one non-empty line');
  for (const phases of [0, 1.5, '2', null]) {
    assert.equal(detail([amendRelief({ phases })]), 'changes[0].phases is not an integer of 1 or more', String(phases));
  }
  assert.equal(detail([amendRelief({ product: 'calc' })]), 'changes[0] has extra field product');
  assert.equal(
    parses([addRelief(), amendRelief({ route: 'change' }), amendRelief({ focus: 'n' }), amendRelief({ phases: 2 })]),
    true,
  );
});

test('add-relief is refused while a Relief is open, and replaces a done one under a free name', () => {
  for (const state of ['pending', 'active']) {
    const res = applyChanges(queue(['a'], RELIEF), [addRelief({ name: 'fix' })], reliefFacts(state));
    assert.equal(res.line, `queue: relief-exists: fix is ${state}; finish or drop it first.`);
  }
  const done = (change) => applyChanges(queue(['a'], RELIEF), [change], reliefFacts('done'));
  assert.equal(done(addRelief({ name: 'fix' })).line, 'queue: duplicate-name: fix');
  assert.equal(done(addRelief({ name: 'a' })).line, 'queue: duplicate-name: a');
  assert.deepEqual(done(addRelief()).queue.relief, {
    name: 'new',
    product: 'calc',
    route: 'change',
    focus: 'y',
    phases: 1,
  });
  const twice = applyChanges(queue(['a']), [addRelief(), addRelief({ name: 'other' })], reliefFacts(null, 'pending'));
  assert.equal(twice.line, 'queue: relief-exists: new is pending; finish or drop it first.');
});

test('amend-relief raises phases by one over the value before the changes', () => {
  const run = (changes) => applyChanges(queue(['a'], RELIEF), changes, reliefFacts('done'));
  assert.deepEqual(run([amendRelief({ phases: 2 }), amendRelief({ phases: 2 })]).queue.relief, {
    ...RELIEF,
    phases: 2,
  });
  assert.equal(
    run([amendRelief({ phases: 2 }), amendRelief({ phases: 3 })]).line,
    'queue: invalid-change: changes[1].phases is not 2, one more than now',
  );
  assert.equal(
    run([amendRelief({ phases: 2 }), addRelief()]).line,
    'queue: relief-exists: fix is active; finish or drop it first.',
  );
  const added = applyChanges(queue(['a']), [addRelief({ name: 'fix' }), amendRelief({ phases: 2 })], reliefFacts(null));
  assert.equal(added.queue.relief.phases, 2);
  assert.equal(
    applyChanges(queue(['a']), [amendRelief({ phases: 2 })], reliefFacts(null)).line,
    'queue: unknown-entry: fix',
  );
});

test('removeDone removes a done Relief', () => {
  assert.deepEqual(removeDone(queue(['a'], RELIEF), ['fix']), queue(['a']));
});

test('amend-relief needs a name', () => {
  assert.equal(detail([{ op: 'amend-relief', focus: 'n' }]), 'changes[0].name is missing');
});

test('a route is defect or change, and both are accepted', () => {
  for (const route of ['defect', 'change']) {
    assert.equal(parses([addRelief({ route })]), true, route);
    assert.equal(parses([amendRelief({ route })]), true, route);
  }
});

test('amend-relief accepts phases of 1', () => {
  assert.equal(parses([amendRelief({ phases: 1 })]), true);
});

test('a refused add-relief and a refused phases amend fail with ok false', () => {
  assert.equal(applyChanges(queue(['a'], RELIEF), [addRelief()], reliefFacts('active')).ok, false);
  assert.equal(applyChanges(queue(['a'], RELIEF), [amendRelief({ phases: 3 })], reliefFacts('active')).ok, false);
});

test('amend-relief without phases succeeds', () => {
  const res = applyChanges(queue(['a'], RELIEF), [amendRelief({ focus: 'n' })], reliefFacts('active'));
  assert.deepEqual(res.queue.relief, { ...RELIEF, focus: 'n' });
});

test('one more Phase leaves a Relief that is not done in its state', () => {
  const res = applyChanges(
    queue(['a'], RELIEF),
    [amendRelief({ phases: 2 }), addRelief()],
    reliefFacts('pending', 'active'),
  );
  assert.equal(res.line, 'queue: relief-exists: fix is pending; finish or drop it first.');
});

const namedFeature = (name) => ({ op: 'add-feature', name, products: ['p'], focus: 'x' });
const namedRelief = (name) => ({ op: 'add-relief', name, product: 'p', route: 'defect', focus: 'x' });
const heldRelief = (extra = {}) => ({ name: 'r', product: 'p', route: 'defect', focus: 'old', phases: 2, ...extra });

test('applyChanges counts again for a name that the queue or main holds', () => {
  const drop = (name) => ({ op: 'drop', name });
  const here = applyChanges({ features: [f('a', { again: 2 })], relief: null }, [drop('a'), namedFeature('a')], {
    notDone: ['a'],
    mainQueue: queue(['a']),
  });
  assert.equal(here.queue.features[0].again, 3);
  assert.deepEqual(Object.keys(here.queue.features[0]), ['name', 'products', 'focus', 'again']);
  const onMain = applyChanges(queue([]), [namedFeature('a')], {
    notDone: [],
    mainQueue: { features: [f('a', { again: 4 })], relief: null },
  });
  assert.equal(onMain.queue.features[0].again, 5);
  const relief = applyChanges(queue([]), [namedRelief('r')], { notDone: [], mainQueue: queue([], heldRelief()) });
  assert.equal(relief.queue.relief.again, 1);
  assert.equal(Object.keys(relief.queue.relief).at(-1), 'again');
});

test('applyChanges writes no again for a new name, also one that the other kind holds', () => {
  const facts = { notDone: [], mainQueue: queue(['r'], heldRelief({ name: 'a' })) };
  const res = applyChanges(queue([]), [namedFeature('a'), namedRelief('r')], facts);
  assert.equal('again' in res.queue.features[0], false);
  assert.equal('again' in res.queue.relief, false);
});

test('applyChanges keeps again through amend and move', () => {
  const start = { features: [f('a', { again: 1 }), f('b')], relief: heldRelief({ again: 3 }) };
  const res = applyChanges(
    start,
    [
      { op: 'amend-feature', name: 'a', focus: 'y' },
      { op: 'move-feature', name: 'a', position: 2 },
      { op: 'amend-relief', name: 'r', phases: 3 },
    ],
    { notDone: ['a', 'b'], reliefState: 'active' },
  );
  assert.deepEqual(
    res.queue.features.map((x) => [x.name, x.again]),
    [
      ['b', undefined],
      ['a', 1],
    ],
  );
  assert.equal(res.queue.relief.again, 3);
});

test('applyChanges refuses a second Relief while main holds an open one that the queue lacks', () => {
  const add = { op: 'add-relief', name: 'other', product: 'calc', route: 'defect', focus: 'harm' };
  const otherRelief = { name: 'r', state: 'pending' };
  const stale = { name: 'old', product: 'calc', route: 'defect', focus: 'x', phases: 1 };
  for (const relief of [null, stale]) {
    const out = applyChanges({ features: [], relief }, [add], {
      notDone: [],
      reliefState: relief && 'done',
      otherRelief,
    });
    assert.deepEqual(out, { ok: false, line: 'queue: relief-exists: r is pending; finish or drop it first.' });
  }
  const free = applyChanges({ features: [], relief: stale }, [add], {
    notDone: [],
    reliefState: 'done',
    otherRelief: null,
    newReliefState: 'pending',
  });
  assert.equal(free.queue.relief.name, 'other');
});

const behindLine = (name) => `queue: relief-behind-main: ${name}: merge main into workflow/x, then rerun.`;
const behindBy = (relief) => ({ branch: 'workflow/x', relief });
const dropOf = (name) => ({ op: 'drop', name });

test('drop and amend-relief of a Relief that the branch or main holds are refused on a branch that is behind', () => {
  const facts = { notDone: ['a'], reliefState: 'active', behind: behindBy(heldRelief()) };
  for (const change of [
    dropOf('fix'),
    amendRelief({ focus: 'n' }),
    dropOf('r'),
    { op: 'amend-relief', name: 'r', focus: 'n' },
  ]) {
    const out = applyChanges(queue(['a'], RELIEF), [change], facts);
    assert.deepEqual(out, { ok: false, line: behindLine(change.name) });
  }
});

test('each condition of the behind refusal turned off lets the change through', () => {
  const facts = { notDone: ['a'], behind: behindBy(null) };
  assert.equal(applyChanges(queue(['a'], RELIEF), [dropOf('fix')], { ...facts, behind: null }).ok, true);
  const inFile = applyChanges(queue(['fix'], RELIEF), [dropOf('fix')], facts);
  assert.deepEqual(inFile.queue, { features: [], relief: RELIEF });
  const inList = applyChanges(queue([], RELIEF), [addRelief({ name: 'other' }), namedFeature('fix'), dropOf('fix')], {
    notDone: [],
    reliefState: 'done',
    newReliefState: 'pending',
    behind: behindBy(null),
  });
  assert.equal(inList.ok, true);
  assert.deepEqual(inList.queue, {
    features: [],
    relief: { name: 'other', product: 'calc', route: 'change', focus: 'y', phases: 1 },
  });
  assert.equal(applyChanges(queue(['a'], RELIEF), [dropOf('ghost')], facts).line, 'queue: unknown-entry: ghost');
  const added = applyChanges(
    queue([], RELIEF),
    [addRelief({ name: 'fix' }), amendRelief({ phases: 2 }), dropOf('fix')],
    {
      notDone: [],
      reliefState: 'done',
      newReliefState: 'pending',
      behind: behindBy(null),
    },
  );
  assert.equal(added.ok, true);
  assert.deepEqual(added.queue, { features: [], relief: null });
});

test('a second drop of a name that a Feature of the file had is an unknown entry', () => {
  const out = applyChanges(queue(['fix']), [dropOf('fix'), dropOf('fix')], {
    notDone: ['fix'],
    behind: behindBy(RELIEF),
  });
  assert.equal(out.line, 'queue: unknown-entry: fix');
});

test('with no Relief on main, or a done one, the behind refusal comes before the phases fault', () => {
  for (const relief of [null, { ...RELIEF, done: true }]) {
    const out = applyChanges(queue([], RELIEF), [amendRelief({ phases: 9 })], {
      notDone: [],
      behind: behindBy(relief),
    });
    assert.equal(out.line, behindLine('fix'));
  }
  const done = applyChanges(queue([]), [dropOf('r')], { notDone: [], behind: behindBy(heldRelief({ done: true })) });
  assert.equal(done.line, behindLine('r'));
});

test("on a branch behind main on the Relief, an add cannot take the name of main's Relief, open or done", () => {
  const addF = { op: 'add-feature', name: 'fix', products: ['calc'], focus: 'x' };
  for (const state of ['pending', 'done']) {
    const behind = behindBy({ ...RELIEF, state });
    assert.equal(applyChanges(queue(['a']), [addF], { notDone: ['a'], behind }).line, 'queue: duplicate-name: fix');
    const relief = applyChanges(queue(['a']), [addRelief({ name: 'fix' })], {
      notDone: ['a'],
      reliefState: 'done',
      behind,
    });
    assert.equal(relief.line, 'queue: duplicate-name: fix');
  }
});

test('on a behind branch, add-relief over an old copy of the same name is free when main holds no Relief', () => {
  const res = applyChanges(queue([], RELIEF), [addRelief({ name: 'fix' })], {
    notDone: [],
    reliefState: 'done',
    newReliefState: 'pending',
    behind: behindBy(null),
  });
  assert.equal(res.ok, true);
  assert.equal(res.queue.relief.name, 'fix');
  assert.equal(res.queue.relief.again, 1);
});

test('behind null with a done Relief of the same name in the file stays duplicate-name', () => {
  const res = applyChanges(queue([], RELIEF), [addRelief({ name: 'fix' })], {
    notDone: [],
    reliefState: 'done',
    newReliefState: 'pending',
    behind: null,
  });
  assert.equal(res.line, 'queue: duplicate-name: fix');
});

test('on a behind branch, adding a Relief does not free the drop of another Relief that the branch holds', () => {
  const out = applyChanges(queue([], RELIEF), [addRelief({ name: 'other' }), dropOf('fix')], {
    notDone: [],
    reliefState: 'done',
    newReliefState: 'pending',
    behind: behindBy(null),
  });
  assert.deepEqual(out, { ok: false, line: behindLine('fix') });
});

test('on a behind branch, a second drop of an added Relief that the branch holds is refused', () => {
  const out = applyChanges(queue([], RELIEF), [addRelief({ name: 'fix' }), dropOf('fix'), dropOf('fix')], {
    notDone: [],
    reliefState: 'done',
    newReliefState: 'pending',
    behind: behindBy(null),
  });
  assert.deepEqual(out, { ok: false, line: behindLine('fix') });
});

test('parseChanges accepts a focus with letters outside ASCII', () => {
  const changes = [{ op: 'amend-feature', name: 'a', focus: 'caf\u00e9 \u00fcber' }];
  assert.deepEqual(parseChanges(JSON.stringify(changes)), { ok: true, changes });
});
