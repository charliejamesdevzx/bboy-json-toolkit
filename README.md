# bboy-json-toolkit

Validate, format and minify JSON from the command line or JavaScript. Everything runs locally and there are no runtime dependencies.

Unlike `JSON.parse` followed by `JSON.stringify`, it never changes your values: large integers such as `12345678901234567890` and spellings such as `1.0` survive untouched. It also reports duplicate keys, which `JSON.parse` silently drops.

## Install

Requires Node.js 22 or later.

```bash
npm install --global github:charliejamesdevzx/bboy-json-toolkit#v1.0.0
```

## Command line

```bash
bboy-json-toolkit format data.json --indent 4
bboy-json-toolkit minify < data.json > data.min.json
bboy-json-toolkit validate data.json
```

An error points at the exact position:

```text
Invalid JSON: Duplicate key "a" at line 1, column 8
```

Exit codes are `0` for success, `1` for invalid JSON, and `2` for a usage or file error. Pass `--allow-duplicates` to accept repeated keys.

## Library

```js
import { format, minify, validate } from 'bboy-json-toolkit';

format('{"a":1}', { indent: 'tab' });
minify('{ "a": 1 }'); // '{"a":1}'
validate('[1,]'); // { valid: false, error: '…', line: 1, column: 4 }
```

## Limits and security

- Input is limited to 50 million characters and 500 nesting levels. The library accepts `maxLength` and `maxDepth` to change this.
- Only strict RFC 8259 JSON is accepted. Comments and trailing commas are errors.
- The command line refuses input that is not valid UTF-8, because decoding it would alter your values.
- Error messages can include a key name from your input, so take care when logging them.

See [SECURITY.md](SECURITY.md) to report a vulnerability and [CONTRIBUTING.md](CONTRIBUTING.md) to contribute.

## License

[MIT](LICENSE)
