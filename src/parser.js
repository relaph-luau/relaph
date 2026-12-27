'use strict';

const { Lexer, COMPOUND } = require('./lexer');

const BINPREC = {
  or: 1,
  and: 2,
  '<': 3, '>': 3, '<=': 3, '>=': 3, '~=': 3, '==': 3,
  '..': 4,
  '+': 5, '-': 5,
  '*': 6, '/': 6, '//': 6, '%': 6,
  '^': 8,
};
const RIGHT_ASSOC = new Set(['^', '..']);

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  static fromSource(src) {
    return new Parser(new Lexer(src).lex());
  }

  peek(k = 0) {
    return this.tokens[Math.min(this.pos + k, this.tokens.length - 1)];
  }

  next() {
    return this.tokens[this.pos++];
  }

  isKw(v, k = 0) {
    const t = this.peek(k);
    return t.type === 'kw' && t.value === v;
  }

  isOp(v, k = 0) {
    const t = this.peek(k);
    return t.type === 'op' && t.value === v;
  }

  isName(v, k = 0) {
    const t = this.peek(k);
    return t.type === 'name' && (v === undefined || t.value === v);
  }

  acceptKw(v) {
    if (this.isKw(v)) { this.next(); return true; }
    return false;
  }

  acceptOp(v) {
    if (this.isOp(v)) { this.next(); return true; }
    return false;
  }

  expectKw(v) {
    if (!this.isKw(v)) this.error(`expected '${v}'`);
    return this.next();
  }

  expectOp(v) {
    if (!this.isOp(v)) this.error(`expected '${v}'`);
    return this.next();
  }

  expectName() {
    const t = this.peek();
    if (t.type !== 'name') this.error('expected identifier');
    return this.next();
  }

  error(msg, tok = this.peek()) {
    const e = new SyntaxError(`${tok.line}:${tok.col}: ${msg} (got '${tok.value}')`);
    e.luaLine = tok.line;
    throw e;
  }

  skipAngles() {
    this.expectOp('<');
    let depth = 1;
    while (depth > 0) {
      const t = this.next();
      if (t.type === 'eof') this.error('unfinished generic type', t);
      if (t.type === 'op' && t.value === '<') depth++;
      else if (t.type === 'op' && t.value === '>') depth--;
    }
  }

  skipBalanced(open, close) {
    this.expectOp(open);
    let depth = 1;
    while (depth > 0) {
      const t = this.next();
      if (t.type === 'eof') this.error(`unfinished '${open}'`, t);
      if (t.type === 'op' && t.value === open) depth++;
      else if (t.type === 'op' && t.value === close) depth--;
    }
  }

  canStartType() {
    const t = this.peek();
    if (t.type === 'name' || t.type === 'string') return true;
    if (t.type === 'kw' && (t.value === 'nil' || t.value === 'true' || t.value === 'false')) return true;
    if (t.type === 'op' && (t.value === '(' || t.value === '{' || t.value === '<' || t.value === '...')) return true;
    return false;
  }

  skipTypePrimary() {
    const t = this.peek();
    if (t.type === 'op' && (t.value === '|' || t.value === '&')) {
      this.next();
      return this.skipTypePrimary();
    }
    if (t.type === 'op' && t.value === '<') {
      this.skipAngles();
      return this.skipTypePrimary();
    }
    if (t.type === 'op' && t.value === '(') {
      this.skipBalanced('(', ')');
      if (this.acceptOp('->')) this.skipType();
      return;
    }
    if (t.type === 'op' && t.value === '{') {
      this.skipBalanced('{', '}');
      return;
    }
    if (t.type === 'string') { this.next(); return; }
    if (t.type === 'kw' && (t.value === 'nil' || t.value === 'true' || t.value === 'false')) {
      this.next();
      return;
    }
    if (t.type === 'op' && t.value === '...') {
      this.next();
      if (this.canStartType()) this.skipTypePrimary();
      return;
    }
    if (t.type === 'name') {
      if (t.value === 'typeof' && this.isOp('(', 1)) {
        this.next();
        this.skipBalanced('(', ')');
        return;
      }
      this.next();
      while (this.isOp('.')) {
        this.next();
        this.expectName();
      }
      if (this.isOp('<')) this.skipAngles();
      return;
    }
    this.error('expected type');
  }

  skipType() {
    this.skipTypePrimary();
    for (;;) {
      if (this.isOp('|') || this.isOp('&')) {
        this.next();
        this.skipTypePrimary();
        continue;
      }
      if (this.isOp('?')) { this.next(); continue; }
      break;
    }
  }

  skipOptionalType() {
    if (this.acceptOp(':')) this.skipType();
  }

  skipTypeAlias() {
    if (this.isName('export')) this.next();
    if (!this.isName('type')) this.error("expected 'type'");
    this.next();
    this.expectName();
    if (this.isOp('<')) this.skipAngles();
    this.expectOp('=');
    this.skipType();
  }

  skipTypeFunction(hasExport) {
    if (hasExport) this.next();
    this.next();
    this.expectKw('function');
    this.expectName();
    this.parseFuncBody();
  }

  skipAttributes() {
    while (this.isOp('@')) {
      this.next();
      this.expectName();
    }
  }

  parseChunk() {
    const body = this.parseBlock(new Set());
    if (this.peek().type !== 'eof') this.error('unexpected token');
    return { type: 'Chunk', body };
  }

  parseBlock(stop) {
    const body = [];
    while (true) {
      const t = this.peek();
      if (t.type === 'eof') break;
      if (t.type === 'kw' && stop.has(t.value)) break;
      if (this.acceptOp(';')) continue;
      const stmt = this.parseStatement();
      if (stmt.type !== 'Empty') body.push(stmt);
      if (stmt.type === 'Return') break;
    }
    return body;
  }

  parseStatement() {
    this.skipAttributes();
    const t = this.peek();
    if (t.type === 'kw') {
      switch (t.value) {
        case 'local': return this.parseLocal();
        case 'function': return this.parseFunctionDecl();
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'do': return this.parseDo();
        case 'repeat': return this.parseRepeat();
        case 'for': return this.parseFor();
        case 'return': return this.parseReturn();
        case 'break': this.next(); return { type: 'Break' };
        default: break;
      }
    }
    if (t.type === 'name' && t.value === 'continue') {
      const n = this.peek(1);
      const continuesAssignment =
        n.type === 'op' && (n.value === '=' || n.value === ',' || n.value === '.' || n.value === '[' ||
          n.value === ':' || n.value === '(' || COMPOUND.has(n.value));
      if (!continuesAssignment) { this.next(); return { type: 'Continue' }; }
    }

    if (t.type === 'name' && (t.value === 'type' || t.value === 'export')) {
      const a = this.peek(1), b = this.peek(2);
      const isTypeFunction =
        (t.value === 'type' && a.type === 'kw' && a.value === 'function') ||
        (t.value === 'export' && a.type === 'name' && a.value === 'type' &&
          b.type === 'kw' && b.value === 'function');
      if (isTypeFunction) { this.skipTypeFunction(t.value === 'export'); return { type: 'Empty' }; }
      const isAlias =
        (t.value === 'type' && a.type === 'name' && b.type === 'op' && (b.value === '=' || b.value === '<')) ||
        (t.value === 'export' && a.type === 'name' && a.value === 'type' && b.type === 'name');
      if (isAlias) { this.skipTypeAlias(); return { type: 'Empty' }; }
    }
    return this.parseExprStatement();
  }

  parseLocal() {
    this.expectKw('local');
    if (this.acceptKw('function')) {
      const name = this.expectName().value;
      const fn = this.parseFuncBody();
      return { type: 'LocalFunction', name, func: fn };
    }
    const names = [];
    do {
      const name = this.expectName().value;
      this.skipOptionalType();
      names.push(name);
    } while (this.acceptOp(','));
    let values = [];
    if (this.acceptOp('=')) values = this.parseExprList();
    return { type: 'Local', names, values };
  }

  parseFunctionDecl() {
    this.expectKw('function');
    const first = this.expectName().value;
    let target = { type: 'Name', name: first };
    while (this.acceptOp('.')) {
      const field = this.expectName().value;
      target = { type: 'Index', base: target, key: { type: 'String', value: field } };
    }
    let method = null;
    if (this.acceptOp(':')) {
      method = this.expectName().value;
      target = { type: 'Index', base: target, key: { type: 'String', value: method } };
    }
    const fn = this.parseFuncBody();
    if (method) fn.params.unshift('self');
    return { type: 'FunctionDecl', target, func: fn };
  }

  parseFuncBody() {
    if (this.isOp('<')) this.skipAngles();
    this.expectOp('(');
    const params = [];
    let isVararg = false;
    if (!this.isOp(')')) {
      while (true) {
        if (this.isOp('...')) {
          this.next();
          isVararg = true;
          this.skipOptionalType();
          break;
        }
        params.push(this.expectName().value);
        this.skipOptionalType();
        if (!this.acceptOp(',')) break;
      }
    }
    this.expectOp(')');
    this.skipOptionalType();
    const body = this.parseBlock(new Set(['end']));
    this.expectKw('end');
    return { type: 'Function', params, isVararg, body };
  }

  parseIf() {
    this.expectKw('if');
    const clauses = [];
    let cond = this.parseExpr();
    this.expectKw('then');
    let body = this.parseBlock(new Set(['elseif', 'else', 'end']));
    clauses.push({ cond, body });
    while (this.acceptKw('elseif')) {
      cond = this.parseExpr();
      this.expectKw('then');
      body = this.parseBlock(new Set(['elseif', 'else', 'end']));
      clauses.push({ cond, body });
    }
    let elseBody = null;
    if (this.acceptKw('else')) {
      elseBody = this.parseBlock(new Set(['end']));
    }
    this.expectKw('end');
    return { type: 'If', clauses, elseBody };
  }

  parseWhile() {
    this.expectKw('while');
    const cond = this.parseExpr();
    this.expectKw('do');
    const body = this.parseBlock(new Set(['end']));
    this.expectKw('end');
    return { type: 'While', cond, body };
  }

  parseDo() {
    this.expectKw('do');
    const body = this.parseBlock(new Set(['end']));
    this.expectKw('end');
    return { type: 'Do', body };
  }

  parseRepeat() {
    this.expectKw('repeat');
    const body = this.parseBlock(new Set(['until']));
    this.expectKw('until');
    const cond = this.parseExpr();
    return { type: 'Repeat', body, cond };
  }

  parseFor() {
    this.expectKw('for');
    const firstName = this.expectName().value;
    this.skipOptionalType();
    if (this.acceptOp('=')) {
      const start = this.parseExpr();
      this.expectOp(',');
      const limit = this.parseExpr();
      let step = null;
      if (this.acceptOp(',')) step = this.parseExpr();
      this.expectKw('do');
      const body = this.parseBlock(new Set(['end']));
      this.expectKw('end');
      return { type: 'NumericFor', varName: firstName, start, limit, step, body };
    }
    const names = [firstName];
    while (this.acceptOp(',')) {
      names.push(this.expectName().value);
      this.skipOptionalType();
    }
    this.expectKw('in');
    const exprs = this.parseExprList();
    this.expectKw('do');
    const body = this.parseBlock(new Set(['end']));
    this.expectKw('end');
    return { type: 'GenericFor', names, exprs, body };
  }

  parseReturn() {
    this.expectKw('return');
    let values = [];
    const t = this.peek();
    const isBlockEnd =
      t.type === 'eof' ||
      (t.type === 'kw' && ['end', 'else', 'elseif', 'until'].includes(t.value)) ||
      (t.type === 'op' && t.value === ';');
    if (!isBlockEnd) values = this.parseExprList();
    this.acceptOp(';');
    return { type: 'Return', values };
  }

  parseExprStatement() {
    const first = this.parseSuffixedExpr();
    if (this.isOp('=') || this.isOp(',')) {
      const targets = [first];
      while (this.acceptOp(',')) targets.push(this.parseSuffixedExpr());
      this.expectOp('=');
      const values = this.parseExprList();
      return { type: 'Assign', targets, values };
    }
    const t = this.peek();
    if (t.type === 'op' && COMPOUND.has(t.value)) {
      this.next();
      const op = t.value.slice(0, -1);
      const value = this.parseExpr();
      return { type: 'CompoundAssign', target: first, op, value };
    }
    if (first.type === 'Call') return { type: 'CallStmt', expr: first };
    this.error('syntax error: unexpected expression', this.peek());
  }

  parseExprList() {
    const list = [this.parseExpr()];
    while (this.acceptOp(',')) list.push(this.parseExpr());
    return list;
  }

  parseExpression() {
    const e = this.parseExpr();
    if (this.peek().type !== 'eof') this.error('unexpected token in expression');
    return e;
  }

  parseExpr(minPrec = 1) {
    let left = this.parseUnary();
    for (;;) {
      const t = this.peek();
      const op = (t.type === 'op' || t.type === 'kw') ? t.value : null;
      const prec = op !== null ? BINPREC[op] : undefined;
      if (prec === undefined || prec < minPrec) break;
      this.next();
      const right = this.parseExpr(RIGHT_ASSOC.has(op) ? prec : prec + 1);
      left = { type: 'Binary', op, left, right };
    }
    return left;
  }

  parseUnary() {
    const t = this.peek();
    if (t.type === 'op' && t.value === '-') {
      this.next();
      return { type: 'Unary', op: '-', arg: this.parseExpr(7) };
    }
    if (t.type === 'kw' && t.value === 'not') {
      this.next();
      return { type: 'Unary', op: 'not', arg: this.parseExpr(7) };
    }
    if (t.type === 'op' && t.value === '#') {
      this.next();
      return { type: 'Unary', op: '#', arg: this.parseExpr(7) };
    }
    if (t.type === 'op' && (t.value === '~' || t.value === '!')) {
      this.error('bitwise operators are not supported in Luau');
    }
    return this.parseSuffixedExpr();
  }

  parseSuffixedExpr() {
    let e = this.parsePrimary();
    for (;;) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '.') {
        this.next();
        const name = this.expectName().value;
        e = { type: 'Index', base: e, key: { type: 'String', value: name } };
      } else if (t.type === 'op' && t.value === '[') {
        this.next();
        const key = this.parseExpr();
        this.expectOp(']');
        e = { type: 'Index', base: e, key };
      } else if (t.type === 'op' && t.value === ':') {
        this.next();
        const method = this.expectName().value;
        const args = this.parseCallArgs();
        e = { type: 'Call', callee: e, method, args };
      } else if (
        (t.type === 'op' && (t.value === '(' || t.value === '{')) ||
        t.type === 'string'
      ) {
        const args = this.parseCallArgs();
        e = { type: 'Call', callee: e, method: null, args };
      } else {
        break;
      }
    }
    return e;
  }

  parseCallArgs() {
    const t = this.peek();
    if (t.type === 'string') {
      this.next();
      return [{ type: 'String', value: t.value }];
    }
    if (t.type === 'op' && t.value === '{') {
      return [this.parseTable()];
    }
    this.expectOp('(');
    let args = [];
    if (!this.isOp(')')) args = this.parseExprList();
    this.expectOp(')');
    return args;
  }

  parsePrimary() {
    if (this.isOp('@')) {
      this.skipAttributes();
      if (!this.isKw('function')) this.error("expected 'function' after attribute");
    }
    const t = this.peek();
    if (t.type === 'number') { this.next(); return { type: 'Number', value: t.value }; }
    if (t.type === 'string') { this.next(); return { type: 'String', value: t.value }; }
    if (t.type === 'interp') { this.next(); return this.buildInterp(t); }
    if (t.type === 'kw') {
      switch (t.value) {
        case 'nil': this.next(); return { type: 'Nil' };
        case 'true': this.next(); return { type: 'True' };
        case 'false': this.next(); return { type: 'False' };
        case 'function': this.next(); return this.parseFuncBody();
        case 'if': return this.parseIfExpr();
        default: break;
      }
    }
    if (t.type === 'name') {
      this.next();
      return { type: 'Name', name: t.value, line: t.line };
    }
    if (t.type === 'op' && t.value === '...') {
      this.next();
      return { type: 'Vararg' };
    }
    if (t.type === 'op' && t.value === '{') {
      return this.parseTable();
    }
    if (t.type === 'op' && t.value === '(') {
      this.next();
      const e = this.parseExpr();
      this.expectOp(')');
      return { type: 'Paren', expr: e };
    }
    this.error('unexpected token in expression');
  }

  buildInterp(tok) {
    const { parts, exprs } = tok.value;
    const parsed = exprs.map((src) => {
      try {
        return Parser.fromSource(src).parseExpression();
      } catch (err) {
        const e = new SyntaxError(`${tok.line}:${tok.col}: invalid interpolated expression: ${err.message}`);
        e.luaLine = tok.line;
        throw e;
      }
    });
    return { type: 'Interp', parts, exprs: parsed };
  }

  parseIfExpr() {
    this.expectKw('if');
    const clauses = [];
    let cond = this.parseExpr();
    this.expectKw('then');
    let value = this.parseExpr();
    clauses.push({ cond, value });
    while (this.acceptKw('elseif')) {
      cond = this.parseExpr();
      this.expectKw('then');
      value = this.parseExpr();
      clauses.push({ cond, value });
    }
    this.expectKw('else');
    const elseValue = this.parseExpr();
    return { type: 'IfExpr', clauses, elseValue };
  }

  parseTable() {
    this.expectOp('{');
    const fields = [];
    while (!this.isOp('}')) {
      if (this.isOp('[')) {
        this.next();
        const key = this.parseExpr();
        this.expectOp(']');
        this.expectOp('=');
        const value = this.parseExpr();
        fields.push({ kind: 'index', key, value });
      } else if (this.peek().type === 'name' && this.isOp('=', 1)) {
        const key = this.next().value;
        this.next();
        const value = this.parseExpr();
        fields.push({ kind: 'named', key, value });
      } else {
        const value = this.parseExpr();
        fields.push({ kind: 'array', value });
      }
      if (!(this.acceptOp(',') || this.acceptOp(';'))) break;
    }
    this.expectOp('}');
    return { type: 'Table', fields };
  }
}

module.exports = { Parser };
