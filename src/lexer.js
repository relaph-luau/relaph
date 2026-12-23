'use strict';

const KEYWORDS = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
  'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true',
  'until', 'while',
]);

const THREE = ['...', '..=', '//='];
const TWO = ['..', '==', '~=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '^=', '//', '->'];
const COMPOUND = new Set(['+=', '-=', '*=', '/=', '//=', '%=', '^=', '..=']);

function isDigit(c) { return c >= '0' && c <= '9'; }
function isHex(c) { return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'); }
function isAlpha(c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_'; }
function isAlnum(c) { return isAlpha(c) || isDigit(c); }

class Lexer {
  constructor(src) {
    this.src = src;
    this.n = src.length;
    this.i = 0;
    this.line = 1;
    this.col = 1;
  }

  error(msg, line, col) {
    const e = new SyntaxError(`${line ?? this.line}:${col ?? this.col}: ${msg}`);
    e.luaLine = line ?? this.line;
    throw e;
  }

  advance(k = 1) {
    for (let j = 0; j < k; j++) {
      if (this.src[this.i] === '\n') { this.line++; this.col = 1; } else { this.col++; }
      this.i++;
    }
  }

  longLevel(pos) {
    if (this.src[pos] !== '[') return -1;
    let j = pos + 1, level = 0;
    while (this.src[j] === '=') { level++; j++; }
    return this.src[j] === '[' ? level : -1;
  }

  skipLong(pos) {
    const level = this.longLevel(pos);
    if (level < 0) return -1;
    let j = pos + level + 2;
    const close = ']' + '='.repeat(level) + ']';
    const end = this.src.indexOf(close, j);
    if (end < 0) this.error('unfinished long string/comment', this.line, this.col);
    return end + close.length;
  }

  readLongBody(pos) {
    const level = this.longLevel(pos);
    let j = pos + level + 2;
    const close = ']' + '='.repeat(level) + ']';
    const end = this.src.indexOf(close, j);
    if (end < 0) this.error('unfinished long string', this.line, this.col);
    if (this.src[j] === '\r') { j++; if (this.src[j] === '\n') j++; }
    else if (this.src[j] === '\n') { j++; if (this.src[j] === '\r') j++; }
    const text = this.src.slice(j, end).replace(/\r\n|\n\r|\r/g, '\n');
    return { text, next: end + close.length };
  }

  skipComment(pos) {
    let j = pos + 2;
    if (this.src[j] === '[') {
      const lvl = this.longLevel(j);
      if (lvl >= 0) {
        const e = this.skipLong(j);
        return e;
      }
    }
    while (j < this.n && this.src[j] !== '\n') j++;
    return j;
  }

  readEscape(pos) {
    const c = this.src[pos];
    if (c === undefined) this.error('unfinished string');
    switch (c) {
      case 'a': return { text: '\x07', next: pos + 1 };
      case 'b': return { text: '\b', next: pos + 1 };
      case 'f': return { text: '\f', next: pos + 1 };
      case 'n': return { text: '\n', next: pos + 1 };
      case 'r': return { text: '\r', next: pos + 1 };
      case 't': return { text: '\t', next: pos + 1 };
      case 'v': return { text: '\x0b', next: pos + 1 };
      case '\\': return { text: '\\', next: pos + 1 };
      case '"': return { text: '"', next: pos + 1 };
      case "'": return { text: "'", next: pos + 1 };
      case '`': return { text: '`', next: pos + 1 };
      case '{': return { text: '{', next: pos + 1 };
      case '\n': return { text: '\n', next: pos + 1 };
      case '\r': {
        let j = pos + 1;
        if (this.src[j] === '\n') j++;
        return { text: '\n', next: j };
      }
      case 'z': {
        let j = pos + 1;
        while (j < this.n && /\s/.test(this.src[j])) j++;
        return { text: '', next: j };
      }
      case 'x': {
        const h = this.src.slice(pos + 1, pos + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(h)) this.error('invalid hex escape');
        return { text: String.fromCharCode(parseInt(h, 16)), next: pos + 3 };
      }
      case 'u': {
        if (this.src[pos + 1] !== '{') this.error('invalid unicode escape');
        const end = this.src.indexOf('}', pos + 2);
        if (end < 0) this.error('invalid unicode escape');
        const hex = this.src.slice(pos + 2, end);
        if (!/^[0-9a-fA-F]+$/.test(hex)) this.error('invalid unicode escape');
        const cp = parseInt(hex, 16);
        if (cp > 0x10ffff) this.error('unicode escape out of range');
        return { text: utf8Encode(cp), next: end + 1 };
      }
      default: {
        if (isDigit(c)) {
          let j = pos, d = '';
          while (j < this.n && d.length < 3 && isDigit(this.src[j])) { d += this.src[j]; j++; }
          const v = parseInt(d, 10);
          if (v > 255) this.error('decimal escape too large');
          return { text: String.fromCharCode(v), next: j };
        }
        this.error(`invalid escape sequence '\\${c}'`);
      }
    }
  }

  readQuotedString(quote) {
    let j = this.i + 1;
    let out = '';
    while (true) {
      if (j >= this.n) this.error('unfinished string', this.line, this.col);
      const c = this.src[j];
      if (c === quote) { j++; break; }
      if (c === '\n' || c === '\r') this.error('unfinished string', this.line, this.col);
      if (c === '\\') {
        const esc = this.readEscape(j + 1);
        out += esc.text;
        j = esc.next;
      } else {
        out += c;
        j++;
      }
    }
    const tok = { type: 'string', value: out, line: this.line, col: this.col };
    this.advance(j - this.i);
    return tok;
  }

  skipQuoted(pos) {
    const q = this.src[pos];
    let j = pos + 1;
    while (j < this.n) {
      const c = this.src[j];
      if (c === q) return j + 1;
      if (c === '\\') { j += 2; continue; }
      if (c === '\n') break;
      j++;
    }
    this.error('unfinished string');
  }

  skipBacktick(pos) {
    let j = pos + 1;
    while (j < this.n) {
      const c = this.src[j];
      if (c === '`') return j + 1;
      if (c === '\\') { j += 2; continue; }
      if (c === '{') {
        j = this.skipInterpExpr(j + 1);
        continue;
      }
      j++;
    }
    this.error('unfinished interpolated string');
  }

  skipInterpExpr(pos) {
    let j = pos, depth = 1;
    while (j < this.n) {
      const c = this.src[j];
      if (c === '"' || c === "'") { j = this.skipQuoted(j); continue; }
      if (c === '`') { j = this.skipBacktick(j); continue; }
      if (c === '[') {
        const lvl = this.longLevel(j);
        if (lvl >= 0) { j = this.skipLong(j); continue; }
      }
      if (c === '-' && this.src[j + 1] === '-') { j = this.skipComment(j); continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return j + 1; }
      j++;
    }
    this.error('unfinished interpolated string expression');
  }

  readInterp() {
    const line = this.line, col = this.col;
    let j = this.i + 1;
    const parts = [];
    const exprs = [];
    let cur = '';
    while (true) {
      if (j >= this.n) this.error('unfinished interpolated string', line, col);
      const c = this.src[j];
      if (c === '`') { j++; parts.push(cur); break; }
      if (c === '\\') {
        const esc = this.readEscape(j + 1);
        cur += esc.text;
        j = esc.next;
        continue;
      }
      if (c === '{') {
        parts.push(cur);
        cur = '';
        const start = j + 1;
        const end = this.skipInterpExpr(start);
        exprs.push(this.src.slice(start, end - 1));
        j = end;
        continue;
      }
      if (c === '\r') {
        cur += '\n';
        j++;
        if (this.src[j] === '\n') j++;
        continue;
      }
      if (c === '\n' && this.src[j + 1] === '\r') {
        cur += '\n';
        j += 2;
        continue;
      }
      cur += c;
      j++;
    }
    const tok = { type: 'interp', value: { parts, exprs }, line, col };
    this.advance(j - this.i);
    return tok;
  }

  readNumber() {
    const start = this.i;
    const src = this.src;
    const line = this.line, col = this.col;
    let j = this.i;
    const digits = (pred) => { while (j < this.n && (pred(src[j]) || src[j] === '_')) j++; };

    if (src[j] === '0' && (src[j + 1] === 'x' || src[j + 1] === 'X')) {
      j += 2;
      const intStart = j;
      digits(isHex);
      let mant = src.slice(intStart, j).replace(/_/g, '');
      let frac = '';
      if (src[j] === '.') {
        j++;
        const fStart = j;
        digits(isHex);
        frac = src.slice(fStart, j).replace(/_/g, '');
      }
      let exp = 0;
      if (src[j] === 'p' || src[j] === 'P') {
        j++;
        let sign = 1;
        if (src[j] === '+') j++; else if (src[j] === '-') { sign = -1; j++; }
        const eStart = j;
        digits(isDigit);
        exp = sign * parseInt(src.slice(eStart, j).replace(/_/g, ''), 10);
      }
      if (!mant && !frac) this.error('malformed number', line, col);
      let v = parseInt(mant || '0', 16);
      for (let k = 0; k < frac.length; k++) v += parseInt(frac[k], 16) * Math.pow(16, -(k + 1));
      v *= Math.pow(2, exp);
      this.advance(j - this.i);
      return { type: 'number', value: v, line, col };
    }
    if (src[j] === '0' && (src[j + 1] === 'b' || src[j + 1] === 'B')) {
      j += 2;
      const bStart = j;
      digits((c) => c === '0' || c === '1');
      const bits = src.slice(bStart, j).replace(/_/g, '');
      if (!bits) this.error('malformed number', line, col);
      this.advance(j - this.i);
      return { type: 'number', value: parseInt(bits, 2), line, col };
    }
    digits(isDigit);
    let text = src.slice(start, j);
    if (src[j] === '.' && src[j + 1] !== '.') {
      j++;
      digits(isDigit);
      text = src.slice(start, j);
    }
    if (src[j] === 'e' || src[j] === 'E') {
      let k = j + 1;
      if (src[k] === '+' || src[k] === '-') k++;
      if (isDigit(src[k])) {
        j = k;
        digits(isDigit);
        text = src.slice(start, j);
      }
    }
    this.advance(j - this.i);
    const v = Number(text.replace(/_/g, ''));
    if (Number.isNaN(v)) this.error('malformed number', line, col);
    return { type: 'number', value: v, line, col };
  }

  lex() {
    const tokens = [];

    if (this.src.startsWith('#!')) {
      while (this.i < this.n && this.src[this.i] !== '\n') this.advance();
    }
    while (true) {

      while (this.i < this.n) {
        const c = this.src[this.i];
        if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\v') { this.advance(); continue; }
        if (c === '-' && this.src[this.i + 1] === '-') {
          const end = this.skipComment(this.i);
          this.advance(end - this.i);
          continue;
        }
        break;
      }
      if (this.i >= this.n) { tokens.push({ type: 'eof', value: '<eof>', line: this.line, col: this.col }); break; }
      const line = this.line, col = this.col;
      const c = this.src[this.i];

      if (isAlpha(c)) {
        let j = this.i + 1;
        while (j < this.n && isAlnum(this.src[j])) j++;
        const word = this.src.slice(this.i, j);
        this.advance(j - this.i);
        if (KEYWORDS.has(word)) tokens.push({ type: 'kw', value: word, line, col });
        else tokens.push({ type: 'name', value: word, line, col });
        continue;
      }
      if (isDigit(c) || (c === '.' && isDigit(this.src[this.i + 1]))) {
        tokens.push(this.readNumber());
        continue;
      }
      if (c === '"' || c === "'") { tokens.push(this.readQuotedString(c)); continue; }
      if (c === '`') { tokens.push(this.readInterp()); continue; }
      if (c === '[') {
        const lvl = this.longLevel(this.i);
        if (lvl >= 0) {
          const { text, next } = this.readLongBody(this.i);
          const tok = { type: 'string', value: text, line, col };
          this.advance(next - this.i);
          tokens.push(tok);
          continue;
        }
      }

      const three = this.src.slice(this.i, this.i + 3);
      if (THREE.includes(three)) { this.advance(3); tokens.push({ type: 'op', value: three, line, col }); continue; }
      const two = this.src.slice(this.i, this.i + 2);
      if (TWO.includes(two)) { this.advance(2); tokens.push({ type: 'op', value: two, line, col }); continue; }
      if ('+-*/%^#<>(){}[];:,._=|&?~@'.includes(c)) {
        this.advance(1);
        tokens.push({ type: 'op', value: c, line, col });
        continue;
      }
      this.error(`unexpected character '${c}'`, line, col);
    }
    return tokens;
  }
}

function utf8Encode(cp) {
  if (cp < 0x80) return String.fromCharCode(cp);
  if (cp < 0x800) return String.fromCharCode(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
  if (cp < 0x10000) return String.fromCharCode(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  return String.fromCharCode(
    0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)
  );
}

module.exports = { Lexer, KEYWORDS, COMPOUND };
