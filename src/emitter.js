'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Parser } = require('./parser');
const { Lexer } = require('./lexer');
const { Compiler, Label } = require('./compiler');
const { flattenProto } = require('./flatten');
const { expandMacros } = require('./macros');

const HEADER = `--[[
This script was obfuscated with RELAPH v1.2.4, a free open-source luau obfuscator under MIT License. Support the volunteers who build Relaph in their free time by starring the repository: https://github.com/relaph-luau/relaph/
#####################################################################
#####################################################################
#####################################################################
############################*##*-:::-*##*############################
########################:.  .*#*+++++*#*.  .:*#######################
###################*:-##+###################+##=:*###################
#################-  -*#########################*-  -#################
################*:*###############################*:*################
#############: =#####################################= :#############
###########*. +#######################################+ .*###########
###########..#################:.     .:#################..###########
#########**################*.  .:===:.  .*################**#########
########+.:###############+  .*#######*.  +###############:.=########
########..################. .###########*##################..*#######
#######*.+###############+  :##############################*.+#######
#########################+  :########################################
######= =################+  :###############################= =######
######- *#############*                   -+.+##############* -######
######:.*#############*                   :+.=###############.:######
######################*                      =#######################
######+.=#############*         .+*:         =##############+.+######
######* .#############*         +###.        =##############. *######
#######: +############*         .##:         =#############+ :#######
########*#############*         .:-.         =##############*########
#########--###########*                      =############-:#########
#########- :##########*                      =###########: -#########
##########= .#########*                      +##########. =##########
#####################################################################
#############+ .*###################################*. +#############
###############: .#################################. :###############
#################=##**#########################**##=*################
####################: ..=###################=.. :####################
#######################=:*#+..-=+###+=-..+#*:=#######################
############################*+=--*#*--=+*############################
#####################################################################
#####################################################################
#####################################################################
]]

`;

const OPCODES = [
  'LOADK', 'LOADNIL', 'LOADTRUE', 'LOADFALSE', 'LOADI', 'MOVE',
  'GETRAW', 'SETRAW', 'GETCELL', 'SETCELL', 'NEWCELL', 'BOX',
  'GETUP', 'SETUP', 'GETGLOB', 'SETGLOB',
  'NEWTABLE', 'GETIDX', 'SETIDX', 'GETFIELD', 'SETFIELD', 'SETLIST', 'SETLISTM',
  'ADD', 'SUB', 'MUL', 'DIV', 'IDIV', 'MOD', 'POW', 'CONCAT', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE',
  'ADDI', 'SUBI', 'MULI', 'DIVI', 'IDIVI', 'MODI', 'POWI', 'EQI', 'NEI', 'LTI', 'LEI', 'GTI', 'GEI',
  'NEG', 'NOT', 'LEN',
  'JMP', 'JMPIFFALSE', 'JMPIFTRUE', 'JMPFALSE_CMP', 'JMPFALSE_CMPI', 'JMPTRUE_CMP', 'JMPTRUE_CMPI',
  'FORINIT', 'FORSTEP', 'TFOR',
  'CALL', 'CALLM', 'RETURN', 'RETURNM', 'VARARGS', 'VARARGM', 'CLOSURE',
  'SET_STATE', 'BRANCH', 'BRANCH_IF_FALSE', 'BRANCH_IF_TRUE', 'BRANCH_IF_FALSE_CMP',
  'BRANCH_IF_FALSE_CMPI', 'BRANCH_IF_TRUE_CMP', 'BRANCH_IF_TRUE_CMPI', 'FORINIT_S', 'FORSTEP_S', 'TFOR_S',
];

const ARG_COUNTS = {
  LOADK: 2, LOADNIL: 1, LOADTRUE: 1, LOADFALSE: 1, LOADI: 2, MOVE: 2,
  GETRAW: 2, SETRAW: 2, GETCELL: 2, SETCELL: 2, NEWCELL: 2, BOX: 1,
  GETUP: 2, SETUP: 2, GETGLOB: 2, SETGLOB: 2,
  NEWTABLE: 1, GETIDX: 3, SETIDX: 3, GETFIELD: 3, SETFIELD: 3, SETLIST: 3, SETLISTM: 3,
  ADD: 3, SUB: 3, MUL: 3, DIV: 3, IDIV: 3, MOD: 3, POW: 3, CONCAT: 3, EQ: 3, NE: 3, LT: 3, LE: 3,
  GT: 3, GE: 3,
  ADDI: 3, SUBI: 3, MULI: 3, DIVI: 3, IDIVI: 3, MODI: 3, POWI: 3, EQI: 3, NEI: 3, LTI: 3,
  LEI: 3, GTI: 3, GEI: 3,
  NEG: 2, NOT: 2, LEN: 2,
  JMP: 1, JMPIFFALSE: 2, JMPIFTRUE: 2, JMPFALSE_CMP: 4, JMPFALSE_CMPI: 4, JMPTRUE_CMP: 4, JMPTRUE_CMPI: 4,
  FORINIT: 3, FORSTEP: 3, TFOR: 4,
  CALL: 5, CALLM: 5, RETURN: 2, RETURNM: 2, VARARGS: 2, VARARGM: 1, CLOSURE: 2,
  SET_STATE: 1, BRANCH: 0, BRANCH_IF_FALSE: 2, BRANCH_IF_TRUE: 2,
  BRANCH_IF_FALSE_CMP: 4, BRANCH_IF_FALSE_CMPI: 4, BRANCH_IF_TRUE_CMP: 4, BRANCH_IF_TRUE_CMPI: 4,
  FORINIT_S: 3, FORSTEP_S: 3, TFOR_S: 4,
};

const OP_WEIGHTS = {
  ADDI: 8, ADD: 6, MOVE: 5, GETRAW: 5, SETRAW: 4, JMPIFFALSE: 6, JMPIFTRUE: 5, FORSTEP: 5,
  LOADK: 4, LOADI: 4, GETFIELD: 4, SETFIELD: 3, SETLIST: 3, CALL: 3, RETURN: 2, RETURNM: 2,
  GETCELL: 4, SETCELL: 3, GETUP: 3, SETUP: 2, GETGLOB: 3, SETGLOB: 2, SUBI: 3, MULI: 3,
  MODI: 4, LTI: 4, LEI: 4, GTI: 4, GEI: 4, EQI: 4, NEI: 4, JMP: 3, BRANCH: 3, SET_STATE: 3,
  CLOSURE: 2, NEWTABLE: 2, LOADNIL: 2, LOADTRUE: 1, LOADFALSE: 1, BOX: 1,
  JMPFALSE_CMP: 5, JMPFALSE_CMPI: 5, JMPTRUE_CMP: 5, JMPTRUE_CMPI: 5,
  BRANCH_IF_FALSE_CMP: 4, BRANCH_IF_FALSE_CMPI: 4, BRANCH_IF_TRUE_CMP: 4, BRANCH_IF_TRUE_CMPI: 4,
};

const REG_OPERANDS = {
  LOADK: [0], LOADNIL: [0], LOADTRUE: [0], LOADFALSE: [0], LOADI: [0], MOVE: [0, 1],
  GETRAW: [0, 1], SETRAW: [0, 1], GETCELL: [0, 1], SETCELL: [0, 1], NEWCELL: [0, 1], BOX: [0],
  GETUP: [0], SETUP: [1], GETGLOB: [0], SETGLOB: [1],
  NEWTABLE: [0], GETIDX: [0, 1, 2], SETIDX: [0, 1, 2], GETFIELD: [0, 1], SETFIELD: [0, 2],
  SETLIST: [0, 2], SETLISTM: [0, 2],
  ADD: [0, 1, 2], SUB: [0, 1, 2], MUL: [0, 1, 2], DIV: [0, 1, 2], IDIV: [0, 1, 2], MOD: [0, 1, 2],
  POW: [0, 1, 2], CONCAT: [0, 1, 2], EQ: [0, 1, 2], NE: [0, 1, 2], LT: [0, 1, 2], LE: [0, 1, 2],
  GT: [0, 1, 2], GE: [0, 1, 2],
  ADDI: [0, 1], SUBI: [0, 1], MULI: [0, 1], DIVI: [0, 1], IDIVI: [0, 1], MODI: [0, 1],
  POWI: [0, 1], EQI: [0, 1], NEI: [0, 1], LTI: [0, 1], LEI: [0, 1], GTI: [0, 1], GEI: [0, 1],
  NEG: [0, 1], NOT: [0, 1], LEN: [0, 1],
  JMP: [], JMPIFFALSE: [0], JMPIFTRUE: [0], JMPFALSE_CMP: [1, 2], JMPFALSE_CMPI: [1],
  JMPTRUE_CMP: [1, 2], JMPTRUE_CMPI: [1],
  FORINIT: [0], FORSTEP: [0], TFOR: [0],
  CALL: [0, 1, 2], CALLM: [0, 1, 2], RETURN: [0], RETURNM: [0], VARARGS: [0], VARARGM: [0],
  CLOSURE: [0],
  SET_STATE: [], BRANCH: [], BRANCH_IF_FALSE: [0], BRANCH_IF_TRUE: [0],
  BRANCH_IF_FALSE_CMP: [1, 2], BRANCH_IF_FALSE_CMPI: [1], BRANCH_IF_TRUE_CMP: [1, 2],
  BRANCH_IF_TRUE_CMPI: [1], FORINIT_S: [0], FORSTEP_S: [0], TFOR_S: [0],
};

const CONST_OPERANDS = {
  LOADK: [1],
  GETFIELD: [2],
  SETFIELD: [1],
};

const MANGLE_NAMES = [
  'TY', 'UNPACK', 'PACK', 'SMETA', 'NEXT', 'GETMT', 'RAWGET', 'RAEQUAL', 'ERR', 'TRAP', 'GGET', 'GSET',
  'NBYTES', 'DATA', 'CH', 'XT', 'row', 'a', 'b', 'aa', 'bb', 'r', 'bit', 'x', 'y', 'bytes', 'nw',
  'ci', 'chunk', 'wi', 'w', 'b0', 'b1', 'b2', 'b3', 'nbytes', 'seed1', 'seed2', 'h', 'i', 'RC4DEC',
  'buf', 'sd', 'n', 'key', 'st', 'S', 'j', 'ii', 'jj', 'k', 'kb', 'lo', 'hi', 'seed', 'join', 't',
  'm', 'pos', 'rv', 'v', 'cpool', 'cpoolN', 'nprotos', 'mainId', 'protos', 'PBYID', 'pi', 'pid',
  'maxLocals', 'slotOffset', 'nparams', 'isVararg', 'vmId', 'flat', 'entry', 'nup', 'ups', 'kind',
  'idx', 'nbtab', 'btab', 'sid', 'toff', 'codelen', 'code', 'nconst', 'consts', 'ctag', 'cstart',
  'clen', 'tag', 'len', 'parts', 'q', 'p', 'ln', 'bs', 'n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6',
  'n7', 'sgn', 'ex', 'fr', 'GETC', 'CALLR', 'f', 'WEAK', 'W', 'run', 'pr', 'regs', 'so', 'vtab',
  'nv', 'multi', 'pc', 'rd', 'op', 'd', 'c', 'e', 'dbg', 'sg', 'ok', 'probe', 'smt', 'si', 'lt',
  's', 'u', 'g', 'cnt', 'rt', 'base', 'boxed', 'tend', 'i0', 'lim', 'tbody', 'nvars', 'mt', 'it',
  'ir', 'nf', 'nargs', 'nres', 'nfixed', 'cf', 'ab', 'callee', 'at', 'res', 'rc', 'z', 'dd',
  'descs', 'ups2', 'npar', 'isva', 'fn', 'state', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8',
  'ins', 'ACOUNT', 'ac', 'rawcode', 'cpos', 'DECODE', 'raw', 'fnid', 'sub', 'XBYTE',
  'MCODE', 'MBOOT', 'sp', 'mp', 'mi', 'mo', 'hh', 'd1', 'd2', 'okd', 'fd', 'pool', 'off', 'cp',
  'tf0', 'poolCount', 'pp', 'startPos', 'callable', 'backing', 'prox',
  'ENC', 'enc', 'chunkBits', 'dataBits', 'dataBase', 'msb', 'chi', 'opMask', 'rev', 'plain',
  'totalBits', 'bitPos', 'readBits', 'readVal', 'byteIdx', 'bitIdx', 'bit', 'nbits', 'data', 'cont',
  'nins', 'cstart2', 'csplit', 'ckey', 'addPool', 'cp1', 'cp2', 'start1', 'start2', 'split', 'p1', 'p2',
  'st1', 'st2', 'pool1', 'pool2', 'off1', 'off2', 'cr', 'co', 'cok', 'cv', 'cok2', 'cv2',
  'pa', 'pb', 'gf', 'gtest', 'BX', 'BL', 'BR', 'BO', 'ROTL', 'QR', 'CHACHA', 'kw', 'nw',
  'block', 'counter', 'bi', 'o', 'STRS', 'SDATA', 'SKEY', 'si', 'entry', 'SKEY',
  'stateKey', 'skey', 'exec', 'BA', 'BRR', 'M32', 'SHAK', 'SHAH', 'SHAC', 'SHAPAD', 'HMACBLK',
  'HMAC', 'ipad', 'opad', 'keyb', 'ks', 'okh', 'nblk', 'blen', 'seed2o', 'S0', 'S1', 'ch',
  'maj', 't1', 't2', 'full', 'rem', 'tail', 'tail2', 'padLen', 'H', 'H2', 'dig', 's0', 's1',
  'LIVE', 'pc2', 'lprobe', 'dmt', 'lsrc', 'lline', 'lname', 'probeInst', 'np', 'ud', 'um',
  'okp', 'oks', 'gm', 'ws', 'okg', 'gws', 'svc', 'okp2', 'players', 'env', 'emt', 'dbg2',
  'okp3', 'players2',
];

const PRESETS = {
  fast: { flatten: false, junk: false, vms: 1, antiDebug: true, expand: 0 },
  balanced: { flatten: true, junk: true, vms: 2, antiDebug: true, expand: 0 },
  max: { flatten: true, junk: true, vms: 3, antiDebug: true, expand: 131072 },
};

const HANDLER_LOCAL_NAMES = [
  'k', 'v', 'key', 't', 's', 'u', 'g', 'i', 'st', 'b', 'cnt', 'rt', 'a', 'r', 'base', 'boxed',
  'tend', 'i0', 'lim', 'tbody', 'nvars', 'mt', 'it', 'ir', 'f', 'c', 'n', 'nf', 'nargs', 'nres',
  'nfixed', 'cf', 'ab', 'callee', 'w', 'at', 'res', 'rc', 'x', 'y', 'z', 'dd', 'descs', 'ups2',
  'npar', 'isva', 'fn', 'j', 'd', 'sub', 'pf', 'okp', 'fp', 'tf', 'gm', 'ws',
];

const EXPLOIT_GLOBALS = [
  'getgenv', 'getrawmetatable', 'hookfunction', 'hookmetamethod', 'islclosure', 'checkcaller',
  'setreadonly', 'newcclosure', 'getsenv', 'getrenv', 'identifyexecutor', 'is_sirhurt_closure',
  'KRNL_LOADED', 'secure_load', 'getconnections', 'firesignal', 'firetouchinterest',
  'fireclickdetector', 'getnilinstances', 'getinstances', 'getloadedmodules', 'getscripts',
  'getcallingscript', 'getgc', 'getreg', 'isexecutorclosure', 'syn', 'request',
  'getactivescripts', 'getallthreads', 'getthreadcontext', 'setthreadcontext', 'queue_on_teleport',
  'setclipboard', 'decompile', 'setrawmetatable', 'make_writeable', 'replaceclosure', 'iscclosure',
  'getidentity', 'setidentity', 'getthreadidentity', 'setthreadidentity', 'getinstancebyptr',
  'getobjects', 'getstack', 'setstack', 'getmemory', 'http_request', 'krnl', 'fluxus', 'electron',
  'scriptware', 'comet', 'sirhurt', 'saveinstance', 'disassemble', 'getcustomasset', 'gethui',
  'cloneref', 'compareinstances', 'setfpscap', 'getfpscap', 'getping', 'getserverping', 'setfflag',
  'getfflag', 'readfile', 'writefile', 'appendfile', 'listfiles', 'makefolder', 'delfile', 'delfolder',
  'isfile', 'isfolder', 'loadfile', 'dofile',
];

const DEBUG_SUSPECTS = [
  'getupvalue', 'setupvalue', 'getlocal', 'setlocal', 'sethook', 'gethook', 'getinfo',
  'getconstants', 'getconstant', 'setconstant', 'getprotos', 'getproto', 'getupvalues',
  'getlocals', 'setlocals', 'getregistry',
];

const EXTRA_C_FUNCS = [
  'getfenv', 'setfenv', 'rawset', 'rawequal', 'select', 'xpcall', 'pairs', 'ipairs',
  'loadstring', 'load',
];

const LIB_C_CHECKS = [
  ['string', ['byte', 'char', 'sub', 'rep', 'reverse', 'lower', 'upper', 'format', 'find',
    'match', 'gmatch', 'gsub', 'split', 'pack', 'unpack']],
  ['table', ['concat', 'insert', 'remove', 'sort', 'unpack', 'pack', 'find', 'clear',
    'clone', 'freeze', 'isfrozen', 'move', 'create']],
  ['math', ['floor', 'ceil', 'abs', 'max', 'min', 'sqrt', 'random', 'randomseed', 'clamp',
    'round', 'sign', 'sin', 'cos', 'tan', 'exp', 'log', 'pow', 'fmod', 'modf', 'ldexp',
    'frexp', 'deg', 'rad', 'atan', 'atan2']],
  ['coroutine', ['create', 'resume', 'yield', 'status', 'wrap', 'close', 'isyieldable', 'running']],
  ['bit32', ['band', 'bor', 'bxor', 'bnot', 'btest', 'lshift', 'rshift', 'arshift',
    'lrotate', 'rrotate', 'extract', 'replace', 'countlz', 'countrz', 'byteswap']],
  ['os', ['clock', 'date', 'difftime', 'time']],
];

function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, n) {
  return Math.floor(rng() * n);
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function varintLen(v) {
  let n = 1;
  while (v >= 128) { v = Math.floor(v / 128); n++; }
  return n;
}

class BitWriter {
  constructor(msb) {
    this.msb = msb;
    this.bytes = [];
    this.cur = 0;
    this.n = 0;
  }
  bit(b) {
    if (this.msb === 1) {
      if (b) this.cur |= 1 << (7 - this.n);
    } else if (b) {
      this.cur |= 1 << this.n;
    }
    this.n++;
    if (this.n === 8) {
      this.bytes.push(this.cur);
      this.cur = 0;
      this.n = 0;
    }
  }
  bits(v, nbits) {
    for (let i = 0; i < nbits; i++) {
      this.bit(v & 1);
      v = Math.floor(v / 2);
    }
  }
  toBytes() {
    if (this.n > 0) {
      this.bytes.push(this.cur);
      this.cur = 0;
      this.n = 0;
    }
    return this.bytes;
  }
}

class ByteWriter {
  constructor() { this.bytes = []; }
  u8(b) { this.bytes.push(b & 255); }
  varint(v) {
    v = Math.floor(v);
    do {
      let b = v % 128;
      v = Math.floor(v / 128);
      if (v > 0) b |= 128;
      this.bytes.push(b);
    } while (v > 0);
  }
  raw(arr) { for (const b of arr) this.bytes.push(b); }
}

function encodeProtoCode(proto, opIds, enc) {
  const code = proto.code;
  const bw = new BitWriter(enc.msb);
  const dataBits = enc.bits - 1;
  const dataBase = Math.pow(2, dataBits);
  function writeVal(v) {
    v = Math.floor(v);
    do {
      const data = v % dataBase;
      v = Math.floor(v / dataBase);
      const cont = v > 0 ? 1 : 0;
      const chunk = enc.chi === 1 ? cont * dataBase + data : data * 2 + cont;
      bw.bits(chunk, enc.bits);
    } while (v > 0);
  }
  for (let i = 0; i < code.length; i++) {
    const inst = code[i];
    const id = opIds[inst.op];
    if (id === undefined) throw new Error(`unknown opcode ${inst.op}`);
    bw.bits((id ^ enc.mask) & 255, 8);
    const vals = inst.args.map((a) => {
      if (a instanceof Label) {
        if (a.pos < 0 || a.pos >= code.length) throw new Error(`unbound label in ${inst.op}`);
        return a.pos + 1;
      }
      return a;
    });
    if (enc.rev === 1) {
      for (let j = vals.length - 1; j >= 0; j--) writeVal(vals[j]);
    } else {
      for (let j = 0; j < vals.length; j++) writeVal(vals[j]);
    }
  }
  return bw.toBytes();
}

function serializeBlob(protos, opMaps, mainId, codeSeed, codeSeed2, poolCount, rng, encParams, watermark) {
  const w = new ByteWriter();
  w.varint(protos.length);
  w.varint(mainId);
  for (const proto of protos) {
    if (proto.decoy) {
      w.varint(proto.fnId);
      w.varint(proto.maxLocals);
      w.varint(proto.slotOffset);
      w.varint(proto.nparams);
      w.varint(proto.isVararg ? 1 : 0);
      w.varint(proto.vmId || 0);
      w.varint(proto.flat ? 1 : 0);
      w.varint(proto.flat ? proto.entryState : 0);
      w.varint(proto.flat ? proto.stateKey : 0);
      w.varint(proto.upvals.length);
      for (const up of proto.upvals) {
        w.u8(up.kind);
        w.varint(up.idx);
      }
      w.varint(proto.btab.length);
      for (const ent of proto.btab) {
        w.varint(ent.state);
        w.varint(ent.toff);
      }
      const masked = proto.rawBytes.map((b, idx) => {
        const x = b ^ ((proto.fnId * 53 + (idx + 1) * 97 + codeSeed2) % 256);
        return (x + ((proto.fnId * 37 + (idx + 1) * 131 + codeSeed) % 256)) % 256;
      });
      w.varint(masked.length);
      w.raw(masked);
      w.varint(checksumBytes(masked, proto.fnId));
      w.varint(proto.nins || 1);
      w.varint(proto.consts.length);
      for (const c of proto.consts) {
        w.u8(2);
        w.varint(c.p1);
        w.varint(c.p2);
        w.varint(c.key);
        w.varint(c.split);
        w.raw(c.bytes);
      }
      continue;
    }
    const vmId = proto.vmId || 0;
    const opIds = opMaps[vmId];
    if (!opIds) throw new Error(`missing opcode map for vm ${vmId}`);
    const codeBytes = encodeProtoCode(proto, opIds, encParams[vmId]);
    const flat = proto.flat ? 1 : 0;
    const btab = flat ? (proto.btab || []) : [];
    w.varint(proto.fnId);
    w.varint(proto.maxLocals || 0);
    w.varint(proto.slotOffset || 0);
    w.varint(proto.nparams);
    w.varint(proto.isVararg ? 1 : 0);
    w.varint(vmId);
    w.varint(flat);
    w.varint(flat ? proto.entryState : 0);
    w.varint(flat ? (proto.stateKey || 0) : 0);
    w.varint(proto.upvals.length);
    for (const up of proto.upvals) {
      w.u8(up.kind);
      w.varint(up.idx);
    }
    w.varint(btab.length);
    for (const ent of btab) {
      if (ent.label.pos < 0 || ent.label.pos >= proto.code.length) throw new Error('unbound branch label');
      w.varint(ent.state);
      w.varint(ent.label.pos + 1);
    }
    const maskedCode = codeBytes.map((b, idx) => {
      const x = b ^ ((proto.fnId * 53 + (idx + 1) * 97 + codeSeed2) % 256);
      return (x + ((proto.fnId * 37 + (idx + 1) * 131 + codeSeed) % 256)) % 256;
    });
    const codeChk = checksumBytes(maskedCode, proto.fnId);
    w.varint(maskedCode.length);
    w.raw(maskedCode);
    w.varint(codeChk);
    w.varint(proto.code.length);
    w.varint(proto.consts.length);
    const pickPool = () => 1 + randInt(rng, poolCount);
    for (const c of proto.consts) {
      if (typeof c === 'string') {
        const bs = Buffer.from(c, 'latin1');
        let p1 = pickPool();
        let p2 = pickPool();
        if (poolCount > 1 && p2 === p1) p2 = 1 + (p2 % poolCount);
        const key = randInt(rng, 256);
        const split = bs.length > 1 ? 1 + randInt(rng, bs.length - 1) : bs.length;
        w.u8(1);
        w.varint(p1);
        w.varint(p2);
        w.varint(key);
        w.varint(bs.length);
        w.varint(split);
        w.raw(bs);
      } else if (typeof c === 'number') {
        const buf = Buffer.alloc(8);
        buf.writeDoubleLE(c, 0);
        let p1 = pickPool();
        let p2 = pickPool();
        if (poolCount > 1 && p2 === p1) p2 = 1 + (p2 % poolCount);
        const key = randInt(rng, 256);
        const split = 1 + randInt(rng, 7);
        w.u8(2);
        w.varint(p1);
        w.varint(p2);
        w.varint(key);
        w.varint(split);
        w.raw(buf);
      } else if (c === true) {
        w.u8(3);
      } else if (c === false) {
        w.u8(4);
      } else {
        w.u8(5);
      }
    }
  }
  if (watermark != null && String(watermark).length > 0) {
    const wm = Buffer.from('relaph-wm:' + String(watermark), 'utf8');
    w.raw(wm);
  }
  return w.bytes;
}

function rotl32(x, n) {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

function chachaQr(x, a, b, c, d) {
  x[a] = (x[a] + x[b]) >>> 0;
  x[d] = rotl32((x[d] ^ x[a]) >>> 0, 16);
  x[c] = (x[c] + x[d]) >>> 0;
  x[b] = rotl32((x[b] ^ x[c]) >>> 0, 12);
  x[a] = (x[a] + x[b]) >>> 0;
  x[d] = rotl32((x[d] ^ x[a]) >>> 0, 8);
  x[c] = (x[c] + x[d]) >>> 0;
  x[b] = rotl32((x[b] ^ x[c]) >>> 0, 7);
}

function chacha20Bytes(bytes, seed) {
  const kb = new Array(44);
  let st = seed >>> 0;
  for (let i = 0; i < 44; i++) {
    st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
    kb[i] = (st >>> 24) & 255;
  }
  const kw = [];
  for (let i = 0; i < 8; i++) {
    const o = i * 4;
    kw.push((kb[o] + kb[o + 1] * 256 + kb[o + 2] * 65536 + kb[o + 3] * 16777216) >>> 0);
  }
  const nw = [];
  for (let i = 0; i < 3; i++) {
    const o = 32 + i * 4;
    nw.push((kb[o] + kb[o + 1] * 256 + kb[o + 2] * 65536 + kb[o + 3] * 16777216) >>> 0);
  }
  const state = new Uint32Array(16);
  state[0] = 0x61707865;
  state[1] = 0x3320646e;
  state[2] = 0x79622d32;
  state[3] = 0x6b206574;
  for (let i = 0; i < 8; i++) state[4 + i] = kw[i];
  state[12] = 0;
  state[13] = nw[0];
  state[14] = nw[1];
  state[15] = nw[2];
  const x = new Uint32Array(16);
  const block = new Uint8Array(64);
  const out = new Array(bytes.length);
  let counter = 0;
  for (let pos = 0; pos < bytes.length; pos++) {
    if ((pos & 63) === 0) {
      state[12] = counter >>> 0;
      counter++;
      for (let i = 0; i < 16; i++) x[i] = state[i];
      for (let r = 0; r < 10; r++) {
        chachaQr(x, 0, 4, 8, 12);
        chachaQr(x, 1, 5, 9, 13);
        chachaQr(x, 2, 6, 10, 14);
        chachaQr(x, 3, 7, 11, 15);
        chachaQr(x, 0, 5, 10, 15);
        chachaQr(x, 1, 6, 11, 12);
        chachaQr(x, 2, 7, 8, 13);
        chachaQr(x, 3, 4, 9, 14);
      }
      for (let i = 0; i < 16; i++) {
        const w = (x[i] + state[i]) >>> 0;
        block[i * 4] = w & 255;
        block[i * 4 + 1] = (w >>> 8) & 255;
        block[i * 4 + 2] = (w >>> 16) & 255;
        block[i * 4 + 3] = (w >>> 24) & 255;
      }
    }
    out[pos] = bytes[pos] ^ block[pos & 63];
  }
  return out;
}

function checksumBytes(bytes, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < bytes.length; i++) h = (Math.imul(h, 33) + bytes[i]) >>> 0;
  return h;
}

function deriveHmacKey(seed1, seed2, chk) {
  let ks = ((seed1 ^ seed2) ^ chk) >>> 0;
  const key = new Array(32);
  for (let i = 0; i < 32; i++) {
    ks = (Math.imul(ks, 1664525) + 1013904223) >>> 0;
    key[i] = (ks >>> 24) & 255;
  }
  return key;
}

function hmacBlockTags(bytes, key, blockSize) {
  const keyBuf = Buffer.from(key);
  const tags = [];
  for (let start = 0; start < bytes.length; start += blockSize) {
    const end = Math.min(bytes.length, start + blockSize);
    const digest = crypto.createHmac('sha256', keyBuf).update(Buffer.from(bytes.slice(start, end))).digest();
    const words = [];
    for (let i = 0; i < 8; i++) words.push(digest.readUInt32BE(i * 4));
    tags.push(words);
  }
  return tags;
}

function buildHmacCode(tags, map) {
  if (!tags.length) return '{}';
  return '{' + tags.map((w) => '{' + w.join(',') + '}').join(',') + '}';
}

function packWords(bytes) {
  const words = [];
  for (let i = 0; i < bytes.length; i += 4) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const b3 = i + 3 < bytes.length ? bytes[i + 3] : 0;
    words.push(b0 + b1 * 256 + b2 * 65536 + b3 * 16777216);
  }
  if (words.length === 0) words.push(0);
  return words;
}

function luaCharLiteral(code) {
  if (code >= 32 && code <= 126 && code !== 34 && code !== 92) {
    return '"' + String.fromCharCode(code) + '"';
  }
  return '"\\' + String(code).padStart(3, '0') + '"';
}

function chTableLiteral() {
  const parts = [];
  for (let i = 0; i < 256; i++) parts.push(luaCharLiteral(i));
  return '{' + parts.join(',') + '}';
}

function collectGlobals(protos, antiDebug, strict) {
  const entries = [];
  const byName = new Map();
  const intern = (name, write) => {
    let e = byName.get(name);
    if (!e) {
      e = { id: entries.length + 1, name, write: false };
      entries.push(e);
      byName.set(name, e);
    }
    if (write) e.write = true;
    return e;
  };
  for (const proto of protos) {
    for (const inst of proto.code) {
      if (inst.op === 'GETGLOB' || inst.op === 'SETGLOB') {
        const idx = inst.op === 'GETGLOB' ? 1 : 0;
        const name = proto.consts[inst.args[idx] - 1];
        if (typeof name !== 'string') throw new Error('bad global constant');
        const e = intern(name, inst.op === 'SETGLOB');
        inst.args[idx] = e.id;
      }
    }
  }
  const special = {};
  if (antiDebug) {
    for (const name of ['pcall', 'select', 'xpcall', 'rawequal', 'rawset', 'typeof', 'game', 'workspace', 'coroutine', 'newproxy']) {
      intern(name, false);
    }
    if (strict) {
      for (const name of EXPLOIT_GLOBALS) intern(name, false);
      for (const name of EXTRA_C_FUNCS) intern(name, false);
      for (const [tbl] of LIB_C_CHECKS) intern(tbl, false);
      special.debug = intern('debug', false).id;
      special.string = intern('string', false).id;
    }
  }
  return { entries, byName, special };
}

function mangle(src, map) {
  let out = '';
  let i = 0;
  let prevSig = '';
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      out += src.slice(i, j);
      i = j;
      prevSig = c;
      continue;
    }
    if (c === '[') {
      const m = /^\[(=*)\[/.exec(src.slice(i, i + 16));
      if (m) {
        const close = ']' + m[1] + ']';
        const end = src.indexOf(close, i + m[0].length);
        if (end >= 0) {
          out += src.slice(i, end + close.length);
          i = end + close.length;
          prevSig = ']';
          continue;
        }
      }
    }
    if (c === '-' && src[i + 1] === '-') {
      let j = src.indexOf('\n', i);
      if (j < 0) j = n;
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const word = src.slice(i, j);
      if ((prevSig === '.' || prevSig === ':') || !Object.prototype.hasOwnProperty.call(map, word)) {
        out += word;
      } else {
        out += map[word];
      }
      i = j;
      prevSig = 'a';
      continue;
    }
    if (c === '.' && src[i + 1] === '.') {
      let j = i + 1;
      while (src[j] === '.') j++;
      out += src.slice(i, j);
      i = j;
      prevSig = ')';
      continue;
    }
    if (!/\s/.test(c)) prevSig = c;
    out += c;
    i++;
  }
  return out;
}

function mutateHandler(body, op, rng) {
  const binOps = { ADD: '+', SUB: '-', MUL: '*' };
  const immOps = { ADDI: '+', SUBI: '-', MULI: '*' };
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (binOps[op] && rng() < 0.5) {
    const sym = binOps[op];
    const K = 2 + randInt(rng, 8);
    const fast = `(x ${sym} y) * (${K} // ${K})`;
    const re = new RegExp(`regs\\[d\\] = regs\\[a\\] ${esc(sym)} regs\\[b\\]`);
    if (re.test(body)) {
      return body.replace(
        re,
        `local x = regs[a]\nlocal y = regs[b]\nif TY(x) == "number" and TY(y) == "number" then\n  regs[d] = ${fast}\nelse\n  regs[d] = x ${sym} y\nend`
      );
    }
  }
  if (immOps[op] && rng() < 0.5) {
    const sym = immOps[op];
    const K = 2 + randInt(rng, 8);
    const fast = `(x ${sym} b) * (${K} // ${K})`;
    const re = new RegExp(`regs\\[d\\] = regs\\[a\\] ${esc(sym)} b`);
    if (re.test(body)) {
      return body.replace(
        re,
        `local x = regs[a]\nif TY(x) == "number" then\n  regs[d] = ${fast}\nelse\n  regs[d] = x ${sym} b\nend`
      );
    }
  }
  return body;
}

function shuffleHandlerReads(body, rng) {
  const lines = body.split('\n');
  const isRead = (l) => /^local [A-Za-z_][A-Za-z0-9_]* = ins\[\d+\]$/.test(l);
  let i = 0;
  while (i < lines.length) {
    if (!isRead(lines[i])) {
      i++;
      continue;
    }
    let j = i;
    while (j < lines.length && isRead(lines[j])) j++;
    if (j - i > 1) {
      const seg = lines.slice(i, j);
      for (let k = seg.length - 1; k > 0; k--) {
        const r = randInt(rng, k + 1);
        [seg[k], seg[r]] = [seg[r], seg[k]];
      }
      for (let k = 0; k < seg.length; k++) lines[i + k] = seg[k];
    }
    i = j;
  }
  return lines.join('\n');
}

function encryptRuntimeStrings(code, rng, strsName) {
  const n = code.length;
  const ids = new Map();
  const entries = [];
  let out = '';
  let i = 0;
  while (i < n) {
    const c = code[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (code[j] === '\\') { j += 2; continue; }
        if (code[j] === c) { j++; break; }
        j++;
      }
      const token = code.slice(i, j);
      const value = new Lexer(token).lex()[0].value;
      let id = ids.get(value);
      if (id === undefined) {
        entries.push(value);
        id = entries.length;
        ids.set(value, id);
      }
      out += `${strsName}[${id}]`;
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  const skey = 1 + randInt(rng, 255);
  const entryStrs = entries.map((val, idx) => {
    const bytes = Buffer.from(val, 'latin1');
    const parts = [String(bytes.length)];
    for (let q = 0; q < bytes.length; q++) {
      const p = (bytes[q] + (((q + 1) * 37 + skey * 53 + (idx + 1) * 11) % 256)) % 256;
      parts.push(String(p));
    }
    return '{' + parts.join(',') + '}';
  });
  return { code: out, skey, poolLiteral: '{' + entryStrs.join(',') + '}' };
}

function loadRuntime() {
  const dir = path.join(__dirname, '..', 'runtime');
  const handlers = {};
  const hdir = path.join(dir, 'handlers');
  for (const f of fs.readdirSync(hdir)) {
    if (f.endsWith('.luau')) {
      handlers[f.slice(0, -5)] = fs.readFileSync(path.join(hdir, f), 'latin1').trim();
    }
  }
  return { vm: fs.readFileSync(path.join(dir, 'vm.luau'), 'latin1'), handlers };
}

function buildAntiDebug(globals, trapMode, strict) {
  const byName = globals.byName;
  const g = (name) => `GGET[${byName.get(name).id}]()`;
  const fail = trapMode === 'crash' ? 'TRAP()' : 'ERR("environment check failed")';
  const lines = [];
  lines.push(
    `if TY(UNPACK) ~= "function" or TY(PACK) ~= "function" or TY(SMETA) ~= "function" or TY(NEXT) ~= "function" ` +
    `or TY(GETMT) ~= "function" or TY(RAWGET) ~= "function" or TY(RAEQUAL) ~= "function" or TY(TY) ~= "function" or TY(ERR) ~= "function" then ${fail} end`
  );
  lines.push('do');
  lines.push(`  local pc = ${g('pcall')}`);
  lines.push(`  if TY(pc) ~= "function" then ${fail} end`);
  if (strict) {
    lines.push(`  local dbg = ${g('debug')}`);
    lines.push('  local function lprobe() return 1 end');
    lines.push('  if TY(dbg) == "table" then');
    lines.push('    local dmt = GETMT(dbg)');
    lines.push(`    if TY(dmt) == "table" and (RAWGET(dmt, "__index") ~= nil or RAWGET(dmt, "__newindex") ~= nil) then ${fail} end`);
    lines.push(`    if ${DEBUG_SUSPECTS.map((s) => `dbg.${s} ~= nil`).join(' or ')} then ${fail} end`);
    lines.push('    if TY(dbg.info) == "function" then');
    const cChecks = [
      'dbg.info(dbg.info, "s") ~= "[C]"',
      'dbg.info(pc, "s") ~= "[C]"',
      'dbg.info(UNPACK, "s") ~= "[C]"',
      'dbg.info(PACK, "s") ~= "[C]"',
      'dbg.info(SMETA, "s") ~= "[C]"',
      'dbg.info(NEXT, "s") ~= "[C]"',
      'dbg.info(GETMT, "s") ~= "[C]"',
      'dbg.info(RAWGET, "s") ~= "[C]"',
      'dbg.info(TY, "s") ~= "[C]"',
      'dbg.info(ERR, "s") ~= "[C]"',
    ];
    lines.push(`      if ${cChecks.join(' or ')} then ${fail} end`);
    lines.push('      local f');
    for (const name of EXTRA_C_FUNCS) {
      lines.push(`      f = ${g(name)}; if f ~= nil and dbg.info(f, "s") ~= "[C]" then ${fail} end`);
    }
    lines.push('      local lt');
    for (const [tbl, fields] of LIB_C_CHECKS) {
      lines.push(`      lt = ${g(tbl)}`);
      lines.push('      if TY(lt) == "table" then');
      for (const field of fields) {
        lines.push(`        if lt.${field} ~= nil and dbg.info(lt.${field}, "s") ~= "[C]" then ${fail} end`);
      }
      lines.push('      end');
    }
    lines.push(`      if dbg.traceback ~= nil and dbg.info(dbg.traceback, "s") ~= "[C]" then ${fail} end`);
    lines.push('      local function si() return dbg.info(1, "f") end');
    lines.push(`      if si() ~= si then ${fail} end`);
    lines.push('      local function pf() return dbg.info(1, "f") end');
    lines.push('      local okp, fp = pc(pf)');
    lines.push(`      if not okp or fp ~= pf then ${fail} end`);
    lines.push('      local function d1() return dbg.info(1, "f") end');
    lines.push('      local function d2() return pc(d1) end');
    lines.push('      local okd, fd = d2()');
    lines.push(`      if not okd or fd ~= d1 then ${fail} end`);
    lines.push(`      local tf0 = ${g('typeof')}`);
    lines.push(`      if tf0 ~= nil and dbg.info(tf0, "s") ~= "[C]" then ${fail} end`);
    lines.push('      local lsrc = dbg.info(lprobe, "s")');
    lines.push('      local lline = dbg.info(lprobe, "l")');
    lines.push('      local lname = dbg.info(lprobe, "n")');
    lines.push(`      if TY(lsrc) ~= "string" or lsrc == "[C]" or TY(lline) ~= "number" or lline < 1 or TY(lname) ~= "string" then ${fail} end`);
    lines.push(`      if dbg.info(lprobe, "f") ~= lprobe or dbg.info(dbg.info, "l") ~= -1 then ${fail} end`);
    lines.push('    end');
    lines.push('  end');
  }
  lines.push(`  local ok, e = pc(function() ERR("__p") end)`);
  lines.push(`  if ok or TY(e) ~= "string" then ${fail} end`);
  lines.push('  local ok2, pa, pb = pc(function(x, y) return x + y, x * y end, 3, 4)');
  lines.push(`  if not ok2 or pa ~= 7 or pb ~= 12 then ${fail} end`);
  lines.push(`  if TY(1) ~= "number" or UNPACK({7}) ~= 7 or PACK(1, 2).n ~= 2 then ${fail} end`);
  lines.push(`  local cr = ${g('coroutine')}`);
  lines.push('  if cr ~= nil then');
  lines.push(`    if TY(cr) ~= "table" or TY(cr.create) ~= "function" or TY(cr.resume) ~= "function" or TY(cr.yield) ~= "function" or TY(cr.status) ~= "function" then ${fail} end`);
  lines.push('    local co = cr.create(function(v) local r = cr.yield(v + 1) return r * 2 end)');
  lines.push('    local cok, cv = cr.resume(co, 5)');
  lines.push('    local cok2, cv2 = cr.resume(co, 10)');
  lines.push(`    if not cok or cv ~= 6 or not cok2 or cv2 ~= 20 or cr.status(co) ~= "dead" then ${fail} end`);
  lines.push('  end');
  lines.push(`  local sel = ${g('select')}`);
  lines.push(`  if sel ~= nil and (TY(sel) ~= "function" or sel("#", 1, nil, 3) ~= 3) then ${fail} end`);
  lines.push(`  local xp = ${g('xpcall')}`);
  lines.push('  if xp ~= nil then');
  lines.push(`    if TY(xp) ~= "function" then ${fail} end`);
  lines.push('    local xok, xres = xp(function() ERR("__x") end, function(er) return "H" end)');
  lines.push(`    if xok or xres ~= "H" then ${fail} end`);
  lines.push('  end');
  lines.push(`  local rq = ${g('rawequal')}`);
  lines.push(`  if rq ~= nil and (TY(rq) ~= "function" or rq(1, 1) ~= true or rq({}, {}) ~= false) then ${fail} end`);
  lines.push(`  local rs = ${g('rawset')}`);
  lines.push('  if rs ~= nil then');
  lines.push(`    if TY(rs) ~= "function" then ${fail} end`);
  lines.push('    local rt = {}');
  lines.push('    rs(rt, "k", 9)');
  lines.push(`    if rt.k ~= 9 then ${fail} end`);
  lines.push('  end');
  lines.push('  local probe = SMETA({}, {__index = function() return 7 end})');
  lines.push(`  if probe.missing ~= 7 or RAWGET(probe, "missing") ~= nil or GETMT({}) ~= nil then ${fail} end`);
  lines.push('  local callable = SMETA({}, {__call = function(self, x) return x + 1 end})');
  lines.push(`  if callable(41) ~= 42 then ${fail} end`);
  lines.push('  local backing = {}');
  lines.push('  local prox = SMETA({}, {__newindex = function(t, k, v) backing[k] = v end})');
  lines.push('  prox.z = 7');
  lines.push(`  if prox.z ~= nil or RAWGET(prox, "z") ~= nil or backing.z ~= 7 then ${fail} end`);
  if (strict) {
    lines.push('  local smt = GETMT("")');
    lines.push(`  if TY(smt) ~= "table" or TY(smt.__index) ~= "table" then ${fail} end`);
    lines.push(`  local sg = ${g('string')}`);
    lines.push(`  if TY(sg) == "table" and sg.dump ~= nil then ${fail} end`);
    lines.push(`  local gf = ${g('getfenv')}`);
    lines.push('  if gf ~= nil then');
    lines.push(`    if TY(gf) ~= "function" then ${fail} end`);
    lines.push('    local function gtest() return 1 end');
    lines.push('    local env = gf(gtest)');
    lines.push(`    if TY(env) ~= "table" then ${fail} end`);
    lines.push('    local emt = GETMT(env)');
    lines.push(`    if TY(emt) == "table" and (TY(RAWGET(emt, "__index")) == "function" or RAWGET(emt, "__newindex") ~= nil or RAWGET(emt, "__call") ~= nil) then ${fail} end`);
    lines.push('  end');
  }
  lines.push(`  local tf = ${g('typeof')}`);
  lines.push('  if tf ~= nil then');
  lines.push(`    if TY(tf) ~= "function" then ${fail} end`);
  lines.push('    local probeInst = SMETA({}, {__roblox = true})');
  lines.push(`    if tf(probeInst) == "Instance" then ${fail} end`);
  lines.push('    local np = ' + g('newproxy'));
  lines.push('    if TY(np) == "function" then');
  lines.push('      local okp, ud = pc(function() return np(true) end)');
  lines.push('      if okp and ud ~= nil then');
  lines.push(`        if tf(ud) == "Instance" then ${fail} end`);
  lines.push('        local um = GETMT(ud)');
  lines.push('        if TY(um) == "table" then');
  lines.push('          local oks = pc(function() um.__index = function() return nil end end)');
  lines.push(`          if oks and tf(ud) == "Instance" then ${fail} end`);
  lines.push('        end');
  lines.push('      end');
  lines.push('    end');
  lines.push(`    local gm = ${g('game')}`);
  lines.push(`    local ws = ${g('workspace')}`);
  lines.push(`    if (gm == nil) ~= (ws == nil) then ${fail} end`);
  lines.push(`    if gm ~= nil and (tf(gm) ~= "Instance" or TY(gm) ~= "userdata") then ${fail} end`);
  lines.push(`    if ws ~= nil and (tf(ws) ~= "Instance" or TY(ws) ~= "userdata") then ${fail} end`);
  lines.push('    if gm ~= nil and ws ~= nil then');
  lines.push('      local okg, gws = pc(function() return gm.Workspace end)');
  lines.push(`      if not okg or not RAEQUAL(gws, ws) then ${fail} end`);
  lines.push('      local oks, svc = pc(function() return gm:GetService("Workspace") end)');
  lines.push(`      if not oks or not RAEQUAL(svc, ws) then ${fail} end`);
  lines.push('      local okp2, players = pc(function() return gm:GetService("Players") end)');
  lines.push(`      if not okp2 or players == nil or TY(players) ~= "userdata" or tf(players) ~= "Instance" then ${fail} end`);
  lines.push('      local okp3, players2 = pc(function() return gm.Players end)');
  lines.push(`      if not okp3 or not RAEQUAL(players, players2) then ${fail} end`);
  lines.push('    end');
  lines.push('  end');
  if (strict) {
    for (const name of EXPLOIT_GLOBALS) {
      lines.push(`  if ${g(name)} ~= nil then ${fail} end`);
    }
    lines.push('  LIVE = function()');
    lines.push(`    local dbg2 = ${g('debug')}`);
    lines.push(`    if dbg2 ~= dbg then ${fail} end`);
    lines.push('    if TY(dbg2) == "table" then');
    lines.push(`      if dbg2.sethook ~= nil or dbg2.gethook ~= nil or dbg2.getinfo ~= nil then ${fail} end`);
    lines.push('      if TY(dbg2.info) == "function" then');
    lines.push(`        if dbg2.info(pc, "s") ~= "[C]" or dbg2.info(lprobe, "s") == "[C]" or dbg2.info(lprobe, "l") < 1 or dbg2.info(dbg2.info, "l") ~= -1 then ${fail} end`);
    lines.push('      end');
    lines.push('    end');
    lines.push(`    local pc2 = ${g('pcall')}`);
    lines.push(`    if TY(pc2) ~= "function" or pc2 ~= pc or TY(UNPACK) ~= "function" or TY(PACK) ~= "function" then ${fail} end`);
    lines.push(`    if ${g('getgenv')} ~= nil then ${fail} end`);
    lines.push('  end');
  }
  lines.push('end');
  return lines.join('\n');
}

function buildGlobalsCode(globals, map) {
  const G = map.GGET;
  const S = map.GSET;
  const taken = new Set(globals.entries.map((e) => e.name));
  let param = '_p';
  while (taken.has(param)) param += '_';
  const lines = [];
  for (const e of globals.entries) {
    lines.push(`${G}[${e.id}] = function() return ${e.name} end`);
    if (e.write) lines.push(`${S}[${e.id}] = function(${param}) ${e.name} = ${param} end`);
  }
  return lines.join('\n');
}

function buildDataCode(words, map) {
  const lines = [];
  const perChunk = 2000;
  let ci = 1;
  for (let i = 0; i < words.length; i += perChunk) {
    lines.push(`${map.DATA}[${ci}] = {${words.slice(i, i + perChunk).join(',')}}`);
    ci++;
  }
  return lines.join('\n');
}

function obfuscateNumbers(src, rng) {
  const n = src.length;
  let i = 0;
  let out = '';
  function hx(v) {
    let s = Math.floor(v).toString(16);
    if (rng() < 0.5) s = s.toUpperCase();
    return '0x' + s;
  }
  function makeExpr(v) {
    const pick = randInt(rng, 4);
    if (v === 0) {
      const a = 1 + randInt(rng, 0xffffff);
      return '(' + hx(a) + '-' + hx(a) + ')';
    }
    if (pick === 0) {
      const a = randInt(rng, 0xffffff);
      return '(' + hx(v + a) + '-' + hx(a) + ')';
    }
    if (pick === 1) {
      const k = 2 + randInt(rng, 14);
      const q = Math.floor(v / k);
      const r = v - q * k;
      const a = randInt(rng, 0xffff);
      return '((' + hx(q + a) + '-' + hx(a) + ')*' + hx(k) + '+' + hx(r) + ')';
    }
    if (pick === 2) {
      const a = 1 + randInt(rng, 0xffff);
      return '(' + hx(v + 2 * a) + '-' + hx(a) + '-' + hx(a) + ')';
    }
    const a = 2 + randInt(rng, 13);
    const q = Math.floor(v / a);
    const r = v - q * a;
    return '(' + hx(a) + '*' + hx(q) + '+' + hx(r) + ')';
  }
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (c === '[') {
      const m = /^\[(=*)\[/.exec(src.slice(i, i + 16));
      if (m) {
        const close = ']' + m[1] + ']';
        const end = src.indexOf(close, i + m[0].length);
        if (end >= 0) {
          out += src.slice(i, end + close.length);
          i = end + close.length;
          continue;
        }
      }
    }
    if (c === '-' && src[i + 1] === '-') {
      let j = src.indexOf('\n', i);
      if (j < 0) j = n;
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      let isHex = false;
      if (src[j] === '0' && (src[j + 1] === 'x' || src[j + 1] === 'X')) {
        isHex = true;
        j += 2;
        while (j < n && /[0-9a-fA-F_]/.test(src[j])) j++;
      } else {
        while (j < n && /[0-9_]/.test(src[j])) j++;
        if (src[j] === '.' && src[j + 1] !== '.') {
          j++;
          while (j < n && /[0-9_]/.test(src[j])) j++;
        }
        if (src[j] === 'e' || src[j] === 'E') {
          let k = j + 1;
          if (src[k] === '+' || src[k] === '-') k++;
          if (/[0-9]/.test(src[k] || '')) {
            j = k;
            while (j < n && /[0-9_]/.test(src[j])) j++;
          }
        }
      }
      const raw = src.slice(i, j);
      const clean = raw.replace(/_/g, '');
      let value = NaN;
      if (isHex) {
        value = parseInt(clean.slice(2), 16);
      } else if (!clean.includes('.') && !clean.includes('e') && !clean.includes('E')) {
        value = Number(clean);
      }
      if (Number.isSafeInteger(value) && value >= 0) {
        out += makeExpr(value);
      } else {
        out += raw;
      }
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function buildRuntime(opts) {
  const { dataWords, nbytes, seed1, seed2, chk, opMaps, encParams, rng, antiDebug, strictAntiDebug, globals, trapMode, vmSharding, hmacTags, numberObfuscation } = opts;
  const { vm, handlers } = loadRuntime();
  for (const op of OPCODES) {
    if (!handlers[op]) throw new Error(`missing VM handler for ${op}`);
  }
  const maxId = OPCODES.length - 1;

  const map = {};
  const used = new Set(globals.entries.map((e) => e.name));
  for (const name of MANGLE_NAMES) {
    let repl;
    do {
      repl = '_0x' + randInt(rng, 0x10000).toString(16).padStart(4, '0');
    } while (used.has(repl));
    used.add(repl);
    map[name] = repl;
  }

  function buildTree(list) {
    if (list.length === 1) return list[0].body;
    let total = 0;
    for (const e of list) total += e.w;
    let acc = 0;
    let mid = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < list.length; i++) {
      acc += list[i - 1].w;
      const diff = Math.abs(acc - total / 2);
      if (diff < bestDiff) {
        bestDiff = diff;
        mid = i;
      }
    }
    const pivot = list[mid].id;
    const left = buildTree(list.slice(0, mid));
    const right = buildTree(list.slice(mid));
    const flip = rng() < 0.5;
    const cond = flip ? `op >= ${pivot}` : `op < ${pivot}`;
    const a = flip ? right : left;
    const b = flip ? left : right;
    return `if ${cond} then\n${a}\nelse\n${b}\nend`;
  }

  function splitGroups(entries, count) {
    const groups = [];
    let i = 0;
    for (let g = 0; g < count; g++) {
      const remainingGroups = count - g;
      const remaining = entries.length - i;
      const maxSize = remaining - (remainingGroups - 1);
      let size = g === count - 1 ? remaining : Math.max(1, Math.floor(remaining / remainingGroups) + randInt(rng, 3) - 1);
      size = Math.min(size, maxSize);
      groups.push(entries.slice(i, i + size));
      i += size;
    }
    return groups;
  }

  function buildLinear(list) {
    let s = '';
    list.forEach((e, i) => {
      s += `${i === 0 ? 'if' : 'elseif'} op == ${e.id} then\n${e.body}\n`;
    });
    s += 'else\nERR("bad opcode")\nend';
    return s;
  }

  function buildDispatch(entries, topo) {
    if (topo === 0) return `if op > ${maxId} then ERR("bad opcode") end\n${buildTree(entries)}`;
    if (topo === 1) {
      const count = Math.min(entries.length, 3 + randInt(rng, 3));
      const groups = splitGroups(entries, count);
      let s = `if op > ${maxId} then ERR("bad opcode") end\n`;
      groups.forEach((g, i) => {
        const last = i === groups.length - 1;
        if (!last) s += `${i === 0 ? 'if' : 'elseif'} op <= ${g[g.length - 1].id} then\n${buildTree(g)}\n`;
        else s += `else\n${buildTree(g)}\nend`;
      });
      return s;
    }
    const count = Math.min(entries.length, Math.max(2, Math.ceil(entries.length / 6)));
    const groups = splitGroups(entries, count);
    let s = `if op > ${maxId} then ERR("bad opcode") end\n`;
    groups.forEach((g, i) => {
      const last = i === groups.length - 1;
      if (!last) s += `${i === 0 ? 'if' : 'elseif'} op <= ${g[g.length - 1].id} then\n${buildLinear(g)}\n`;
      else s += `else\n${buildLinear(g)}\nend`;
    });
    return s;
  }

  const acountTables = opMaps.map((opIds) => {
    const arr = new Array(OPCODES.length).fill(0);
    OPCODES.forEach((op) => {
      if (ARG_COUNTS[op] === undefined) throw new Error(`missing arg count for ${op}`);
      arr[opIds[op]] = ARG_COUNTS[op];
    });
    return '{' + arr.map((n, id) => `[${id}]=${n}`).join(',') + '}';
  });
  const acountLiteral = '{' + acountTables.join(',') + '}';
  const encLiteral = '{' + encParams.map((e) => `{${e.bits},${e.msb},${e.chi},${e.mask},${e.rev}}`).join(',') + '}';

  const liveCheck = strictAntiDebug ? 'if LIVE ~= nil and pc % 2048 == 0 then LIVE() end\n' : '';
  let dispatch = '';
  opMaps.forEach((opIds, vi) => {
    const hmap = {};
    for (const name of HANDLER_LOCAL_NAMES) {
      let repl;
      do {
        repl = `_h${vi}_${randInt(rng, 0x10000).toString(16).padStart(4, '0')}`;
      } while (used.has(repl));
      used.add(repl);
      hmap[name] = repl;
    }
    const entries = shuffle(
      OPCODES.map((op) => {
        let body = mutateHandler(handlers[op], op, rng);
        body = shuffleHandlerReads(body, rng);
        return {
          id: opIds[op],
          body: mangle(body, hmap),
          w: OP_WEIGHTS[op] || 1,
        };
      }),
      rng
    ).sort((a, b) => a.id - b.id);
    const tree = buildDispatch(entries, vi % 3);
    dispatch += `${vi === 0 ? 'if' : 'elseif'} vmId == ${vi} then\nwhile true do\n${liveCheck}local ins = code[pc]\nif not ins then ERR("bad pc") end\npc = pc + 1\nlocal op = ins[1]\n${tree}\nend\n`;
  });
  dispatch += 'else\nERR("bad vm")\nend';
  if (vmSharding) {
    dispatch = `local function exec(pr, regs, code, consts, ups, pc, state, btab, skey, vmId)\nlocal multi = 0\n${dispatch}\nend\nreturn exec(pr, regs, code, consts, ups, pc, state, btab, skey, vmId)`;
  }

  let code = vm;
  code = code.split('@DISPATCH@').join(dispatch);
  code = code.split('@ANTI@').join(antiDebug ? buildAntiDebug(globals, trapMode, strictAntiDebug) : '');
  code = code.split('@TRAPINT@').join(trapMode === 'crash' ? 'TRAP()' : 'ERR("integrity check failed")');
  const miniPerm = shuffle([0, 1, 2, 3, 4], rng);
  const mMini = { PUSH: miniPerm[0], ADD: miniPerm[1], MOD: miniPerm[2], STORE: miniPerm[3], HALT: miniPerm[4] };
  const mrand = () => Math.floor(rng() * 0x100000000) >>> 0;
  const miniCode = [];
  [seed1, seed2, chk].forEach((value, idx) => {
    const a = mrand();
    const b = mrand();
    const c = (value - a - b + 8589934592) % 4294967296;
    miniCode.push(
      `{${mMini.PUSH},${a}}`, `{${mMini.PUSH},${b}}`, `{${mMini.ADD}}`,
      `{${mMini.PUSH},${c}}`, `{${mMini.ADD}}`, `{${mMini.PUSH},4294967296}`,
      `{${mMini.MOD}}`, `{${mMini.STORE},${idx + 1}}`
    );
  });
  miniCode.push(`{${mMini.HALT}}`);
  const mcodeLiteral = '{' + miniCode.join(',') + '}';

  code = code.split('@NBYTES@').join(String(nbytes));
  code = code.split('@MCODE@').join(mcodeLiteral);
  code = code.split('@MPUSH@').join(String(mMini.PUSH));
  code = code.split('@MADD@').join(String(mMini.ADD));
  code = code.split('@MMOD@').join(String(mMini.MOD));
  code = code.split('@MSTORE@').join(String(mMini.STORE));
  code = code.split('@ACOUNT@').join(acountLiteral);
  code = code.split('@ENC@').join(encLiteral);
  code = mangle(code, map);
  if (numberObfuscation) code = obfuscateNumbers(code, rng);
  code = code.split('@__GLOBALS__@').join(buildGlobalsCode(globals, map));
  code = code.split('@__DATA__@').join(buildDataCode(dataWords, map));
  code = code.split('@__HMAC__@').join(buildHmacCode(hmacTags || [], map));
  const strs = encryptRuntimeStrings(code, rng, map.STRS);
  code = strs.code;
  code = code.split('@__SDATA__@').join(strs.poolLiteral);
  code = code.split('@__SKEY__@').join(String(strs.skey));
  code = code.split('@__EMPTYSTR__@').join('""');
  code = code.split('@__CH__@').join(chTableLiteral());
  return code;
}

function mbaPass(protos, rng) {
  for (const proto of protos) {
    const code = proto.code;
    const labels = [];
    for (const inst of code) {
      for (const a of inst.args) if (a instanceof Label) labels.push(a);
    }
    const newCode = [];
    const map = new Array(code.length);
    for (let i = 0; i < code.length; i++) {
      const inst = code[i];
      map[i] = newCode.length;
      if (inst.op === 'LOADI' && inst.args[1] >= 16) {
        const d = inst.args[0];
        const k = inst.args[1];
        const a = 1 + randInt(rng, k - 1);
        const b = k - a;
        newCode.push({ op: 'LOADI', args: [d, a] });
        newCode.push({ op: 'ADDI', args: [d, d, b] });
        if (rng() < 0.5) {
          const c = 2 + randInt(rng, 6);
          newCode.push({ op: 'MULI', args: [d, d, c] });
          newCode.push({ op: 'IDIVI', args: [d, d, c] });
        }
      } else {
        newCode.push(inst);
      }
    }
    const unique = new Set(labels);
    const remap = new Map();
    for (const lbl of unique) remap.set(lbl, lbl.pos);
    for (const lbl of unique) lbl.pos = map[remap.get(lbl)];
    proto.code = newCode;
  }
}

function applySlotOffsets(protos, rng, vmSalts) {
  for (const proto of protos) {
    const salt = vmSalts ? vmSalts[proto.vmId] : 0;
    const off = randInt(rng, 64) + salt;
    proto.slotOffset = off;
    if (off === 0) continue;
    for (const inst of proto.code) {
      const regs = REG_OPERANDS[inst.op];
      if (!regs) continue;
      for (const idx of regs) inst.args[idx] += off;
    }
  }
  for (const proto of protos) {
    if (!proto.parent) continue;
    const poff = proto.parent.slotOffset || 0;
    if (poff === 0) continue;
    for (const up of proto.upvals) {
      if (up.kind === 0) up.idx += poff;
    }
  }
}

function shuffleConstants(proto, rng) {
  const n = proto.consts.length;
  if (n < 2) return;
  const perm = [];
  for (let i = 0; i < n; i++) perm.push(i);
  for (let i = n - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const map = new Array(n);
  const next = new Array(n);
  for (let ni = 0; ni < n; ni++) {
    map[perm[ni]] = ni + 1;
    next[ni] = proto.consts[perm[ni]];
  }
  for (const inst of proto.code) {
    const idxs = CONST_OPERANDS[inst.op];
    if (!idxs) continue;
    for (const idx of idxs) inst.args[idx] = map[inst.args[idx] - 1];
  }
  proto.consts = next;
}

function shuffleProtos(protos, rng) {
  const n = protos.length;
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  for (let i = n - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const used = new Set();
  const ids = new Array(n);
  for (let i = 0; i < n; i++) {
    let id;
    do {
      id = 1 + randInt(rng, 0x3ffffffe);
    } while (used.has(id));
    used.add(id);
    ids[i] = id;
  }
  const oldToId = new Array(n);
  const reordered = order.map((oldIdx, newIdx) => {
    oldToId[oldIdx] = ids[newIdx];
    const p = protos[oldIdx];
    p.fnId = ids[newIdx];
    return p;
  });
  for (const proto of reordered) {
    for (const inst of proto.code) {
      if (inst.op === 'CLOSURE') inst.args[1] = oldToId[inst.args[1] - 1];
    }
  }
  return { protos: reordered, mainId: oldToId[0] };
}

function minifyLua(src) {
  const n = src.length;
  let i = 0;
  let out = '';
  let prev = null;
  const multiOps = ['...', '..=', '//=', '==', '~=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '^=', '//', '..', '->', '::'];
  const wordStart = (c) => /[A-Za-z0-9_]/.test(c);
  const isWordChar = (c) => /[A-Za-z0-9_]/.test(c);
  function push(tok) {
    if (prev) {
      const last = prev[prev.length - 1];
      const first = tok[0];
      let need = false;
      if (isWordChar(last) && wordStart(first)) need = true;
      if (last === '-' && first === '-') need = true;
      if (/[0-9]/.test(last) && first === '.') need = true;
      if (last === '.' && first === '.') need = true;
      if (last === '[' && first === '[') need = true;
      if (need) out += ' ';
    }
    out += tok;
    prev = tok;
  }
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\v') {
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      push(src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '[') {
      const m = /^\[(=*)\[/.exec(src.slice(i, i + 16));
      if (m) {
        const close = ']' + m[1] + ']';
        const end = src.indexOf(close, i + m[0].length);
        if (end >= 0) {
          push(src.slice(i, end + close.length));
          i = end + close.length;
          continue;
        }
      }
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      push(src.slice(i, j));
      i = j;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      if (src[j] === '0' && (src[j + 1] === 'x' || src[j + 1] === 'X')) {
        j += 2;
        while (j < n && /[0-9a-fA-F_]/.test(src[j])) j++;
      } else {
        while (j < n && /[0-9_]/.test(src[j])) j++;
        if (src[j] === '.' && src[j + 1] !== '.') {
          j++;
          while (j < n && /[0-9_]/.test(src[j])) j++;
        }
        if (src[j] === 'e' || src[j] === 'E') {
          let k = j + 1;
          if (src[k] === '+' || src[k] === '-') k++;
          if (/[0-9]/.test(src[k] || '')) {
            j = k;
            while (j < n && /[0-9_]/.test(src[j])) j++;
          }
        }
      }
      push(src.slice(i, j));
      i = j;
      continue;
    }
    let op = null;
    for (const o of multiOps) {
      if (src.startsWith(o, i)) { op = o; break; }
    }
    if (!op) op = c;
    push(op);
    i += op.length;
  }
  return out;
}

function wrapLayers(code, layers, rng) {
  let out = code;
  for (let i = 0; i < layers; i++) {
    const tbl = '_0x' + randInt(rng, 0x10000).toString(16).padStart(4, '0');
    const key = 1 + randInt(rng, 0xffff);
    const a = 1 + randInt(rng, 0xffff);
    const keyExpr = `(0x${(key + a).toString(16)}-0x${a.toString(16)})`;
    out = `return(function(...)local ${tbl}={}${tbl}[${keyExpr}]=function(...)\n${out}\nend;return ${tbl}[${keyExpr}](...)end)(...)`;
  }
  return out;
}

function outlineChunk(chunk) {
  const fn = { type: 'Function', params: [], isVararg: true, body: chunk.body };
  const call = { type: 'Call', callee: fn, method: null, args: [{ type: 'Vararg' }] };
  return { type: 'Chunk', body: [{ type: 'Return', values: [call] }] };
}

function transformTree(node, rng, opt) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) node[i] = transformTree(node[i], rng, opt);
    return node;
  }
  if (node.__lock) return node;
  if (node.type === 'Number') {
    if (opt.transforms && Number.isInteger(node.value) && node.value >= 256 && node.value <= 0x7fffffff) {
      const a = 1 + Math.floor(rng() * Math.min(255, node.value - 1));
      const b = node.value - a;
      const c = 2 + Math.floor(rng() * 6);
      return {
        type: 'Binary',
        op: '//',
        left: {
          type: 'Binary',
          op: '*',
          left: {
            type: 'Binary',
            op: '+',
            left: { type: 'Number', value: a, __lock: true },
            right: { type: 'Number', value: b, __lock: true },
          },
          right: { type: 'Number', value: c, __lock: true },
        },
        right: { type: 'Number', value: c, __lock: true },
      };
    }
    return node;
  }
  if (node.type === 'String') {
    if (opt.transforms && node.value.length >= 8) {
      const s = node.value;
      const pieces = [];
      let idx = 0;
      while (idx < s.length) {
        const len = 1 + Math.floor(rng() * Math.min(5, s.length - idx));
        pieces.push(s.slice(idx, idx + len));
        idx += len;
      }
      if (pieces.length > 1) {
        let expr = { type: 'String', value: pieces[0] };
        for (let i = 1; i < pieces.length; i++) {
          expr = { type: 'Binary', op: '..', left: expr, right: { type: 'String', value: pieces[i] } };
        }
        return expr;
      }
    }
    return node;
  }
  const isFunc = node.type === 'Function';
  for (const key of Object.keys(node)) {
    if (key === 'type' || key === '__noOutline') continue;
    const val = node[key];
    if (val && typeof val === 'object') node[key] = transformTree(val, rng, opt);
  }
  if (isFunc && opt.outline && !node.__noOutline && node.body.length >= 2) {
    const inner = {
      type: 'Function',
      params: node.params.slice(),
      isVararg: node.isVararg,
      body: node.body,
      __noOutline: true,
    };
    const args = node.params.map((p) => ({ type: 'Name', name: p }));
    if (node.isVararg) args.push({ type: 'Vararg' });
    const call = {
      type: 'Call',
      callee: { type: 'Paren', expr: inner },
      method: null,
      args,
    };
    node.body = [{ type: 'Return', values: [call] }];
  }
  return node;
}

function resolveOptions(options) {
  const presetName = options.preset || 'max';
  const preset = PRESETS[presetName];
  if (!preset) throw new Error(`unknown preset '${presetName}'`);
  const opt = { ...preset };
  if (options.flatten !== undefined) opt.flatten = !!options.flatten;
  if (options.flatten === undefined && options.cff !== undefined) opt.flatten = !!options.cff;
  if (options.junk !== undefined) opt.junk = !!options.junk;
  if (options.antiDebug !== undefined) opt.antiDebug = !!options.antiDebug;
  opt.strictAntiDebug = !!options.strictAntiDebug;
  opt.outline = options.outline !== undefined ? !!options.outline : true;
  opt.transforms = options.transforms !== undefined ? !!options.transforms : true;
  opt.minify = options.minify !== undefined ? !!options.minify : true;
  opt.numberObfuscation = options.numberObfuscation !== undefined ? !!options.numberObfuscation : true;
  opt.vmSharding = !!options.vmSharding;
  opt.cffNest = options.cffNest !== undefined ? Number(options.cffNest) : 1;
  if (!Number.isFinite(opt.cffNest)) opt.cffNest = 1;
  opt.cffNest = Math.max(0, Math.min(8, Math.floor(opt.cffNest)));
  opt.cffCoverage = options.cffCoverage !== undefined ? Number(options.cffCoverage) : 100;
  if (!Number.isFinite(opt.cffCoverage)) opt.cffCoverage = 100;
  opt.cffCoverage = Math.max(0, Math.min(100, Math.floor(opt.cffCoverage)));
  opt.cffMaxInstrs = options.cffMaxInstrs !== undefined ? Number(options.cffMaxInstrs) : 0;
  if (!Number.isFinite(opt.cffMaxInstrs)) opt.cffMaxInstrs = 0;
  opt.cffMaxInstrs = Math.max(0, Math.floor(opt.cffMaxInstrs));
  let expand = options.expand !== undefined ? Number(options.expand) : (preset.expand || 0);
  if (!Number.isFinite(expand)) expand = 0;
  opt.expand = Math.max(0, Math.min(4 * 1024 * 1024, Math.floor(expand)));
  opt.layers = options.layers !== undefined ? Number(options.layers) : 2;
  if (!Number.isFinite(opt.layers)) opt.layers = 2;
  opt.layers = Math.max(0, Math.min(6, Math.floor(opt.layers)));
  opt.pools = options.pools !== undefined ? Number(options.pools) : 3;
  if (!Number.isFinite(opt.pools)) opt.pools = 3;
  opt.pools = Math.max(1, Math.min(8, Math.floor(opt.pools)));
  if (options.vms !== undefined) opt.vms = Number(options.vms);
  if (!Number.isFinite(opt.vms)) opt.vms = 1;
  opt.vms = Math.max(1, Math.min(8, Math.floor(opt.vms)));
  opt.trap = options.trap || 'error';
  if (opt.trap !== 'error' && opt.trap !== 'crash') {
    throw new Error(`unknown trap mode '${opt.trap}' (expected error or crash)`);
  }
  return opt;
}

function obfuscate(source, options = {}) {
  const opt = resolveOptions(options);
  const seedStr = options.seed != null ? String(options.seed) : crypto.randomBytes(8).toString('hex');
  const seedRng = () => makeRng(hashString(seedStr + ':relaph'));
  let ast = Parser.fromSource(source).parseChunk();
  const macroResult = expandMacros(ast, source, seedRng());
  ast = macroResult.ast;
  ast = transformTree(ast, seedRng(), opt);
  if (opt.outline) ast = outlineChunk(ast);

  const pass1 = new Compiler({ rng: seedRng(), junk: opt.junk, collecting: true }).compile(ast);
  const capturedByProto = pass1.map((p) => p.capturedSlots);

  const rng = seedRng();
  const protos = new Compiler({ rng, junk: opt.junk, capturedByProto, collecting: false }).compile(ast);

  mbaPass(protos, rng);
  const globals = collectGlobals(protos, opt.antiDebug, opt.strictAntiDebug);
  const vmSalts = [];
  for (let vi = 0; vi < opt.vms; vi++) vmSalts.push(randInt(rng, 32));
  for (const proto of protos) proto.vmId = randInt(rng, opt.vms);
  applySlotOffsets(protos, rng, vmSalts);
  if (opt.flatten) {
    for (const proto of protos) {
      if (opt.cffMaxInstrs > 0 && proto.code.length > opt.cffMaxInstrs) continue;
      if (opt.cffCoverage < 100 && randInt(rng, 100) >= opt.cffCoverage) continue;
      flattenProto(proto, rng, opt.cffNest);
    }
  }
  for (const proto of protos) shuffleConstants(proto, rng);
  const shuffled = shuffleProtos(protos, rng);
  const finalProtos = shuffled.protos;
  const mainId = shuffled.mainId;
  const usedFnIds = new Set(finalProtos.map((p) => p.fnId));
  const decoyCountBefore = finalProtos.length;
  let remainingExpand = opt.expand;
  while (remainingExpand > 0) {
    const size = Math.min(remainingExpand, 2048 + randInt(rng, 4096));
    const rawBytes = new Array(size);
    for (let i = 0; i < size; i++) rawBytes[i] = randInt(rng, 256);
    let fid;
    do {
      fid = 1 + randInt(rng, 0x3ffffffe);
    } while (usedFnIds.has(fid));
    usedFnIds.add(fid);
    const nins = 1 + randInt(rng, 4096);
    const flat = randInt(rng, 2);
    const upvals = [];
    const nup = randInt(rng, 4);
    for (let j = 0; j < nup; j++) upvals.push({ kind: randInt(rng, 2), idx: randInt(rng, 64) });
    const btab = [];
    const nbtab = 1 + randInt(rng, 8);
    for (let j = 0; j < nbtab; j++) btab.push({ state: randInt(rng, 0x3fffffff), toff: 1 + randInt(rng, nins) });
    const consts = [];
    const nconst = randInt(rng, 3);
    for (let j = 0; j < nconst; j++) {
      const bytes = [];
      for (let k = 0; k < 8; k++) bytes.push(randInt(rng, 256));
      const p1 = 1 + randInt(rng, opt.pools);
      let p2 = 1 + randInt(rng, opt.pools);
      if (opt.pools > 1 && p2 === p1) p2 = 1 + (p2 % opt.pools);
      consts.push({ p1, p2, key: randInt(rng, 256), split: 1 + randInt(rng, 7), bytes });
    }
    finalProtos.push({
      decoy: true,
      fnId: fid,
      vmId: randInt(rng, opt.vms),
      maxLocals: 1 + randInt(rng, 32),
      slotOffset: randInt(rng, 64),
      nparams: randInt(rng, 4),
      isVararg: randInt(rng, 2) === 1,
      flat,
      entryState: flat ? 1 + randInt(rng, 0x3ffffffe) : 0,
      stateKey: flat ? 1 + randInt(rng, 0x3ffffffe) : 0,
      upvals,
      btab,
      consts,
      rawBytes,
      nins,
    });
    remainingExpand -= size;
  }
  const decoyProtos = finalProtos.length - decoyCountBefore;

  const opMaps = [];
  const encParams = [];
  for (let vi = 0; vi < opt.vms; vi++) {
    const ids = shuffle(OPCODES.map((_, i) => i), rng);
    const map = {};
    OPCODES.forEach((name, i) => { map[name] = ids[i]; });
    opMaps.push(map);
    encParams.push({
      bits: 5 + randInt(rng, 4),
      msb: randInt(rng, 2),
      chi: randInt(rng, 2),
      mask: randInt(rng, 256),
      rev: randInt(rng, 2),
    });
  }

  const rand32 = () => Math.floor(rng() * 0x100000000) >>> 0;
  const seed1 = rand32();
  const seed2 = rand32();
  const blob = serializeBlob(finalProtos, opMaps, mainId, seed1, seed2, opt.pools, rng, encParams, options.watermark);
  const inner = chacha20Bytes(blob, seed1);
  const outer = chacha20Bytes(inner, seed2);
  const chk = checksumBytes(outer, seed2);
  const hmacKey = deriveHmacKey(seed1, seed2, chk);
  const hmacTags = hmacBlockTags(outer, hmacKey, 4096);
  const words = packWords(outer);

  const code = buildRuntime({
    dataWords: words,
    nbytes: outer.length,
    seed1,
    seed2,
    chk,
    opMaps,
    encParams,
    rng,
    antiDebug: opt.antiDebug,
    strictAntiDebug: opt.strictAntiDebug,
    globals,
    trapMode: opt.trap,
    vmSharding: opt.vmSharding,
    hmacTags,
    numberObfuscation: opt.numberObfuscation,
  });

  const wrapped = opt.layers > 0 ? wrapLayers(code, opt.layers, rng) : code;
  const outCode = HEADER + (opt.minify ? minifyLua(wrapped) : wrapped);

  return {
    code: outCode,
    seed: seedStr,
    options: opt,
    stats: {
      protos: finalProtos.length,
      instructions: finalProtos.reduce((s, p) => s + (p.code ? p.code.length : 0), 0),
      blobBytes: blob.length,
      outputBytes: Buffer.byteLength(outCode, 'utf8'),
      vms: opt.vms,
      flattened: opt.flatten,
      globals: globals.entries.length,
      macros: macroResult.count,
      vmSharding: opt.vmSharding,
      cffNest: opt.cffNest,
      cffCoverage: opt.cffCoverage,
      cffMaxInstrs: opt.cffMaxInstrs,
      decoyProtos,
      expand: opt.expand,
      layers: opt.layers,
    },
  };
}

module.exports = { obfuscate, OPCODES, PRESETS };
