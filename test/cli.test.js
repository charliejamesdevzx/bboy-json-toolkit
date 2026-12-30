import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));

/** @param {string[]} args @param {string} [input] */
const run = (args, input = '') =>
  spawnSync(process.execPath, [CLI, ...args], { input, encoding: 'utf8', timeout: 10_000 });

test('formats and minifies standard input', () => {
  assert.equal(run(['format', '--indent', '4'], '[1]').stdout, '[\n    1\n]\n');
  assert.equal(run(['minify'], '\uFEFF{ "a": 1 }').stdout, '{"a":1}\n');
});

test('uses distinct exit codes', () => {
  assert.equal(run(['validate'], '{}').status, 0);
  const invalid = run(['validate'], '{"a":1,"a":2}');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Duplicate key "a" at line 1, column 8/);
  assert.equal(run(['validate', '--allow-duplicates'], '{"a":1,"a":2}').status, 0);
  assert.equal(run(['explode']).status, 2);
  assert.equal(run(['format', '/no/such/file']).status, 2);
  assert.equal(run(['format', '--indent', 'x'], '1').status, 2);
});
