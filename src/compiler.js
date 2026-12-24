'use strict';

class Label {
  constructor() {
    this.pos = -1;
  }
}

class Proto {
  constructor(parent) {
    this.parent = parent;
    this.code = [];
    this.consts = [];
    this.constMap = new Map();
    this.upvals = [];
    this.isVararg = false;
    this.nparams = 0;
    this.scopes = [];
    this.loopStack = [];
    this.nextReg = 0;
    this.tempTop = 0;
    this.capturedSlots = new Set();
  }

  emit(op, ...args) {
    this.code.push({ op, args });
    return this.code.length - 1;
  }

  bind(label) {
    label.pos = this.code.length;
  }

  allocLocal() {
    this.nextReg += 1;
    if (this.tempTop < this.nextReg) this.tempTop = this.nextReg;
    return this.nextReg;
  }

  allocTemp() {
    return this.allocTemps(1);
  }

  allocTemps(n) {
    const start = this.tempTop < this.nextReg ? this.nextReg : this.tempTop;
    const base = start + 1;
    this.tempTop = base + n - 1;
    return base;
  }

  freeTo(mark) {
    this.tempTop = mark;
  }

  addConst(value) {
    let key;
    if (typeof value === 'string') key = 's:' + value;
    else if (typeof value === 'number') key = 'n:' + String(value);
    else if (typeof value === 'boolean') key = 'b:' + value;
    else key = 'z:';
    if (this.constMap.has(key)) return this.constMap.get(key);
    this.consts.push(value);
    const idx = this.consts.length;
    this.constMap.set(key, idx);
    return idx;
  }
}

const BINOP = {
  '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '//': 'IDIV', '%': 'MOD', '^': 'POW',
  '..': 'CONCAT', '==': 'EQ', '~=': 'NE', '<': 'LT', '<=': 'LE', '>': 'GT', '>=': 'GE',
};

const IMMOP = {
  '+': 'ADDI', '-': 'SUBI', '*': 'MULI', '/': 'DIVI', '//': 'IDIVI', '%': 'MODI', '^': 'POWI',
  '==': 'EQI', '~=': 'NEI', '<': 'LTI', '<=': 'LEI', '>': 'GTI', '>=': 'GEI',
};

const CMP_SUB = { '<': 0, '<=': 1, '>': 2, '>=': 3, '==': 4, '~=': 5 };

function isMultiExpr(e) {
  return e && (e.type === 'Call' || e.type === 'Vararg');
}

function isIntImm(v) {
  return Number.isInteger(v) && v >= 0 && v <= 0x7fffffff && !Object.is(v, -0);
}

function isSafeDirectExpr(e) {
  switch (e.type) {
    case 'Nil': case 'True': case 'False': case 'Number': case 'String': case 'Name':
    case 'Vararg': case 'Function': case 'Call': case 'Unary': case 'Index':
      return true;
    case 'Paren':
      return isSafeDirectExpr(e.expr);
    case 'Binary':
      if (e.op === 'and' || e.op === 'or') {
        return isSafeDirectExpr(e.left) && isSafeDirectExpr(e.right);
      }
      return true;
    case 'IfExpr':
      return e.clauses.every((c) => isSafeDirectExpr(c.value)) && isSafeDirectExpr(e.elseValue);
    default:
      return false;
  }
}

class Compiler {
  constructor(options = {}) {
    this.protos = [];
    this.rng = options.rng || Math.random;
    this.junk = options.junk !== false;
    this.collecting = !!options.collecting;
    this.capturedByProto = options.capturedByProto || null;
  }

  isCell(fn, slot) {
    return fn.capturedSlots.has(slot);
  }

  emitJunk(fn) {
    const mark = fn.tempTop;
    const t1 = fn.allocTemp();
    const t2 = fn.allocTemp();
    const skip = new Label();
    const a = 1 + Math.floor(this.rng() * 200);
    fn.emit('LOADI', t1, a);
    fn.emit('LOADI', t2, a);
    fn.emit('SUB', t1, t1, t2);
    fn.emit('EQI', t1, t1, 0);
    fn.emit('JMPIFTRUE', t1, skip);
    const rounds = 1 + Math.floor(this.rng() * 4);
    const ops = ['ADD', 'SUB', 'MUL', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE'];
    for (let r = 0; r < rounds; r++) {
      fn.emit('LOADI', t1, Math.floor(this.rng() * 4096));
      fn.emit('LOADI', t2, Math.floor(this.rng() * 4096));
      fn.emit(ops[Math.floor(this.rng() * ops.length)], t1, t1, t2);
    }
    if (this.rng() < 0.5) {
      const dead = new Label();
      fn.emit('JMPIFTRUE', t1, dead);
      fn.emit('LOADI', t1, Math.floor(this.rng() * 4096));
      fn.emit('ADDI', t1, t1, Math.floor(this.rng() * 256));
      fn.bind(dead);
    }
    fn.bind(skip);
    fn.freeTo(mark);
  }

  compile(chunk) {
    const mainNode = { type: 'Function', params: [], isVararg: true, body: chunk.body };
    this.compileFunction(mainNode, null);
    return this.protos;
  }

  compileFunction(node, parent) {
    const fn = new Proto(parent);
    fn.isVararg = !!node.isVararg;
    fn.nparams = node.params.length;
    const protoIndex = this.protos.length + 1;
    if (this.capturedByProto) {
      fn.capturedSlots = new Set(this.capturedByProto[protoIndex - 1] || []);
    }
    this.protos.push(fn);
    fn.scopes = [new Map()];
    fn.loopStack = [];
    const paramSlots = [];
    for (const p of node.params) {
      const slot = fn.allocLocal();
      fn.scopes[0].set(p, slot);
      paramSlots.push(slot);
    }
    if (!this.collecting) {
      for (const slot of paramSlots) {
        if (fn.capturedSlots.has(slot)) fn.emit('BOX', slot);
      }
    }
    this.compileBlock(fn, node.body, true);
    fn.freeTo(fn.nextReg);
    fn.emit('RETURN', 0, 0);
    fn.maxLocals = fn.nextReg;
    return protoIndex;
  }

  compileBlock(fn, stmts, newScope = true) {
    if (newScope) fn.scopes.push(new Map());
    for (const s of stmts) {
      fn.freeTo(fn.nextReg);
      this.compileStmt(fn, s);
      fn.freeTo(fn.nextReg);
      if (this.junk && s.type !== 'Return' && s.type !== 'Break' && s.type !== 'Continue' && this.rng() < 0.2) {
        this.emitJunk(fn);
      }
    }
    if (newScope) fn.scopes.pop();
  }

  declareLocal(fn, name) {
    const slot = fn.allocLocal();
    fn.scopes[fn.scopes.length - 1].set(name, slot);
    return slot;
  }

  resolveVar(fn, name) {
    for (let i = fn.scopes.length - 1; i >= 0; i--) {
      if (fn.scopes[i].has(name)) return { kind: 'local', slot: fn.scopes[i].get(name) };
    }
    const existing = fn.upvals.find((u) => u.name === name);
    if (existing) return { kind: 'upval', idx: existing.index };
    if (!fn.parent) return { kind: 'global' };
    const p = this.resolveVar(fn.parent, name);
    if (p.kind === 'global') return { kind: 'global' };
    if (p.kind === 'local' && fn.parent) fn.parent.capturedSlots.add(p.slot);
    const desc = p.kind === 'local'
      ? { name, kind: 0, idx: p.slot }
      : { name, kind: 1, idx: p.idx };
    desc.index = fn.upvals.length + 1;
    fn.upvals.push(desc);
    return { kind: 'upval', idx: desc.index };
  }

  loadVarTo(fn, name, dst) {
    const r = this.resolveVar(fn, name);
    if (r.kind === 'local') {
      if (this.isCell(fn, r.slot)) fn.emit('GETCELL', dst, r.slot);
      else if (dst !== r.slot) fn.emit('MOVE', dst, r.slot);
    } else if (r.kind === 'upval') {
      fn.emit('GETUP', dst, r.idx);
    } else {
      fn.emit('GETGLOB', dst, fn.addConst(name));
    }
  }

  storeVarFrom(fn, name, src) {
    const r = this.resolveVar(fn, name);
    if (r.kind === 'local') {
      if (this.isCell(fn, r.slot)) fn.emit('SETCELL', r.slot, src);
      else fn.emit('MOVE', r.slot, src);
    } else if (r.kind === 'upval') {
      fn.emit('SETUP', r.idx, src);
    } else {
      fn.emit('SETGLOB', fn.addConst(name), src);
    }
  }

  operandReg(fn, e) {
    if (e.type === 'Name') {
      const r = this.resolveVar(fn, e.name);
      if (r.kind === 'local' && !this.isCell(fn, r.slot)) {
        return { reg: r.slot, direct: true };
      }
    }
    const mark = fn.tempTop;
    const t = fn.allocTemp();
    this.compileExpr(fn, e, t);
    return { reg: t, direct: false, mark };
  }

  compileCmpJump(fn, bin, label, whenTrue) {
    const sub = CMP_SUB[bin.op];
    const left = this.operandReg(fn, bin.left);
    if (bin.right.type === 'Number' && isIntImm(bin.right.value)) {
      fn.emit(whenTrue ? 'JMPTRUE_CMPI' : 'JMPFALSE_CMPI', sub, left.reg, bin.right.value, label);
    } else {
      const right = this.operandReg(fn, bin.right);
      fn.emit(whenTrue ? 'JMPTRUE_CMP' : 'JMPFALSE_CMP', sub, left.reg, right.reg, label);
    }
  }

  compileCondJump(fn, cond, label) {
    const mark = fn.tempTop;
    if (cond.type === 'Unary' && cond.op === 'not') {
      const arg = cond.arg;
      if (arg.type === 'Binary' && CMP_SUB[arg.op] !== undefined) {
        this.compileCmpJump(fn, arg, label, true);
        fn.freeTo(mark);
        return;
      }
      if (arg.type === 'Name') {
        const r = this.resolveVar(fn, arg.name);
        if (r.kind === 'local' && !this.isCell(fn, r.slot)) {
          fn.emit('JMPIFTRUE', r.slot, label);
          return;
        }
      }
    }
    if (cond.type === 'Name') {
      const r = this.resolveVar(fn, cond.name);
      if (r.kind === 'local' && !this.isCell(fn, r.slot)) {
        fn.emit('JMPIFFALSE', r.slot, label);
        return;
      }
    }
    if (cond.type === 'True') return;
    if (cond.type === 'False' || cond.type === 'Nil') {
      fn.emit('JMP', label);
      return;
    }
    if (cond.type === 'Binary' && CMP_SUB[cond.op] !== undefined) {
      this.compileCmpJump(fn, cond, label, false);
      fn.freeTo(mark);
      return;
    }
    const c = fn.allocTemp();
    this.compileExpr(fn, cond, c);
    fn.emit('JMPIFFALSE', c, label);
    fn.freeTo(mark);
  }

  compileStmt(fn, s) {
    switch (s.type) {
      case 'Local': {
        const n = s.names.length;
        const slots = [];
        for (let i = 0; i < n; i++) slots.push(fn.allocLocal());
        this.compileExprListTo(fn, s.values, slots[0], n);
        for (const slot of slots) {
          if (this.isCell(fn, slot)) fn.emit('NEWCELL', slot, slot);
        }
        const scope = fn.scopes[fn.scopes.length - 1];
        for (let i = 0; i < n; i++) scope.set(s.names[i], slots[i]);
        return;
      }
      case 'LocalFunction': {
        const slot = this.declareLocal(fn, s.name);
        fn.capturedSlots.add(slot);
        fn.emit('LOADNIL', slot);
        fn.emit('NEWCELL', slot, slot);
        const pi = this.compileFunction(s.func, fn);
        const mark = fn.tempTop;
        const t = fn.allocTemp();
        fn.emit('CLOSURE', t, pi);
        fn.emit('SETCELL', slot, t);
        fn.freeTo(mark);
        return;
      }
      case 'FunctionDecl': {
        this.compileAssignTargetExpr(fn, s.target, s.func);
        return;
      }
      case 'Assign': {
        this.compileAssign(fn, s.targets, s.values);
        return;
      }
      case 'CompoundAssign': {
        this.compileCompoundAssign(fn, s.target, s.op, s.value);
        return;
      }
      case 'CallStmt': {
        this.compileCall(fn, s.expr, 0, 0);
        return;
      }
      case 'Do': {
        this.compileBlock(fn, s.body, true);
        return;
      }
      case 'While': {
        const condLabel = new Label();
        const endLabel = new Label();
        fn.bind(condLabel);
        this.compileCondJump(fn, s.cond, endLabel);
        fn.loopStack.push({ breakLabel: endLabel, continueLabel: condLabel });
        this.compileBlock(fn, s.body, true);
        fn.loopStack.pop();
        fn.emit('JMP', condLabel);
        fn.bind(endLabel);
        return;
      }
      case 'Repeat': {
        const bodyLabel = new Label();
        const condLabel = new Label();
        const endLabel = new Label();
        fn.bind(bodyLabel);
        fn.loopStack.push({ breakLabel: endLabel, continueLabel: condLabel });
        fn.scopes.push(new Map());
        for (const stmt of s.body) {
          fn.freeTo(fn.nextReg);
          this.compileStmt(fn, stmt);
          fn.freeTo(fn.nextReg);
        }
        fn.loopStack.pop();
        fn.bind(condLabel);
        this.compileCondJump(fn, s.cond, bodyLabel);
        fn.scopes.pop();
        fn.bind(endLabel);
        return;
      }
      case 'If': {
        const endLabel = new Label();
        for (const clause of s.clauses) {
          const nextLabel = new Label();
          this.compileCondJump(fn, clause.cond, nextLabel);
          this.compileBlock(fn, clause.body, true);
          fn.emit('JMP', endLabel);
          fn.bind(nextLabel);
        }
        if (s.elseBody) this.compileBlock(fn, s.elseBody, true);
        fn.bind(endLabel);
        return;
      }
      case 'NumericFor': {
        const base = fn.allocLocal();
        fn.allocLocal();
        fn.allocLocal();
        fn.allocLocal();
        const varSlot = base + 3;
        const boxed = this.isCell(fn, varSlot) ? 1 : 0;
        this.compileExpr(fn, s.start, base);
        this.compileExpr(fn, s.limit, base + 1);
        if (s.step) this.compileExpr(fn, s.step, base + 2);
        else fn.emit('LOADI', base + 2, 1);
        const endLabel = new Label();
        const bodyLabel = new Label();
        const loopLabel = new Label();
        fn.emit('FORINIT', base, boxed, endLabel);
        fn.bind(bodyLabel);
        fn.scopes.push(new Map([[s.varName, varSlot]]));
        fn.loopStack.push({ breakLabel: endLabel, continueLabel: loopLabel });
        this.compileBlock(fn, s.body, true);
        fn.loopStack.pop();
        fn.scopes.pop();
        fn.bind(loopLabel);
        fn.emit('FORSTEP', base, boxed, bodyLabel);
        fn.bind(endLabel);
        return;
      }
      case 'GenericFor': {
        const base = fn.allocLocal();
        fn.allocLocal();
        fn.allocLocal();
        const varSlots = s.names.map(() => fn.allocLocal());
        const boxAll = varSlots.some((slot) => this.isCell(fn, slot));
        if (boxAll) for (const slot of varSlots) fn.capturedSlots.add(slot);
        this.compileExprListTo(fn, s.exprs, base, 3);
        const loopLabel = new Label();
        const bodyLabel = new Label();
        const endLabel = new Label();
        fn.bind(loopLabel);
        fn.emit('TFOR', base, s.names.length, boxAll ? 1 : 0, bodyLabel);
        fn.emit('JMP', endLabel);
        fn.bind(bodyLabel);
        const scope = new Map();
        s.names.forEach((name, i) => scope.set(name, varSlots[i]));
        fn.scopes.push(scope);
        fn.loopStack.push({ breakLabel: endLabel, continueLabel: loopLabel });
        this.compileBlock(fn, s.body, true);
        fn.loopStack.pop();
        fn.scopes.pop();
        fn.emit('JMP', loopLabel);
        fn.bind(endLabel);
        return;
      }
      case 'Return': {
        const vals = s.values;
        if (vals.length === 0) {
          fn.emit('RETURN', 0, 0);
          return;
        }
        if (vals.length === 1 && !isMultiExpr(vals[0]) && vals[0].type === 'Name') {
          const r = this.resolveVar(fn, vals[0].name);
          if (r.kind === 'local' && !this.isCell(fn, r.slot)) {
            fn.emit('RETURN', r.slot, 1);
            return;
          }
        }
        const mark = fn.tempTop;
        if (isMultiExpr(vals[vals.length - 1])) {
          const nf = vals.length - 1;
          const base = fn.allocTemps(nf + 1);
          for (let i = 0; i < nf; i++) this.compileExpr(fn, vals[i], base + i);
          this.compileMultiTo(fn, vals[vals.length - 1], base + nf);
          fn.emit('RETURNM', base, nf);
        } else {
          const base = fn.allocTemps(vals.length);
          this.compileExprListTo(fn, vals, base, vals.length);
          fn.emit('RETURN', base, vals.length);
        }
        fn.freeTo(mark);
        return;
      }
      case 'Break': {
        const loop = fn.loopStack[fn.loopStack.length - 1];
        if (!loop) throw new SyntaxError('break outside loop');
        fn.emit('JMP', loop.breakLabel);
        return;
      }
      case 'Continue': {
        const loop = fn.loopStack[fn.loopStack.length - 1];
        if (!loop) throw new SyntaxError('continue outside loop');
        fn.emit('JMP', loop.continueLabel);
        return;
      }
      case 'Empty':
        return;
      default:
        throw new Error(`unknown statement type: ${s.type}`);
    }
  }

  compileAssignTargetExpr(fn, target, valueExpr) {
    const mark = fn.tempTop;
    if (target.type === 'Name') {
      const r = this.resolveVar(fn, target.name);
      if (r.kind === 'local' && !this.isCell(fn, r.slot) && isSafeDirectExpr(valueExpr)) {
        this.compileExpr(fn, valueExpr, r.slot);
        return;
      }
      const t = fn.allocTemp();
      this.compileExpr(fn, valueExpr, t);
      this.storeVarFrom(fn, target.name, t);
      fn.freeTo(mark);
      return;
    }
    if (target.type !== 'Index') throw new SyntaxError('invalid assignment target');
    const base = this.operandReg(fn, target.base);
    if (target.key.type === 'String') {
      const kidx = fn.addConst(target.key.value);
      const t = fn.allocTemp();
      this.compileExpr(fn, valueExpr, t);
      fn.emit('SETFIELD', base.reg, kidx, t);
    } else {
      const key = this.operandReg(fn, target.key);
      const t = fn.allocTemp();
      this.compileExpr(fn, valueExpr, t);
      fn.emit('SETIDX', base.reg, key.reg, t);
    }
    fn.freeTo(mark);
  }

  compileAssign(fn, targets, values) {
    if (targets.length === 1) {
      const t = targets[0];
      const mark = fn.tempTop;
      if (t.type === 'Name') {
        const r = this.resolveVar(fn, t.name);
        if (r.kind === 'local' && !this.isCell(fn, r.slot) && values.length > 0 && isSafeDirectExpr(values[0])) {
          this.compileExprListTo(fn, values, r.slot, 1);
          fn.freeTo(mark);
          return;
        }
        const vt = fn.allocTemp();
        this.compileExprListTo(fn, values, vt, 1);
        this.storeVarFrom(fn, t.name, vt);
        fn.freeTo(mark);
        return;
      }
      if (t.type !== 'Index') throw new SyntaxError('invalid assignment target');
      const base = this.operandReg(fn, t.base);
      if (t.key.type === 'String') {
        const kidx = fn.addConst(t.key.value);
        const vt = fn.allocTemp();
        this.compileExprListTo(fn, values, vt, 1);
        fn.emit('SETFIELD', base.reg, kidx, vt);
      } else {
        const key = this.operandReg(fn, t.key);
        const vt = fn.allocTemp();
        this.compileExprListTo(fn, values, vt, 1);
        fn.emit('SETIDX', base.reg, key.reg, vt);
      }
      fn.freeTo(mark);
      return;
    }
    const n = targets.length;
    const mark = fn.tempTop;
    const refs = targets.map((t) => {
      if (t.type === 'Name') return { kind: 'name', name: t.name };
      if (t.type !== 'Index') throw new SyntaxError('invalid assignment target');
      const tb = fn.allocTemp();
      this.compileExpr(fn, t.base, tb);
      if (t.key.type === 'String') {
        return { kind: 'field', tb, kidx: fn.addConst(t.key.value) };
      }
      const kb = fn.allocTemp();
      this.compileExpr(fn, t.key, kb);
      return { kind: 'index', tb, kb };
    });
    const vals = fn.allocTemps(n);
    this.compileExprListTo(fn, values, vals, n);
    for (let i = 0; i < n; i++) {
      const ref = refs[i];
      const vr = vals + i;
      if (ref.kind === 'name') {
        this.storeVarFrom(fn, ref.name, vr);
      } else if (ref.kind === 'field') {
        fn.emit('SETFIELD', ref.tb, ref.kidx, vr);
      } else {
        fn.emit('SETIDX', ref.tb, ref.kb, vr);
      }
    }
    fn.freeTo(mark);
  }

  compileCompoundAssign(fn, target, op, valueExpr) {
    const bop = BINOP[op];
    const iop = IMMOP[op];
    if (!bop) throw new SyntaxError(`unsupported compound operator '${op}='`);
    const mark = fn.tempTop;
    const rhsImm = valueExpr.type === 'Number' && isIntImm(valueExpr.value) && iop ? valueExpr.value : null;
    if (target.type === 'Name') {
      const r = this.resolveVar(fn, target.name);
      if (r.kind === 'local' && !this.isCell(fn, r.slot)) {
        if (rhsImm !== null) {
          fn.emit(iop, r.slot, r.slot, rhsImm);
        } else {
          const rt = fn.allocTemp();
          this.compileExpr(fn, valueExpr, rt);
          fn.emit(bop, r.slot, r.slot, rt);
        }
        fn.freeTo(mark);
        return;
      }
      const old = fn.allocTemp();
      if (r.kind === 'local') fn.emit('GETCELL', old, r.slot);
      else if (r.kind === 'upval') fn.emit('GETUP', old, r.idx);
      else fn.emit('GETGLOB', old, fn.addConst(target.name));
      if (rhsImm !== null) {
        fn.emit(iop, old, old, rhsImm);
      } else {
        const rt = fn.allocTemp();
        this.compileExpr(fn, valueExpr, rt);
        fn.emit(bop, old, old, rt);
      }
      if (r.kind === 'local') fn.emit('SETCELL', r.slot, old);
      else if (r.kind === 'upval') fn.emit('SETUP', r.idx, old);
      else fn.emit('SETGLOB', fn.addConst(target.name), old);
      fn.freeTo(mark);
      return;
    }
    if (target.type !== 'Index') throw new SyntaxError('invalid compound assignment target');
    const base = this.operandReg(fn, target.base);
    const key = target.key.type === 'String'
      ? { kidx: fn.addConst(target.key.value) }
      : this.operandReg(fn, target.key);
    const old = fn.allocTemp();
    if (key.kidx !== undefined) fn.emit('GETFIELD', old, base.reg, key.kidx);
    else fn.emit('GETIDX', old, base.reg, key.reg);
    if (rhsImm !== null) {
      fn.emit(iop, old, old, rhsImm);
    } else {
      const rt = fn.allocTemp();
      this.compileExpr(fn, valueExpr, rt);
      fn.emit(bop, old, old, rt);
    }
    if (key.kidx !== undefined) fn.emit('SETFIELD', base.reg, key.kidx, old);
    else fn.emit('SETIDX', base.reg, key.reg, old);
    fn.freeTo(mark);
  }

  compileExprListTo(fn, exprs, destBase, want) {
    const n = exprs.length;
    if (n === 0) {
      for (let i = 0; i < want; i++) fn.emit('LOADNIL', destBase + i);
      return;
    }
    const last = exprs[n - 1];
    if (want > n - 1 && isMultiExpr(last)) {
      for (let i = 0; i < n - 1; i++) this.compileExpr(fn, exprs[i], destBase + i);
      const d = destBase + (n - 1);
      const rem = want - (n - 1);
      if (last.type === 'Call') this.compileCall(fn, last, d, rem);
      else {
        if (!fn.isVararg) throw new SyntaxError("cannot use '...' outside a vararg function");
        fn.emit('VARARGS', d, rem);
      }
      return;
    }
    const fixed = Math.min(n, want);
    for (let i = 0; i < fixed; i++) this.compileExpr(fn, exprs[i], destBase + i);
    if (n > fixed) {
      const mark = fn.tempTop;
      const scratch = fn.allocTemp();
      for (let i = fixed; i < n; i++) this.compileExpr(fn, exprs[i], scratch);
      fn.freeTo(mark);
    }
    for (let i = n; i < want; i++) fn.emit('LOADNIL', destBase + i);
  }

  compileMultiTo(fn, e, dst) {
    if (e.type === 'Call') {
      this.compileCall(fn, e, dst, 255);
      return;
    }
    if (e.type === 'Vararg') {
      if (!fn.isVararg) throw new SyntaxError("cannot use '...' outside a vararg function");
      fn.emit('VARARGM', dst);
      return;
    }
    this.compileExpr(fn, e, dst);
  }

  compileCall(fn, call, dst, nres) {
    const mark = fn.tempTop;
    const args = call.args;
    const hasMulti = args.length > 0 && isMultiExpr(args[args.length - 1]);
    const explicitFixed = hasMulti ? args.length - 1 : args.length;
    if (call.method !== null) {
      const calleeReg = fn.allocTemp();
      const totalFixed = 1 + explicitFixed;
      const argBase = fn.allocTemps(totalFixed);
      this.compileExpr(fn, call.callee, argBase);
      fn.emit('GETFIELD', calleeReg, argBase, fn.addConst(call.method));
      for (let i = 0; i < explicitFixed; i++) this.compileExpr(fn, args[i], argBase + 1 + i);
      if (hasMulti) {
        const mbase = fn.allocTemp();
        this.compileMultiTo(fn, args[args.length - 1], mbase);
        fn.emit('CALLM', dst, calleeReg, argBase, totalFixed, nres);
      } else {
        fn.emit('CALL', dst, calleeReg, argBase, totalFixed, nres);
      }
    } else {
      const calleeReg = fn.allocTemp();
      this.compileExpr(fn, call.callee, calleeReg);
      let argBase = 0;
      if (explicitFixed > 0 || hasMulti) {
        argBase = fn.allocTemps(explicitFixed);
        for (let i = 0; i < explicitFixed; i++) this.compileExpr(fn, args[i], argBase + i);
      }
      if (hasMulti) {
        if (explicitFixed === 0) argBase = fn.tempTop + 1;
        const mbase = fn.allocTemp();
        this.compileMultiTo(fn, args[args.length - 1], mbase);
        fn.emit('CALLM', dst, calleeReg, argBase, explicitFixed, nres);
      } else {
        fn.emit('CALL', dst, calleeReg, argBase, explicitFixed, nres);
      }
    }
    fn.freeTo(mark);
  }

  compileExpr(fn, e, dst) {
    switch (e.type) {
      case 'Nil': fn.emit('LOADNIL', dst); return;
      case 'True': fn.emit('LOADTRUE', dst); return;
      case 'False': fn.emit('LOADFALSE', dst); return;
      case 'Number': {
        if (isIntImm(e.value)) fn.emit('LOADI', dst, e.value);
        else fn.emit('LOADK', dst, fn.addConst(e.value));
        return;
      }
      case 'String': fn.emit('LOADK', dst, fn.addConst(e.value)); return;
      case 'Vararg': {
        if (!fn.isVararg) throw new SyntaxError("cannot use '...' outside a vararg function");
        fn.emit('VARARGS', dst, 1);
        return;
      }
      case 'Name': this.loadVarTo(fn, e.name, dst); return;
      case 'Paren': this.compileExpr(fn, e.expr, dst); return;
      case 'Function': {
        const pi = this.compileFunction(e, fn);
        fn.emit('CLOSURE', dst, pi);
        return;
      }
      case 'Table': {
        fn.emit('NEWTABLE', dst);
        let arrayIndex = 1;
        for (let i = 0; i < e.fields.length; i++) {
          const f = e.fields[i];
          const mark = fn.tempTop;
          if (f.kind === 'array') {
            if (i === e.fields.length - 1 && isMultiExpr(f.value)) {
              const base = fn.allocTemp();
              this.compileMultiTo(fn, f.value, base);
              fn.emit('SETLISTM', dst, arrayIndex, base);
            } else {
              const t = fn.allocTemp();
              this.compileExpr(fn, f.value, t);
              fn.emit('SETLIST', dst, arrayIndex, t);
            }
            arrayIndex++;
          } else if (f.kind === 'named') {
            const t = fn.allocTemp();
            this.compileExpr(fn, f.value, t);
            fn.emit('SETFIELD', dst, fn.addConst(f.key), t);
          } else {
            const kt = fn.allocTemp();
            this.compileExpr(fn, f.key, kt);
            const vt = fn.allocTemp();
            this.compileExpr(fn, f.value, vt);
            fn.emit('SETIDX', dst, kt, vt);
          }
          fn.freeTo(mark);
        }
        return;
      }
      case 'Binary': {
        const op = e.op;
        if (op === 'and' || op === 'or') {
          const end = new Label();
          this.compileExpr(fn, e.left, dst);
          fn.emit(op === 'and' ? 'JMPIFFALSE' : 'JMPIFTRUE', dst, end);
          this.compileExpr(fn, e.right, dst);
          fn.bind(end);
          return;
        }
        const bop = BINOP[op];
        if (!bop) throw new SyntaxError(`unsupported binary operator '${op}'`);
        const mark = fn.tempTop;
        const left = this.operandReg(fn, e.left);
        const iop = IMMOP[op];
        if (e.right.type === 'Number' && isIntImm(e.right.value) && iop) {
          fn.emit(iop, dst, left.reg, e.right.value);
        } else {
          const right = this.operandReg(fn, e.right);
          fn.emit(bop, dst, left.reg, right.reg);
        }
        fn.freeTo(mark);
        return;
      }
      case 'Unary': {
        const mark = fn.tempTop;
        const r = this.operandReg(fn, e.arg);
        let uop;
        if (e.op === '-') uop = 'NEG';
        else if (e.op === 'not') uop = 'NOT';
        else if (e.op === '#') uop = 'LEN';
        else throw new SyntaxError(`unsupported unary operator '${e.op}'`);
        fn.emit(uop, dst, r.reg);
        fn.freeTo(mark);
        return;
      }
      case 'Index': {
        const mark = fn.tempTop;
        const base = this.operandReg(fn, e.base);
        if (e.key.type === 'String') {
          fn.emit('GETFIELD', dst, base.reg, fn.addConst(e.key.value));
        } else {
          const key = this.operandReg(fn, e.key);
          fn.emit('GETIDX', dst, base.reg, key.reg);
        }
        fn.freeTo(mark);
        return;
      }
      case 'Call': this.compileCall(fn, e, dst, 1); return;
      case 'IfExpr': {
        const end = new Label();
        for (const clause of e.clauses) {
          const next = new Label();
          this.compileCondJump(fn, clause.cond, next);
          this.compileExpr(fn, clause.value, dst);
          fn.emit('JMP', end);
          fn.bind(next);
        }
        this.compileExpr(fn, e.elseValue, dst);
        fn.bind(end);
        return;
      }
      case 'Interp': {
        fn.emit('LOADK', dst, fn.addConst(e.parts[0]));
        for (let i = 0; i < e.exprs.length; i++) {
          const mark = fn.tempTop;
          const callee = fn.allocTemp();
          const arg = fn.allocTemp();
          fn.emit('GETGLOB', callee, fn.addConst('tostring'));
          this.compileExpr(fn, e.exprs[i], arg);
          const res = fn.allocTemp();
          fn.emit('CALL', res, callee, arg, 1, 1);
          fn.emit('CONCAT', dst, dst, res);
          if (e.parts[i + 1].length > 0) {
            const pt = fn.allocTemp();
            fn.emit('LOADK', pt, fn.addConst(e.parts[i + 1]));
            fn.emit('CONCAT', dst, dst, pt);
          }
          fn.freeTo(mark);
        }
        return;
      }
      default:
        throw new Error(`unknown expression type: ${e.type}`);
    }
  }
}

module.exports = { Compiler, Proto, Label };
