import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, JsonError, minify, tokenize, validate } from '../src/index.js';

const SAMPLES = [
  '{"a":[1,2,{"b":null}],"c":{},"d":[]}',
  '[]',
  '"text"',
  '-0.5e+10',
  ' { "x" : true } ',
  '["\\u00e9\\n\\"", "é😀"]',
];

test('format matches JSON.stringify for ordinary documents', () => {
  for (const text of SAMPLES.filter(
    (sample) => !sample.includes('e+') && !sample.includes('\\u'),
  )) {
    for (const indent of [2, 4]) {
      assert.equal(format(text, { indent }), JSON.stringify(JSON.parse(text), null, indent));
    }
  }
  assert.equal(format('[1]', { indent: 'tab' }), '[\n\t1\n]');
});

test('format and minify preserve meaning and are stable', () => {
  for (const text of SAMPLES) {
    assert.deepEqual(JSON.parse(format(text)), JSON.parse(text));
    assert.equal(minify(format(text)), minify(text));
  }
});

test('numbers keep their exact source text', () => {
  assert.equal(minify('[12345678901234567890, 1.0, 1E5]'), '[12345678901234567890,1.0,1E5]');
});

test('accepts and rejects the same input as JSON.parse', () => {
  const invalid = ['', '{', '[1,]', '{"a":1,}', "{'a':1}", '{a:1}', '01', '1.', '+1', 'NaN', '1 2'];
  invalid.push(
    '"\t"',
    '"\\x"',
    '"\\u12"',
    '"open',
    '[1 2]',
    '{"a" 1}',
    'tru',
    '\u00a01',
    '-',
    '.5',
  );
  for (const text of invalid) {
    assert.throws(() => JSON.parse(text), `JSON.parse accepted ${text}`);
    assert.equal(validate(text).valid, false, `accepted ${text}`);
  }
  for (const text of SAMPLES) assert.deepEqual(validate(text), { valid: true });
});

test('reports line and column', () => {
  const result = validate('{\n  "a": 1,\n  "b": oops\n}');
  assert.ok(!result.valid);
  assert.equal(result.line, 3);
  assert.equal(result.column, 8);
});

test('detects duplicate keys, including escaped spellings', () => {
  assert.throws(() => tokenize('{"a":1,"\\u0061":2}'), JsonError);
  assert.equal(validate('{"a":1,"a":2}', { allowDuplicateKeys: true }).valid, true);
  assert.equal(validate('[{"a":1},{"a":2}]').valid, true);
});

test('__proto__ is ordinary data and does not pollute prototypes', () => {
  const text = '{"__proto__":{"polluted":true}}';
  assert.equal(minify(text), text);
  assert.equal(/** @type {any} */ ({}).polluted, undefined);
});

test('enforces depth and size limits', () => {
  assert.equal(validate('['.repeat(500) + ']'.repeat(500)).valid, true);
  assert.equal(validate('['.repeat(501) + ']'.repeat(501)).valid, false);
  assert.equal(validate('['.repeat(1_000_000)).valid, false);
  assert.equal(validate('[1,2,3]', { maxLength: 3 }).valid, false);
  assert.throws(() => format('1', { indent: 99 }), RangeError);
});

test('handles very long strings', () => {
  const text = JSON.stringify('x\\"'.repeat(3_000_000));
  assert.equal(minify(text).length, text.length);
});
