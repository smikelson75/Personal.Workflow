import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeConfig } from '../../language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs';

const ARGS = ['--config', 'stryker.config.json'];

test('an absent file becomes addon then args', () => {
  assert.deepEqual(mergeConfig(null, ARGS), {
    data: { addon: 'stryker-node-esm', args: ARGS },
    changed: true,
  });
});

test('a missing addon goes first and a missing args follows addon', () => {
  const { data } = mergeConfig('{"waiverCap": 5}', ARGS);
  assert.deepEqual(Object.keys(data), ['addon', 'args', 'waiverCap']);
  const onlyArgs = mergeConfig('{"args": [], "note": 1}', ARGS).data;
  assert.deepEqual(Object.keys(onlyArgs), ['addon', 'args', 'note']);
});

test('an existing addon or args is replaced in place', () => {
  const { data, changed } = mergeConfig('{"x": 1, "args": ["a"], "addon": "none", "y": 2}', ARGS);
  assert.deepEqual(Object.keys(data), ['x', 'args', 'addon', 'y']);
  assert.deepEqual(data.args, ARGS);
  assert.equal(data.addon, 'stryker-node-esm');
  assert.equal(changed, true);
});

test('changed is false only when addon and args already hold the new values', () => {
  assert.equal(mergeConfig('{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"]}', ARGS).changed, false);
  assert.equal(mergeConfig('{"addon": "stryker-node-esm", "args": ["--config", "other.json"]}', ARGS).changed, true);
  assert.equal(mergeConfig('{"addon": "stryker-node-esm", "args": "--config"}', ARGS).changed, true);
});

test('other values are kept as JSON.parse reads them', () => {
  const { data } = mergeConfig('{"addon": "stryker-node-esm", "args": [], "waiverCap": "5", "f": {"a": [1]}}', ARGS);
  assert.equal(data.waiverCap, '5');
  assert.deepEqual(data.f, { a: [1] });
});

test('a key named __proto__ survives the merge as an own property', () => {
  const { data } = mergeConfig('{"__proto__": {"x": 1}}', ARGS);
  assert.ok(Object.prototype.hasOwnProperty.call(data, '__proto__'));
  assert.deepEqual(Object.keys(data), ['addon', 'args', '__proto__']);
});

test('invalid JSON, arrays, null, and scalars give a one-line problem', () => {
  for (const text of ['{"addon": "x",}', '[1, 2]', 'null', '"x"', '', '5']) {
    const result = mergeConfig(text, ARGS);
    assert.equal(result.data, undefined, text);
    assert.equal(typeof result.problem, 'string', text);
    assert.ok(result.problem.length > 0, text);
    assert.ok(!/[\r\n]/.test(result.problem), text);
  }
  assert.equal(mergeConfig('[1, 2]', ARGS).problem, 'not a JSON object');
});

test('changed is true when the args are not an array or differ in length', () => {
  const same = '"addon": "stryker-node-esm"';
  assert.equal(mergeConfig(`{${same}, "args": "ab"}`, ARGS).changed, true);
  assert.equal(mergeConfig(`{${same}, "args": {"length": 2}}`, ARGS).changed, true);
  assert.equal(mergeConfig(`{${same}, "args": null}`, ARGS).changed, true);
  assert.equal(mergeConfig(`{${same}, "args": ["--config"]}`, ARGS).changed, true);
  assert.equal(mergeConfig(`{${same}, "args": ["--config", "stryker.config.json", "x"]}`, ARGS).changed, true);
});

test('changed is true unless both addon and args hold the new values', () => {
  const args = '"args": ["--config", "stryker.config.json"]';
  assert.equal(mergeConfig(`{${args}}`, ARGS).changed, true);
  assert.equal(mergeConfig(`{"addon": "other", ${args}}`, ARGS).changed, true);
  assert.equal(mergeConfig('{"addon": "stryker-node-esm"}', ARGS).changed, true);
  assert.equal(mergeConfig('{}', ARGS).changed, true);
  assert.equal(mergeConfig(`{"addon": "stryker-node-esm", "x": 1, ${args}}`, ARGS).changed, false);
});

test('an existing args stays where it is and a missing args follows the addon wherever it is', () => {
  const kept = mergeConfig('{"addon": "stryker-node-esm", "x": 1, "args": []}', ARGS).data;
  assert.deepEqual(Object.keys(kept), ['addon', 'x', 'args']);
  const spread = mergeConfig('{"addon": "stryker-node-esm", "a": 1, "b": 2}', ARGS).data;
  assert.deepEqual(Object.keys(spread), ['addon', 'args', 'a', 'b']);
  const late = mergeConfig('{"x": 1, "addon": "stryker-node-esm", "y": 2}', ARGS).data;
  assert.deepEqual(Object.keys(late), ['x', 'addon', 'args', 'y']);
});

test('a multi-line parse problem collapses each line break and its spaces to one space', () => {
  const realParse = JSON.parse;
  try {
    for (const [message, joined] of [
      ['abc\ndef', 'abc def'],
      ['abc \r\n def', 'abc def'],
      ['abc  \n   def\n\n ghi', 'abc def ghi'],
    ]) {
      JSON.parse = () => {
        throw new SyntaxError(message);
      };
      const { problem } = mergeConfig('{}', ARGS);
      assert.equal(problem, joined);
    }
  } finally {
    JSON.parse = realParse;
  }
});
