/** Default ceiling on input size, in characters. */
export const MAX_INPUT_LENGTH = 50_000_000;
/** Default ceiling on nesting, well below the engine's stack limit. */
export const MAX_DEPTH = 500;

/**
 * @typedef {{ maxLength?: number, maxDepth?: number, allowDuplicateKeys?: boolean }} Options
 * @typedef {{ kind: 'open' | 'close' | 'comma' | 'colon' | 'scalar', text: string }} Token
 */

/** A syntax problem, with a 1-based line and column. */
export class JsonError extends Error {
  /**
   * @param {string} reason
   * @param {string} text
   * @param {number} offset
   */
  constructor(reason, text, offset) {
    const before = text.slice(0, offset);
    const line = before.split('\n').length;
    const column = offset - before.lastIndexOf('\n');
    super(`${reason} at line ${line}, column ${column}`);
    this.name = 'JsonError';
    this.reason = reason;
    this.line = line;
    this.column = column;
    this.offset = offset;
  }
}

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const ESCAPE = /\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})/y;
const WORD = /true|false|null/y;
const SPACE = /[ \t\n\r]*/y;

/**
 * Reads a string literal with a linear scan. A single regular expression would overflow the
 * engine's stack on strings of several megabytes.
 * @param {string} text
 * @param {number} start
 * @returns {string | undefined} the literal, or undefined when it is invalid
 */
function readString(text, start) {
  if (text[start] !== '"') return undefined;
  let pos = start + 1;
  while (pos < text.length) {
    const code = text.charCodeAt(pos);
    if (code === 0x22) return text.slice(start, pos + 1);
    if (code < 0x20) return undefined;
    if (code === 0x5c) {
      ESCAPE.lastIndex = pos;
      const sequence = ESCAPE.exec(text);
      if (!sequence) return undefined;
      pos += sequence[0].length;
    } else {
      pos++;
    }
  }
  return undefined;
}

/**
 * Strictly parses RFC 8259 JSON into tokens. Values are kept as source text rather than
 * converted, so large integers and number spellings such as 1.0 are never altered.
 * @param {string} text
 * @param {Options} [options]
 * @returns {Token[]}
 */
export function tokenize(text, options = {}) {
  const {
    maxLength = MAX_INPUT_LENGTH,
    maxDepth = MAX_DEPTH,
    allowDuplicateKeys = false,
  } = options;
  if (typeof text !== 'string') throw new TypeError('Input must be a string');
  if (text.length > maxLength) throw new RangeError(`Input exceeds ${maxLength} characters`);

  /** @type {Token[]} */
  const tokens = [];
  let pos = 0;

  /** @param {RegExp} pattern */
  const match = (pattern) => {
    pattern.lastIndex = pos;
    return pattern.exec(text)?.[0];
  };
  const skip = () => {
    pos += match(SPACE)?.length ?? 0;
  };
  /** @param {string} reason @param {number} [at] @returns {never} */
  const fail = (reason, at = pos) => {
    throw new JsonError(reason, text, at);
  };
  /** @param {Token['kind']} kind @param {string} value */
  const push = (kind, value) => {
    tokens.push({ kind, text: value });
    pos += value.length;
  };

  /** @param {number} depth */
  const value = (depth) => {
    skip();
    const char = text[pos];
    if (char === undefined) fail('Unexpected end of input');
    if (char === '{' || char === '[') {
      if (depth >= maxDepth) fail(`Nesting exceeds ${maxDepth} levels`);
      container(char, depth + 1);
      return;
    }
    const scalar =
      char === '"' ? readString(text, pos) : match(/[-\d]/.test(char ?? '') ? NUMBER : WORD);
    if (scalar === undefined) {
      fail(
        char === '"'
          ? 'Invalid or unterminated string'
          : `Unexpected character ${JSON.stringify(char)}`,
      );
    }
    push('scalar', scalar ?? '');
  };

  /** @param {'{' | '['} open @param {number} depth */
  const container = (open, depth) => {
    const close = open === '{' ? '}' : ']';
    const keys = new Set();
    push('open', open);
    skip();
    if (text[pos] === close) {
      push('close', close);
      return;
    }
    for (;;) {
      skip();
      if (open === '{') {
        const raw = readString(text, pos);
        if (raw === undefined) fail('Expected a double-quoted property name');
        const key = JSON.parse(raw ?? '""');
        if (keys.has(key) && !allowDuplicateKeys) fail(`Duplicate key ${JSON.stringify(key)}`);
        keys.add(key);
        push('scalar', raw ?? '');
        skip();
        if (text[pos] !== ':') fail('Expected ":"');
        push('colon', ':');
      }
      value(depth);
      skip();
      if (text[pos] === close) {
        push('close', close);
        return;
      }
      if (text[pos] !== ',') fail(`Expected "," or "${close}"`);
      push('comma', ',');
    }
  };

  value(0);
  skip();
  if (pos < text.length) fail('Unexpected content after the JSON value');
  return tokens;
}

/**
 * @param {string} text
 * @param {Options} [options]
 * @returns {{ valid: true } | { valid: false, error: string, line?: number, column?: number }}
 */
export function validate(text, options) {
  try {
    tokenize(text, options);
    return { valid: true };
  } catch (error) {
    if (error instanceof JsonError) {
      return { valid: false, error: error.message, line: error.line, column: error.column };
    }
    if (error instanceof RangeError) return { valid: false, error: error.message };
    throw error;
  }
}

/**
 * Removes insignificant whitespace.
 * @param {string} text
 * @param {Options} [options]
 */
export function minify(text, options) {
  return tokenize(text, options)
    .map((token) => token.text)
    .join('');
}

/**
 * Pretty-prints JSON without changing any value.
 * @param {string} text
 * @param {Options & { indent?: number | 'tab' }} [options]
 */
export function format(text, options = {}) {
  const { indent = 2 } = options;
  if (indent !== 'tab' && !(Number.isInteger(indent) && indent >= 0 && indent <= 10)) {
    throw new RangeError('Indent must be "tab" or a whole number from 0 to 10');
  }
  const unit = indent === 'tab' ? '\t' : ' '.repeat(indent);
  const tokens = tokenize(text, options);
  /** @type {string[]} */
  const out = [];
  let depth = 0;
  const newline = () => out.push('\n', unit.repeat(depth));
  tokens.forEach((token, i) => {
    if (token.kind === 'close' && tokens[i - 1]?.kind !== 'open') {
      depth--;
      newline();
    } else if (token.kind === 'close') {
      depth--;
    }
    out.push(token.text);
    if (token.kind === 'colon') out.push(' ');
    if (token.kind === 'open') depth++;
    if (token.kind === 'comma' || (token.kind === 'open' && tokens[i + 1]?.kind !== 'close')) {
      newline();
    }
  });
  return out.join('');
}
