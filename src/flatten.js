'use strict';

const { Label } = require('./compiler');

const JUMP_INFO = {
  JMP: { targetArg: 0, kind: 'jmp' },
  JMPIFFALSE: { targetArg: 1, kind: 'condFalseReg' },
  JMPIFTRUE: { targetArg: 1, kind: 'condTrueReg' },
  JMPFALSE_CMP: { targetArg: 3, kind: 'cmpFalseReg' },
  JMPFALSE_CMPI: { targetArg: 3, kind: 'cmpFalseImm' },
  JMPTRUE_CMP: { targetArg: 3, kind: 'cmpTrueReg' },
  JMPTRUE_CMPI: { targetArg: 3, kind: 'cmpTrueImm' },
  FORINIT: { targetArg: 2, kind: 'forInit' },
  FORSTEP: { targetArg: 2, kind: 'forStep' },
  TFOR: { targetArg: 3, kind: 'tfor' },
};

const RET_OPS = new Set(['RETURN', 'RETURNM']);

function flattenProto(proto, rng) {
  const code = proto.code;
  const n = code.length;
  if (n === 0) return;

  for (let i = 0; i < n; i++) {
    for (const a of code[i].args) {
      if (a instanceof Label && (a.pos < 0 || a.pos >= n)) {
        throw new Error(`flatten: label out of range in ${code[i].op}`);
      }
    }
  }

  const leaderSet = new Set([0]);
  for (let i = 0; i < n; i++) {
    const inst = code[i];
    const info = JUMP_INFO[inst.op];
    if (info) {
      const lbl = inst.args[info.targetArg];
      if (!(lbl instanceof Label)) throw new Error(`flatten: expected label in ${inst.op}`);
      leaderSet.add(lbl.pos);
    }
    if (info || RET_OPS.has(inst.op)) {
      if (i + 1 < n) leaderSet.add(i + 1);
    }
  }
  const leaders = [...leaderSet].sort((a, b) => a - b);
  const blocks = [];
  for (let bi = 0; bi < leaders.length; bi++) {
    const start = leaders[bi];
    const end = bi + 1 < leaders.length ? leaders[bi + 1] : n;
    blocks.push({ start, insts: code.slice(start, end) });
  }
  const blockOfInst = new Map();
  blocks.forEach((b, bi) => {
    for (let i = b.start; i < b.start + b.insts.length; i++) blockOfInst.set(i, bi);
  });

  const stateIds = blocks.map((_, i) => i + 1);
  for (let i = stateIds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [stateIds[i], stateIds[j]] = [stateIds[j], stateIds[i]];
  }

  const fallthroughOf = (bi) => {
    const lastIdx = blocks[bi].start + blocks[bi].insts.length - 1;
    return blockOfInst.has(lastIdx + 1) ? blockOfInst.get(lastIdx + 1) : -1;
  };

  const transformed = blocks.map((b, bi) => {
    const out = [];
    const insts = b.insts;
    for (let k = 0; k < insts.length; k++) {
      const inst = insts[k];
      const isLast = k === insts.length - 1;
      const info = JUMP_INFO[inst.op];
      if (!isLast) {
        if (info || RET_OPS.has(inst.op)) throw new Error(`flatten: ${inst.op} not at block end`);
        out.push({ op: inst.op, args: inst.args.slice() });
        continue;
      }
      if (RET_OPS.has(inst.op)) {
        out.push({ op: inst.op, args: inst.args.slice() });
        continue;
      }
      const fb = fallthroughOf(bi);
      if (info) {
        const tgtLabel = inst.args[info.targetArg];
        const tb = blockOfInst.get(tgtLabel.pos);
        if (tb === undefined) throw new Error('flatten: jump target is not a block start');
        const ts = stateIds[tb];
        const fs = fb >= 0 ? stateIds[fb] : null;
        const baseArgs = [...inst.args.slice(0, info.targetArg), ...inst.args.slice(info.targetArg + 1)];
        switch (info.kind) {
          case 'jmp':
            out.push({ op: 'SET_STATE', args: [ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'condFalseReg':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'BRANCH_IF_FALSE', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'condTrueReg':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'BRANCH_IF_TRUE', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'cmpFalseReg':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'BRANCH_IF_FALSE_CMP', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'cmpFalseImm':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'BRANCH_IF_FALSE_CMPI', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'cmpTrueReg':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'BRANCH_IF_TRUE_CMP', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'cmpTrueImm':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'BRANCH_IF_TRUE_CMPI', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'forInit':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'FORINIT_S', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'forStep':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'FORSTEP_S', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          case 'tfor':
            out.push({ op: 'SET_STATE', args: [fs] }, { op: 'TFOR_S', args: [...baseArgs, ts] }, { op: 'BRANCH', args: [] });
            break;
          default:
            throw new Error(`flatten: unknown jump kind ${info.kind}`);
        }
        continue;
      }
      out.push({ op: inst.op, args: inst.args.slice() });
      if (fb < 0) out.push({ op: 'RETURN', args: [0, 0] });
      else out.push({ op: 'SET_STATE', args: [stateIds[fb]] }, { op: 'BRANCH', args: [] });
    }
    return out;
  });

  const order = blocks.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const newCode = [];
  const startLabels = new Array(blocks.length);
  for (const bi of order) {
    startLabels[bi] = new Label();
    startLabels[bi].pos = newCode.length;
    for (const inst of transformed[bi]) newCode.push(inst);
  }

  proto.code = newCode;
  proto.flat = true;
  proto.entryState = stateIds[0];
  proto.btab = stateIds.map((id, bi) => ({ state: id, label: startLabels[bi] }));
}

module.exports = { flattenProto };
