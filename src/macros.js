'use strict';

const { Parser } = require('./parser');

function isTruthy(v) {
  return v !== false && v !== null && v !== undefined;
}

function constEval(node) {
  if (!node || typeof node !== 'object') return { known: false };
  switch (node.type) {
    case 'Nil':
      return { known: true, value: null };
    case 'True':
      return { known: true, value: true };
    case 'False':
      return { known: true, value: false };
    case 'Number':
    case 'String':
      return { known: true, value: node.value };
    case 'Paren': {
      const r = constEval(node.expr);
      return r;
    }
    case 'Unary': {
      if (node.op !== 'not') return { known: false };
      const r = constEval(node.arg);
      if (!r.known) return { known: false };
      return { known: true, value: !isTruthy(r.value) };
    }
    case 'Binary': {
      const l = constEval(node.left);
      if (node.op === 'and') {
        if (!l.known) return { known: false };
        if (!isTruthy(l.value)) return { known: true, value: l.value };
        return constEval(node.right);
      }
      if (node.op === 'or') {
        if (!l.known) return { known: false };
        if (isTruthy(l.value)) return { known: true, value: l.value };
        return constEval(node.right);
      }
      const r = constEval(node.right);
      if (!l.known || !r.known) return { known: false };
      switch (node.op) {
        case '==': return { known: true, value: l.value === r.value };
        case '~=': return { known: true, value: l.value !== r.value };
        case '<': return { known: true, value: l.value < r.value };
        case '<=': return { known: true, value: l.value <= r.value };
        case '>': return { known: true, value: l.value > r.value };
        case '>=': return { known: true, value: l.value >= r.value };
        default: return { known: false };
      }
    }
    default:
      return { known: false };
  }
}

function litNode(value) {
  if (value === null) return { type: 'Nil' };
  if (value === true) return { type: 'True' };
  if (value === false) return { type: 'False' };
  if (typeof value === 'number') return { type: 'Number', value };
  if (typeof value === 'string') return { type: 'String', value };
  return { type: 'Nil' };
}

function simplifyExpr(node) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) node[i] = simplifyExpr(node[i]);
    return node;
  }
  if (node.__lock) return node;
  switch (node.type) {
    case 'Nil': case 'True': case 'False': case 'Number': case 'String': case 'Name': case 'Vararg':
      return node;
    case 'Paren': {
      node.expr = simplifyExpr(node.expr);
      const r = constEval(node.expr);
      if (r.known) return litNode(r.value);
      return node;
    }
    case 'Unary': {
      node.arg = simplifyExpr(node.arg);
      const r = constEval(node);
      if (r.known) return litNode(r.value);
      return node;
    }
    case 'Binary': {
      node.left = simplifyExpr(node.left);
      node.right = simplifyExpr(node.right);
      if (node.op === 'and') {
        const l = constEval(node.left);
        if (l.known) {
          if (!isTruthy(l.value)) return litNode(l.value);
          const r = constEval(node.right);
          if (r.known) return litNode(r.value);
          node.left = litNode(l.value);
          return node;
        }
      }
      if (node.op === 'or') {
        const l = constEval(node.left);
        if (l.known) {
          if (isTruthy(l.value)) return litNode(l.value);
          const r = constEval(node.right);
          if (r.known) return litNode(r.value);
          node.left = litNode(l.value);
          return node;
        }
      }
      const r = constEval(node);
      if (r.known) return litNode(r.value);
      return node;
    }
    case 'IfExpr': {
      for (const cl of node.clauses) {
        cl.cond = simplifyExpr(cl.cond);
        cl.value = simplifyExpr(cl.value);
      }
      node.elseValue = simplifyExpr(node.elseValue);
      for (let i = 0; i < node.clauses.length; i++) {
        const c = constEval(node.clauses[i].cond);
        if (c.known) {
          if (isTruthy(c.value)) {
            const v = node.clauses[i].value;
            if (v.type === 'Call' || v.type === 'Vararg') return node;
            return v;
          }
          continue;
        }
        return node;
      }
      if (node.elseValue.type === 'Call' || node.elseValue.type === 'Vararg') return node;
      return node.elseValue;
    }
    case 'Call':
      node.callee = simplifyExpr(node.callee);
      node.args = simplifyExpr(node.args);
      return node;
    case 'Index':
      node.base = simplifyExpr(node.base);
      node.key = simplifyExpr(node.key);
      return node;
    case 'Table':
      for (const f of node.fields) {
        if (f.kind === 'index') { f.key = simplifyExpr(f.key); f.value = simplifyExpr(f.value); }
        else if (f.kind === 'named') { f.value = simplifyExpr(f.value); }
        else f.value = simplifyExpr(f.value);
      }
      return node;
    case 'Interp':
      node.exprs = simplifyExpr(node.exprs);
      return node;
    case 'Function': {
      node.body = simplifyBlock(node.body);
      return node;
    }
    default:
      for (const key of Object.keys(node)) {
        if (key === 'type' || key === 'line' || key === '__lock' || key === '__noOutline') continue;
        const val = node[key];
        if (val && typeof val === 'object') node[key] = simplifyExpr(val);
      }
      return node;
  }
}

function simplifyStmt(stmt) {
  if (!stmt || typeof stmt !== 'object') return [stmt];
  if (stmt.__lock) return [stmt];
  switch (stmt.type) {
    case 'If': {
      const clauses = [];
      let elseBody = stmt.elseBody ? simplifyBlock(stmt.elseBody) : null;
      let resolved = false;
      for (const cl of stmt.clauses) {
        const cond = simplifyExpr(cl.cond);
        const r = constEval(cond);
        if (r.known) {
          if (isTruthy(r.value)) {
            clauses.push({ cond, body: simplifyBlock(cl.body) });
            resolved = true;
            break;
          }
          continue;
        }
        clauses.push({ cond, body: simplifyBlock(cl.body) });
      }
      if (resolved) {
        elseBody = null;
        if (clauses.length === 1) return [{ type: 'Do', body: clauses[0].body }];
      }
      if (clauses.length === 0) {
        if (elseBody) return [{ type: 'Do', body: elseBody }];
        return [];
      }
      return [{ type: 'If', clauses, elseBody }];
    }
    case 'While': {
      stmt.cond = simplifyExpr(stmt.cond);
      const r = constEval(stmt.cond);
      if (r.known && !isTruthy(r.value)) return [];
      stmt.body = simplifyBlock(stmt.body);
      return [stmt];
    }
    case 'Repeat': {
      stmt.body = simplifyBlock(stmt.body);
      stmt.cond = simplifyExpr(stmt.cond);
      return [stmt];
    }
    case 'Do':
      stmt.body = simplifyBlock(stmt.body);
      return [stmt];
    case 'Local':
      stmt.values = simplifyExpr(stmt.values);
      return [stmt];
    case 'LocalFunction':
      stmt.func = simplifyExpr(stmt.func);
      return [stmt];
    case 'FunctionDecl':
      stmt.func = simplifyExpr(stmt.func);
      return [stmt];
    case 'Assign':
      stmt.targets = simplifyExpr(stmt.targets);
      stmt.values = simplifyExpr(stmt.values);
      return [stmt];
    case 'CompoundAssign':
      stmt.value = simplifyExpr(stmt.value);
      return [stmt];
    case 'CallStmt':
      stmt.expr = simplifyExpr(stmt.expr);
      return [stmt];
    case 'Return':
      stmt.values = simplifyExpr(stmt.values);
      return [stmt];
    case 'NumericFor':
      stmt.start = simplifyExpr(stmt.start);
      stmt.limit = simplifyExpr(stmt.limit);
      if (stmt.step) stmt.step = simplifyExpr(stmt.step);
      stmt.body = simplifyBlock(stmt.body);
      return [stmt];
    case 'GenericFor':
      stmt.exprs = simplifyExpr(stmt.exprs);
      stmt.body = simplifyBlock(stmt.body);
      return [stmt];
    default:
      return [stmt];
  }
}

function simplifyBlock(body) {
  const out = [];
  for (const stmt of body || []) {
    const res = simplifyStmt(stmt);
    if (Array.isArray(res)) out.push(...res);
    else if (res) out.push(res);
  }
  return out;
}

function expandMacros(ast, source, rng) {
  const usedNames = new Set();
  function makeName(prefix) {
    for (;;) {
      const n = prefix + '_' + Math.floor(rng() * 0x100000000).toString(16).padStart(8, '0');
      if (!source.includes(n) && !usedNames.has(n)) {
        usedNames.add(n);
        return n;
      }
    }
  }
  const names = {
    tbl: makeName('_rlmt'),
    str: makeName('_rlmstr'),
    buf: makeName('_rlmbuf'),
    num: makeName('_rlmnum'),
    crash: makeName('_rlmcr'),
  };
  const entries = [];
  const used = { str: false, buf: false, num: false, crash: false };
  let count = 0;

  function addEntry(kind, value) {
    let bytes;
    if (kind === 'num') {
      bytes = Buffer.alloc(8);
      bytes.writeDoubleLE(value, 0);
    } else {
      bytes = Buffer.from(value, 'latin1');
    }
    const key = 1 + Math.floor(rng() * 255);
    const enc = [];
    for (let i = 0; i < bytes.length; i++) {
      enc.push((bytes[i] + (((i + 1) * 37 + key * 53) % 256)) % 256);
    }
    entries.push({ n: bytes.length, key, enc });
    used[kind] = true;
    return entries.length;
  }

  function unshadowed(name, scopes) {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return false;
    }
    return true;
  }

  function unwrapLiteral(node) {
    while (node && node.type === 'Paren') node = node.expr;
    return node;
  }

  function txExpr(node, scopes) {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) node[i] = txExpr(node[i], scopes);
      return node;
    }
    if (node.__lock) return node;
    switch (node.type) {
      case 'Name': {
        if (unshadowed(node.name, scopes)) {
          if (node.name === 'RPH_OBFUSCATED') {
            count++;
            return { type: 'True' };
          }
          if (node.name === 'RPH_LINE') {
            count++;
            return { type: 'Number', value: node.line || 1 };
          }
          if (node.name === 'RPH_CRASH') {
            count++;
            used.crash = true;
            return { type: 'Name', name: names.crash };
          }
        }
        return node;
      }
      case 'Call': {
        if (node.callee && node.callee.type === 'Name' && node.method === null && unshadowed(node.callee.name, scopes)) {
          const mn = node.callee.name;
          if (mn === 'RPH_OBFUSCATED') {
            count++;
            return { type: 'True' };
          }
          if (mn === 'RPH_LINE') {
            count++;
            return { type: 'Number', value: node.callee.line || 1 };
          }
          if (mn === 'RPH_CRASH') {
            count++;
            used.crash = true;
            return { type: 'Call', callee: { type: 'Name', name: names.crash }, method: null, args: [] };
          }
          if (mn === 'RPH_ENCRYPT' || mn === 'RPH_ENCBUF' || mn === 'RPH_ENCNUM') {
            const args = node.args || [];
            if (args.length !== 1) throw new Error(`${mn} expects exactly one literal argument`);
            const lit = unwrapLiteral(args[0]);
            if (mn === 'RPH_ENCNUM') {
              if (!lit || lit.type !== 'Number') throw new Error('RPH_ENCNUM expects a number literal');
              const id = addEntry('num', lit.value);
              count++;
              return { type: 'Call', callee: { type: 'Name', name: names.num }, method: null, args: [{ type: 'Number', value: id }] };
            }
            if (!lit || lit.type !== 'String') throw new Error(`${mn} expects a string literal`);
            if (mn === 'RPH_ENCRYPT') {
              const id = addEntry('str', lit.value);
              count++;
              return { type: 'Call', callee: { type: 'Name', name: names.str }, method: null, args: [{ type: 'Number', value: id }] };
            }
            const id = addEntry('buf', lit.value);
            count++;
            return { type: 'Call', callee: { type: 'Name', name: names.buf }, method: null, args: [{ type: 'Number', value: id }] };
          }
        }
        node.callee = txExpr(node.callee, scopes);
        node.args = txExpr(node.args, scopes);
        return node;
      }
      case 'Function': {
        const sc = new Set(node.params || []);
        scopes.push(sc);
        node.body = txBlock(node.body, scopes);
        scopes.pop();
        return node;
      }
      case 'Paren':
        node.expr = txExpr(node.expr, scopes);
        return node;
      case 'Unary':
        node.arg = txExpr(node.arg, scopes);
        return node;
      case 'Binary':
        node.left = txExpr(node.left, scopes);
        node.right = txExpr(node.right, scopes);
        return node;
      case 'Index':
        node.base = txExpr(node.base, scopes);
        node.key = txExpr(node.key, scopes);
        return node;
      case 'Table':
        for (const f of node.fields) {
          if (f.kind === 'index') { f.key = txExpr(f.key, scopes); f.value = txExpr(f.value, scopes); }
          else if (f.kind === 'named') { f.value = txExpr(f.value, scopes); }
          else f.value = txExpr(f.value, scopes);
        }
        return node;
      case 'IfExpr':
        for (const cl of node.clauses) {
          cl.cond = txExpr(cl.cond, scopes);
          cl.value = txExpr(cl.value, scopes);
        }
        node.elseValue = txExpr(node.elseValue, scopes);
        return node;
      case 'Interp':
        node.exprs = txExpr(node.exprs, scopes);
        return node;
      default:
        return node;
    }
  }

  function txTarget(node, scopes) {
    if (!node || typeof node !== 'object') return node;
    if (node.type === 'Name') return node;
    if (node.type === 'Index') {
      node.base = txExpr(node.base, scopes);
      node.key = txExpr(node.key, scopes);
      return node;
    }
    return node;
  }

  function txStmt(stmt, scopes) {
    if (!stmt || typeof stmt !== 'object') return stmt;
    if (stmt.__lock) return stmt;
    switch (stmt.type) {
      case 'Local':
        stmt.values = txExpr(stmt.values, scopes);
        for (const n of stmt.names) scopes[scopes.length - 1].add(n);
        return stmt;
      case 'LocalFunction':
        scopes[scopes.length - 1].add(stmt.name);
        stmt.func = txExpr(stmt.func, scopes);
        return stmt;
      case 'FunctionDecl':
        stmt.func = txExpr(stmt.func, scopes);
        return stmt;
      case 'Assign':
        stmt.targets = stmt.targets.map((t) => txTarget(t, scopes));
        stmt.values = txExpr(stmt.values, scopes);
        return stmt;
      case 'CompoundAssign':
        stmt.target = txTarget(stmt.target, scopes);
        stmt.value = txExpr(stmt.value, scopes);
        return stmt;
      case 'CallStmt':
        stmt.expr = txExpr(stmt.expr, scopes);
        return stmt;
      case 'Do': {
        scopes.push(new Set());
        stmt.body = txBlock(stmt.body, scopes);
        scopes.pop();
        return stmt;
      }
      case 'While':
        stmt.cond = txExpr(stmt.cond, scopes);
        scopes.push(new Set());
        stmt.body = txBlock(stmt.body, scopes);
        scopes.pop();
        return stmt;
      case 'Repeat': {
        scopes.push(new Set());
        stmt.body = txBlock(stmt.body, scopes);
        stmt.cond = txExpr(stmt.cond, scopes);
        scopes.pop();
        return stmt;
      }
      case 'If': {
        for (const cl of stmt.clauses) {
          cl.cond = txExpr(cl.cond, scopes);
          scopes.push(new Set());
          cl.body = txBlock(cl.body, scopes);
          scopes.pop();
        }
        if (stmt.elseBody) {
          scopes.push(new Set());
          stmt.elseBody = txBlock(stmt.elseBody, scopes);
          scopes.pop();
        }
        return stmt;
      }
      case 'NumericFor':
        stmt.start = txExpr(stmt.start, scopes);
        stmt.limit = txExpr(stmt.limit, scopes);
        if (stmt.step) stmt.step = txExpr(stmt.step, scopes);
        scopes.push(new Set([stmt.varName]));
        stmt.body = txBlock(stmt.body, scopes);
        scopes.pop();
        return stmt;
      case 'GenericFor':
        stmt.exprs = txExpr(stmt.exprs, scopes);
        scopes.push(new Set(stmt.names || []));
        stmt.body = txBlock(stmt.body, scopes);
        scopes.pop();
        return stmt;
      case 'Return':
        stmt.values = txExpr(stmt.values, scopes);
        return stmt;
      default:
        return stmt;
    }
  }

  function txBlock(body, scopes) {
    const out = [];
    for (const stmt of body || []) {
      const res = txStmt(stmt, scopes);
      if (Array.isArray(res)) out.push(...res);
      else if (res) out.push(res);
    }
    return out;
  }

  const rootScopes = [new Set()];
  ast.body = txBlock(ast.body, rootScopes);
  ast.body = simplifyBlock(ast.body);

  if (entries.length > 0 || used.crash) {
    const lines = [];
    if (entries.length > 0) {
      const rows = entries.map((e) => '{' + e.n + ',' + e.key + (e.enc.length ? ',' + e.enc.join(',') : '') + '}');
      lines.push(`local ${names.tbl} = {` + rows.join(',') + '}');
      if (used.str) {
        lines.push(
          `local function ${names.str}(id)`,
          `  local e = ${names.tbl}[id]`,
          '  local n = e[1]',
          '  local k = e[2]',
          '  local b = buffer.create(n)',
          '  for i = 1, n do',
          '    buffer.writeu8(b, i - 1, (e[i + 2] - ((i * 37 + k * 53) % 256)) % 256)',
          '  end',
          '  return buffer.tostring(b)',
          'end'
        );
      }
      if (used.buf) {
        lines.push(
          `local function ${names.buf}(id)`,
          `  local e = ${names.tbl}[id]`,
          '  local n = e[1]',
          '  local k = e[2]',
          '  local b = buffer.create(n)',
          '  for i = 1, n do',
          '    buffer.writeu8(b, i - 1, (e[i + 2] - ((i * 37 + k * 53) % 256)) % 256)',
          '  end',
          '  return b',
          'end'
        );
      }
      if (used.num) {
        lines.push(
          `local function ${names.num}(id)`,
          `  local e = ${names.tbl}[id]`,
          '  local k = e[2]',
          '  local b = buffer.create(8)',
          '  for i = 1, 8 do',
          '    buffer.writeu8(b, i - 1, (e[i + 2] - ((i * 37 + k * 53) % 256)) % 256)',
          '  end',
          '  return buffer.readf64(b, 0)',
          'end'
        );
      }
    }
    if (used.crash) {
      lines.push(`local function ${names.crash}()`, '  while true do end', 'end');
    }
    if (lines.length > 0) {
      const pre = Parser.fromSource(lines.join('\n') + '\n').parseChunk().body;
      for (const n of pre) n.__lock = true;
      ast.body = pre.concat(ast.body);
    }
  }
  return { ast, count };
}

module.exports = { expandMacros };
