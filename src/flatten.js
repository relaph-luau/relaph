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

function flattenProto(proto, rng, nest) {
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

  const usedState = new Set();
  const newState = () => {
    let id;
    do {
      id = 1 + Math.floor(rng() * 0x3fffffff);
    } while (usedState.has(id));
    usedState.add(id);
    return id;
  };
  const stateIds = blocks.map(() => newState());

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

  const finalBlocks = blocks.map((b, bi) => ({ state: stateIds[bi], insts: transformed[bi] }));
  const redirect = (insts, from, to) => {
    for (const inst of insts) {
      const a = inst.args;
      switch (inst.op) {
        case 'SET_STATE':
          if (a[0] === from) a[0] = to;
          break;
        case 'BRANCH_IF_FALSE':
        case 'BRANCH_IF_TRUE':
          if (a[1] === from) a[1] = to;
          break;
        case 'FORINIT_S':
        case 'FORSTEP_S':
        case 'TFOR_S':
          if (a[a.length - 1] === from) a[a.length - 1] = to;
          break;
        case 'BRANCH_IF_FALSE_CMP':
        case 'BRANCH_IF_FALSE_CMPI':
        case 'BRANCH_IF_TRUE_CMP':
        case 'BRANCH_IF_TRUE_CMPI':
          if (a[3] === from) a[3] = to;
          break;
        default:
          break;
      }
    }
  };
  const trampCount = Math.min(blocks.length, 1 + Math.floor(rng() * Math.max(1, Math.floor(blocks.length / 3))));
  const usedTramp = new Set();
  for (let i = 0; i < trampCount; i++) {
    const bi = Math.floor(rng() * blocks.length);
    const sid = stateIds[bi];
    if (usedTramp.has(sid)) continue;
    usedTramp.add(sid);
    const layers = Math.max(0, nest === undefined ? 1 : nest);
    if (layers === 0) continue;
    const chain = [];
    for (let j = 0; j < layers; j++) chain.push(newState());
    for (const blk of finalBlocks) redirect(blk.insts, sid, chain[0]);
    for (let j = 0; j < chain.length; j++) {
      const next = j + 1 < chain.length ? chain[j + 1] : sid;
      finalBlocks.push({ state: chain[j], insts: [{ op: 'SET_STATE', args: [next] }, { op: 'BRANCH', args: [] }] });
    }
  }
  const decoyCount = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < decoyCount; i++) {
    const d = newState();
    const r1 = 1 + Math.floor(rng() * 16);
    const r2 = 1 + Math.floor(rng() * 16);
    const a = Math.floor(rng() * 4096);
    const b = Math.floor(rng() * 4096);
    const target = stateIds[Math.floor(rng() * stateIds.length)];
    finalBlocks.push({
      state: d,
      insts: [
        { op: 'LOADI', args: [r1, a] },
        { op: 'LOADI', args: [r2, b] },
        { op: 'ADD', args: [r1, r1, r2] },
        { op: 'SET_STATE', args: [target] },
        { op: 'BRANCH', args: [] },
      ],
    });
  }
  const order = finalBlocks.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let stateKey;
  do {
    stateKey = 1 + Math.floor(rng() * 0x3ffffffe);
  } while (usedState.has(stateKey));
  const encState = (v) => (v ^ stateKey) >>> 0;
  for (const blk of finalBlocks) {
    for (const inst of blk.insts) {
      const a = inst.args;
      switch (inst.op) {
        case 'SET_STATE':
          a[0] = encState(a[0]);
          break;
        case 'BRANCH_IF_FALSE':
        case 'BRANCH_IF_TRUE':
          a[1] = encState(a[1]);
          break;
        case 'BRANCH_IF_FALSE_CMP':
        case 'BRANCH_IF_FALSE_CMPI':
        case 'BRANCH_IF_TRUE_CMP':
        case 'BRANCH_IF_TRUE_CMPI':
          a[3] = encState(a[3]);
          break;
        case 'FORINIT_S':
        case 'FORSTEP_S':
        case 'TFOR_S':
          a[a.length - 1] = encState(a[a.length - 1]);
          break;
        default:
          break;
      }
    }
  }
  const newCode = [];
  const startLabels = new Array(finalBlocks.length);
  for (const bi of order) {
    startLabels[bi] = new Label();
    startLabels[bi].pos = newCode.length;
    for (const inst of finalBlocks[bi].insts) newCode.push(inst);
  }

  proto.code = newCode;
  proto.flat = true;
  proto.stateKey = stateKey;
  proto.entryState = encState(stateIds[0]);
  proto.btab = finalBlocks.map((b, bi) => ({ state: encState(b.state), label: startLabels[bi] }));
}

module.exports = { flattenProto };
