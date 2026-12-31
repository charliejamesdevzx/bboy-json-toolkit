import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));

/** @param {string[]} args @param {string | Buffer} [input] */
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

test('refuses input that is not UTF-8 instead of altering it', (t) => {
  const bytes = Buffer.from('{"name":"caf\xe9"}', 'latin1');
  const directory = mkdtempSync(join(tmpdir(), 'bboy-json-cli-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'latin1.json');
  writeFileSync(file, bytes);
  for (const command of ['format', 'minify', 'validate']) {
    for (const result of [run([command], bytes), run([command, file])]) {
      assert.equal(result.status, 2, command);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /not valid UTF-8/);
    }
  }
  // A replacement character that is really in the input is ordinary text.
  assert.equal(run(['minify'], '["\uFFFD é 😀"]').stdout, '["\uFFFD é 😀"]\n');
});

test('takes only plain whole numbers or tab as the indent', () => {
  for (const indent of ['', ' ', '0x3', '1e0', '2.0', '11']) {
    const result = run(['format', '--indent', indent], '[1]');
    assert.equal(result.status, 2, JSON.stringify(indent));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Indent must be/);
  }
  assert.equal(run(['format', '--indent', '0'], '[1]').stdout, '[\n1\n]\n');
  assert.equal(run(['format', '--indent', '10'], '[1]').stdout, `[\n${' '.repeat(10)}1\n]\n`);
  assert.equal(run(['format', '--indent', 'tab'], '[1]').stdout, '[\n\t1\n]\n');
});
