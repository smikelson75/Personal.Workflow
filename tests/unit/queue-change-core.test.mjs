import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyChanges, formatQueue, isGraduated, parseChanges, removeDone } from '../../core/skills/queue/scripts/queue-change-core.mjs';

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
  const changes = [{ op: 'drop', name: 'a' }, { op: 'move-feature', name: 'b', position: 2 }];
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
  assert.equal(detail([{ op: 'add-feature', name: 'a', products: ['c', 'c'], focus: 'z' }]), 'changes[0].products[1] repeats c');
  assert.equal(detail([{ op: 'add-feature', name: 'a', products: ['c'] }]), 'changes[0] needs exactly one of source or focus');
  assert.equal(detail([{ op: 'amend-feature', name: 'a' }]), 'changes[0] changes nothing');
  assert.equal(detail([{ op: 'amend-feature', name: 'a', source: 'x' }]), 'changes[0].source is not a path to an Incubation or a Session');
  assert.equal(detail([{ op: 'amend-feature', name: 'a', focus: ' ' }]), 'changes[0].focus is not one non-empty line');
  assert.equal(detail([{ op: 'move-feature', name: 'a', position: 1.5 }]), 'changes[0].position is not an integer of 1 or more');
  assert.equal(detail([{ op: 'add-relief', name: 'a' }]), 'changes[0].op add-relief is not available yet');
});

test('applyChanges adds at a position or at the end', () => {
  const add = (name, position) => ({ op: 'add-feature', name, products: ['p'], focus: 'x', position });
  const facts = { notDone: ['a', 'b'] };
  assert.deepEqual(names(applyChanges(queue(['a', 'b']), [add('d', 2)], facts)), ['a', 'd', 'b']);
  assert.deepEqual(names(applyChanges(queue(['a', 'b']), [add('d', 9)], facts)), ['a', 'b', 'd']);
  assert.deepEqual(names(applyChanges(queue(['a', 'b']), [add('d')], facts)), ['a', 'b', 'd']);
});

test('applyChanges counts positions among Features not done', () => {
  const res = applyChanges(queue(['done', 'a', 'b']), [{ op: 'move-feature', name: 'b', position: 1 }], { notDone: ['a', 'b'] });
  assert.deepEqual(names(res), ['done', 'b', 'a']);
});

test('applyChanges amends and keeps key order', () => {
  const res = applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', source: '.workflow/sessions/s.md', products: ['x'] }], { notDone: ['a'], sources: { '.workflow/sessions/s.md': '' } });
  assert.deepEqual(Object.keys(res.queue.features[0]), ['name', 'products', 'source']);
  assert.deepEqual(res.queue.features[0].products, ['x']);
});

test('applyChanges drops a Feature and the relief', () => {
  const relief = { name: 'fix', product: 'calc', route: 'defect', focus: 'z', phases: 1 };
  const res = applyChanges(queue(['a'], relief), [{ op: 'drop', name: 'a' }, { op: 'drop', name: 'fix' }], { notDone: ['a'] });
  assert.deepEqual(res.queue, { features: [], relief: null });
});

test('applyChanges reports duplicate and unknown names and leaves the input alone', () => {
  const q = queue(['a']);
  const facts = { notDone: ['a'] };
  assert.equal(applyChanges(q, [{ op: 'add-feature', name: 'a', products: ['p'], focus: 'x' }], facts).line, 'queue: duplicate-name: a');
  assert.equal(applyChanges(q, [{ op: 'drop', name: 'a' }, { op: 'drop', name: 'a' }], facts).line, 'queue: unknown-entry: a');
  assert.deepEqual(q, queue(['a']));
});

test('formatQueue is 2-space JSON with one line feed', () => {
  assert.equal(formatQueue({ features: [], relief: null }), '{\n  "features": [],\n  "relief": null\n}\n');
});

test('isGraduated reads the first Status line', () => {
  assert.equal(isGraduated('# T\nStatus: graduated to x\n'), true);
  assert.equal(isGraduated('Status:graduated'), true);
  assert.equal(isGraduated('Status: incubating\nStatus: graduated'), false);
  assert.equal(isGraduated('# T\nnothing'), false);
});

test('applyChanges checks sources in order', () => {
  const inc = '.workflow/incubations/idea.md';
  const add = { op: 'add-feature', name: 'x', products: ['p'], source: inc };
  const run = (sources, change = add) => applyChanges(queue(['a']), [change], { notDone: ['a'], inFlight: null, sources });
  assert.equal(run({ [inc]: null }).line, `queue: source-missing: ${inc}`);
  assert.match(run({ [inc]: 'Status: incubating' }).line, /^queue: not-graduated: .*\/incubate/);
  assert.equal(run({ [inc]: 'Status: graduated' }).ok, true);
  assert.equal(run({ [inc]: null }, { op: 'amend-feature', name: 'a', source: inc }).line, `queue: source-missing: ${inc}`);
  assert.equal(run({ '.workflow/sessions/s.md': '' }, { ...add, source: '.workflow/sessions/s.md' }).ok, true);
  assert.equal(run({}, { op: 'amend-feature', name: 'zz', source: inc }).line, 'queue: unknown-entry: zz');
});

test('applyChanges keeps the Feature in flight first', () => {
  const facts = { notDone: ['a', 'b'], inFlight: 'a', sources: {} };
  const line = 'queue: feature-in-flight: a is in progress; add a Relief, or drop it first.';
  assert.equal(applyChanges(queue(['a', 'b']), [{ op: 'move-feature', name: 'b', position: 1 }], facts).line, line);
  assert.equal(applyChanges(queue(['a', 'b']), [{ op: 'add-feature', name: 'x', products: ['p'], focus: 'x', position: 1 }], facts).line, line);
  assert.equal(applyChanges(queue(['a', 'b']), [{ op: 'drop', name: 'a' }, { op: 'move-feature', name: 'b', position: 1 }], facts).ok, true);
  assert.equal(applyChanges(queue(['a', 'b']), [{ op: 'move-feature', name: 'b', position: 1 }], { ...facts, inFlight: null }).ok, true);
});

test('removeDone returns a copy without the done Features and keeps the relief', () => {
  const input = queue(['a', 'b', 'c'], { name: 'r', products: ['calc'], focus: 'x' });
  const out = removeDone(input, ['a', 'c']);
  assert.deepEqual(out.features.map((x) => x.name), ['b']);
  assert.deepEqual(out.relief, input.relief);
  assert.equal(input.features.length, 3);
  assert.deepEqual(removeDone(queue(['a']), []).features.map((x) => x.name), ['a']);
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
  assert.equal(detail([addWith({ products: ['ok', 'Bad'], focus: 'z' })]), 'changes[0].products[1] is not a Product slug');
});

test('a source path is an Incubation or a Session Markdown file, in full', () => {
  const amend = (source) => parses([{ op: 'amend-feature', name: 'a', source }]);
  for (const good of ['.workflow/incubations/ab.md', '.workflow/incubations/ab-cd.md', '.workflow/incubations/a-bc.md', '.workflow/incubations/ab-c-d.md', SESSION, '.workflow/sessions/ab.md', '.workflow/sessions/a b.md']) {
    assert.equal(amend(good), true, good);
  }
  for (const bad of [
    'x.workflow/sessions/s.md', '.workflow/sessions/s.md.bak', '.workflow/sessions/s.mdx', 'xworkflow/sessions/s.md',
    '.workflow/sessions/a/b.md', '.workflow/sessions/.md', '.workflow/incubations/.md',
    '.workflow/incubations/_a.md', '.workflow/incubations/Ab.md', '.workflow/incubations/a_.md', '.workflow/incubations/a-_b.md',
    '.workflow/incubations/a-.md', '.workflow/incubations/a--b.md', '.workflow/incubations/a/b.md',
    'y/.workflow/incubations/ab.md', '.workflow/incubations/ab.md.bak', '.workflow/incubations/ab.mdx', '.workflow/other/ab.md',
  ]) {
    assert.equal(amend(bad), false, bad);
  }
  assert.equal(detail([{ op: 'amend-feature', name: 'a', source: 5 }]), 'changes[0].source is not a path to an Incubation or a Session');
});

test('a focus is one non-empty line without control characters', () => {
  const msg = 'changes[0].focus is not one non-empty line';
  const amend = (focus) => parses([{ op: 'amend-feature', name: 'a', focus }]);
  assert.equal(amend('plain text'), true);
  assert.equal(amend('x'), true);
  for (const bad of ['', ' ', 'a\nb', 'a\rb', 'a\u0000b', 'a\u001Fb', 'a\u007Fb', 'a\u009Fb', 'a\u2028b', 'a\u2029b', 'a\tb']) {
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
  assert.equal(detail([{ op: 'amend-feature', name: 'a', products: ['p'], position: 1 }]), 'changes[0] has extra field position');
  assert.equal(detail([{ op: 'move-feature', position: 1 }]), 'changes[0].name is missing');
  assert.equal(detail([{ op: 'move-feature', name: 'a', position: 1, focus: 'z' }]), 'changes[0] has extra field focus');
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

test('a change that is not an object, an op that is not a string, and the relief ops are named', () => {
  for (const bad of [null, [], 'x', 5]) assert.equal(detail([bad]), 'changes[0] is not an object');
  assert.equal(detail([{ name: 'a' }]), 'changes[0].op is not a known op');
  assert.equal(detail([{ op: 5, name: 'a' }]), 'changes[0].op is not a known op');
  assert.equal(detail([{ op: 'add-relief', name: 'a' }]), 'changes[0].op add-relief is not available yet');
  assert.equal(detail([{ op: 'amend-relief', name: 'a' }]), 'changes[0].op amend-relief is not available yet');
});

test('parseChanges rejects JSON that is not an array', () => {
  for (const text of ['{}', '5', 'null', '"x"']) assert.equal(parseChanges(text).detail, 'not a JSON array');
});

test('applyChanges with no relief leaves the relief null and fails with ok false', () => {
  const res = applyChanges(queue(['a']), [], { notDone: ['a'] });
  assert.equal(res.ok, true);
  assert.equal(res.queue.relief, null);
  const dup = applyChanges(queue(['a']), [{ op: 'add-feature', name: 'a', products: ['p'], focus: 'x' }], { notDone: ['a'] });
  assert.equal(dup.ok, false);
  assert.equal(applyChanges(queue(['a']), [{ op: 'drop', name: 'zz' }], { notDone: ['a'] }).ok, false);
  assert.equal(applyChanges(queue(['a']), [{ op: 'move-feature', name: 'zz', position: 1 }], { notDone: ['a'] }).ok, false);
});

test('an add cannot reuse the name of the relief', () => {
  const relief = { name: 'fix', product: 'calc', route: 'defect', focus: 'z', phases: 1 };
  const res = applyChanges(queue(['a'], relief), [{ op: 'add-feature', name: 'fix', products: ['p'], focus: 'x' }], { notDone: ['a'] });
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
  const bareAmend = applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', source: SESSION }], { notDone: ['a'] });
  assert.equal(bareAmend.line, `queue: source-missing: ${SESSION}`);
});

test('isGraduated needs the line to start with Status: then graduated', () => {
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
  const noneLive = applyChanges(queue(['a']), [{ op: 'amend-feature', name: 'a', focus: 'n' }], { notDone: [], inFlight: 'a' });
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

test('isGraduated needs Status: at the start of the line, not later in it', () => {
  assert.equal(isGraduated('Status: draft Status: graduated'), false);
  assert.equal(isGraduated('Status: draft, Status: graduated'), false);
  assert.equal(isGraduated('Status: graduated'), true);
});

test('an op that is an inherited Object.prototype name is not a known op, at any index', () => {
  for (const op of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '__defineGetter__']) {
    assert.equal(detail([{ op, name: 'a' }]), 'changes[0].op is not a known op');
    assert.match(detail([{ op: 'drop', name: 'a' }, { op, name: 'b' }]), /^changes\[1\]\.op is not a known op$/);
  }
});
