#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { format, MAX_INPUT_LENGTH, minify, validate } from '../src/index.js';

const HELP = `Usage: bboy-json-toolkit <format|minify|validate> [file] [options]

Reads standard input when no file is given. Writes to standard output.

  --indent <0-10|tab>   Indentation for format (default 2)
  --allow-duplicates    Accept objects with repeated keys
  -h, --help            Show this help

Exit codes: 0 success, 1 invalid JSON, 2 usage or file error`;

/** @param {string} message @param {number} code */
function stop(message, code) {
  console.error(message);
  process.exitCode = code;
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      indent: { type: 'string', default: '2' },
      'allow-duplicates': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return console.log(HELP);
  const [command, file, ...extra] = positionals;
  if (!command || !['format', 'minify', 'validate'].includes(command) || extra.length > 0) {
    return stop(HELP, 2);
  }
  if (file && statSync(file).size > MAX_INPUT_LENGTH) return stop('File is too large', 2);
  const text = readFileSync(file ?? 0, 'utf8').replace(/^\uFEFF/, '');
  const options = { allowDuplicateKeys: values['allow-duplicates'] };
  const result = validate(text, options);
  if (!result.valid) return stop(`Invalid JSON: ${result.error}`, 1);
  if (command === 'validate') return console.log('Valid JSON');
  const indent = values.indent === 'tab' ? 'tab' : Number(values.indent);
  console.log(command === 'minify' ? minify(text, options) : format(text, { ...options, indent }));
}

try {
  main();
} catch (error) {
  stop(`Error: ${error instanceof Error ? error.message : String(error)}`, 2);
}
