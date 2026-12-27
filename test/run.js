'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { obfuscate } = require('../src/emitter');

const root = path.join(__dirname, '..');
const localLuau = path.join(root, 'tools', 'luau', process.platform === 'win32' ? 'luau.exe' : 'luau');
const luau = process.env.LUAU || (fs.existsSync(localLuau) ? localLuau : 'luau');
const samplesDir = path.join(__dirname, 'samples');
const outDir = path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });

function runLuau(file) {
  const r = spawnSync(luau, [file], { encoding: 'latin1', timeout: 60000 });
  return {
    status: r.status,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    error: r.error ? String(r.error) : null,
  };
}

function firstDiff(a, b) {
  const al = a.split('\n');
  const bl = b.split('\n');
  const n = Math.max(al.length, bl.length);
  for (let i = 0; i < n; i++) {
    if (al[i] !== bl[i]) {
      return `line ${i + 1}:\n  expected: ${JSON.stringify(al[i])}\n  actual:   ${JSON.stringify(bl[i])}`;
    }
  }
  return '';
}

const args = process.argv.slice(2);
const only = args.find((a) => !a.startsWith('-'));
const configs = [
  { name: 'max-a', seed: 'relaph-seed-a', opts: {} },
  { name: 'max-b', seed: 'relaph-seed-b', opts: {} },
  { name: 'balanced', seed: 'relaph-seed-c', opts: { preset: 'balanced' } },
  { name: 'fast', seed: 'relaph-seed-d', opts: { preset: 'fast' } },
];
const files = fs.readdirSync(samplesDir).filter((f) => f.endsWith('.luau')).sort()
  .filter((f) => !only || f.includes(only));

let pass = 0;
let fail = 0;
for (const file of files) {
  const inPath = path.join(samplesDir, file);
  const src = fs.readFileSync(inPath).toString('latin1').replace(/^\u00ef\u00bb\u00bf/, '');
  const orig = runLuau(inPath);
  let fileOk = true;
  let msg = '';
  if (orig.error || orig.status !== 0) {
    fail++;
    console.log(`FAIL ${file} (original sample exited with status ${orig.status}${orig.error ? ', ' + orig.error : ''})`);
    console.log(orig.stdout + orig.stderr);
    continue;
  }
  for (const cfg of configs) {
    const t0 = Date.now();
    let res;
    try {
      res = obfuscate(src, { seed: cfg.seed + ':' + file, ...cfg.opts });
    } catch (err) {
      fileOk = false;
      msg += `  [${cfg.name}] obfuscate error: ${err.stack || err}\n`;
      break;
    }
    const outPath = path.join(outDir, file.replace(/\.luau$/, '.' + cfg.name + '.obf.luau'));
    fs.writeFileSync(outPath, Buffer.from(res.code, 'latin1'));
    const got = runLuau(outPath);
    const ms = Date.now() - t0;
    if (got.error) {
      fileOk = false;
      msg += `  [${cfg.name}] runtime error: ${got.error}\n`;
    } else if (got.status !== orig.status) {
      fileOk = false;
      msg += `  [${cfg.name}] exit status ${got.status}, expected ${orig.status}\n${got.stdout}\n${got.stderr}\n`;
    } else if (got.stdout !== orig.stdout) {
      fileOk = false;
      msg += `  [${cfg.name}] output mismatch\n${firstDiff(orig.stdout, got.stdout)}\n`;
    } else {
      msg += `  [${cfg.name}] ok (${res.stats.instructions} insns, vms=${res.stats.vms}, flat=${res.stats.flattened}, ${res.stats.outputBytes}B, ${ms}ms)\n`;
    }
  }
  if (fileOk) {
    pass++;
    console.log(`PASS ${file}`);
    if (args.includes('-v')) console.log(msg);
  } else {
    fail++;
    console.log(`FAIL ${file}`);
    console.log(msg);
    if (orig.status !== 0) console.log(`  (original status ${orig.status}) ${orig.stdout}\n${orig.stderr}`);
  }
}

if (!only) {
  const src = fs.readFileSync(path.join(samplesDir, '01_basic.luau')).toString('latin1');
  const a = obfuscate(src, { seed: 'meta', watermark: 'wm-secret-123' });
  const b = obfuscate(src, { seed: 'meta', watermark: 'wm-secret-123' });
  const c = obfuscate(src, { seed: 'meta-other', watermark: 'wm-secret-123' });
  const metaChecks = [];
  metaChecks.push(['deterministic build', a.code === b.code]);
  metaChecks.push(['different seeds differ', a.code !== c.code]);
  metaChecks.push(['watermark hidden', !a.code.includes('wm-secret-123')]);
  const tiny = obfuscate('print("hi")', { seed: 'meta-size', preset: 'max' });
  metaChecks.push(['tiny input expands past 500 KB', tiny.stats.outputBytes > 500 * 1024 && tiny.stats.decoyProtos > 0 && tiny.stats.layers === 2]);

  let tampered = null;
  const dataLine = /([A-Za-z_][A-Za-z0-9_]*\[\d+\]=\{)(\d+)/;
  const dm = dataLine.exec(a.code);
  if (dm) {
    const changed = dm[1] + String((Number(dm[2]) + 1) % 4294967296);
    tampered = a.code.slice(0, dm.index) + changed + a.code.slice(dm.index + dm[0].length);
  }
  let tamperRejected = false;
  if (tampered) {
    const tp = path.join(outDir, 'tampered.obf.luau');
    fs.writeFileSync(tp, Buffer.from(tampered, 'latin1'));
    const r = runLuau(tp);
    tamperRejected = r.status !== 0;
  }
  metaChecks.push(['tamper rejected', tamperRejected]);

  const orig01 = runLuau(path.join(samplesDir, '01_basic.luau'));
  const sharded = obfuscate(src, { seed: 'meta-shard', preset: 'max', vmSharding: true, cffNest: 2, cffCoverage: 70, cffMaxInstrs: 400 });
  const shardPath = path.join(outDir, 'shard.obf.luau');
  fs.writeFileSync(shardPath, Buffer.from(sharded.code, 'latin1'));
  const shardRes = runLuau(shardPath);
  metaChecks.push(['vm sharding and cff tuning run', shardRes.status === 0 && shardRes.stdout === orig01.stdout]);

  const macroSrc = [
    'if not RPH_OBFUSCATED then',
    '  RPH_ENCRYPT = function(x) return x end',
    '  RPH_ENCNUM = function(x) return x end',
    '  RPH_ENCBUF = function(x) return buffer.fromstring(x) end',
    '  RPH_CRASH = function() end',
    '  RPH_LINE = 0',
    'end',
    'local s = RPH_ENCRYPT("meta-secret-string")',
    'local n = RPH_ENCNUM(123.5)',
    'local b = RPH_ENCBUF("meta-secret-buffer")',
    'print("M", s, n, buffer.tostring(b), RPH_LINE)',
    'if false then RPH_CRASH() end',
  ].join('\n') + '\n';
  const macroRes = obfuscate(macroSrc, { seed: 'meta-macro', preset: 'max' });
  const macroPath = path.join(outDir, 'macro.obf.luau');
  fs.writeFileSync(macroPath, Buffer.from(macroRes.code, 'latin1'));
  const macroRun = runLuau(macroPath);
  const macroOutOk = macroRun.status === 0 && macroRun.stdout.includes('M\tmeta-secret-string\t123.5\tmeta-secret-buffer\t11');
  const macroHidden = !macroRes.code.includes('meta-secret-string') && !macroRes.code.includes('meta-secret-buffer');
  metaChecks.push(['compile-time macros run and hide literals', macroOutOk && macroHidden]);

  const guarded = obfuscate(src, { seed: 'meta-guard', preset: 'max' });
  const guardedStrict = obfuscate(src, { seed: 'meta-strict', preset: 'max', strictAntiDebug: true });

  const gp = path.join(outDir, 'guard-strict.obf.luau');
  fs.writeFileSync(gp, Buffer.from('getgenv = {}\n' + guardedStrict.code, 'latin1'));
  const gr = runLuau(gp);
  metaChecks.push(['exploit environment trap (strict)', gr.status !== 0]);

  const ep = path.join(outDir, 'executor-env.obf.luau');
  fs.writeFileSync(ep, Buffer.from('getgenv = {}\nrequest = function() end\n' + guarded.code, 'latin1'));
  const er = runLuau(ep);
  metaChecks.push(['executor environment runs (safe mode)', er.status === 0 && er.stdout === orig01.stdout]);

  const forbidden = [
    'getfenv(', 'bit32.bxor(', 'bit32.band(', 'string.char(', 'string.byte(', 'table.concat(',
    'tonumber(', 'tostring(', 'loadstring(', 'hello from relaph',
  ];
  metaChecks.push(['no env-log hook calls', forbidden.every((s) => !guardedStrict.code.includes(s))]);

  const prelude1 = [
    'local _rt = table',
    'local table = {}',
    'for k, v in pairs(_rt) do table[k] = v end',
    'local _bk = bit32',
    'local bit32 = {}',
    'for k, v in pairs(_bk) do bit32[k] = v end',
    'local _rs = string',
    'local string = {}',
    'for k, v in pairs(_rs) do string[k] = v end',
    'local _gf = getfenv',
    'local function getfenv(...) print("HOOK_GETFENV") return _gf(...) end',
    'local _bx = bit32.bxor',
    'bit32.bxor = function(...) print("HOOK_BXOR") return _bx(...) end',
    'local _sc = string.char',
    'string.char = function(...) print("HOOK_CHAR") return _sc(...) end',
    'local _tc = table.concat',
    'table.concat = function(...) print("HOOK_CONCAT") return _tc(...) end',
  ].join('\n') + '\n';
  const hp1 = path.join(outDir, 'hooked1.obf.luau');
  fs.writeFileSync(hp1, Buffer.from(prelude1 + guardedStrict.code, 'latin1'));
  const hr1 = runLuau(hp1);
  metaChecks.push([
    'classic env-log hooks trapped before use (strict)',
    hr1.status !== 0 && !hr1.stdout.includes('HOOK_') && !hr1.stderr.includes('HOOK_'),
  ]);

  metaChecks.push(['clean environment passes checks', orig01.status === 0]);
  const sp = path.join(outDir, 'strict-clean.obf.luau');
  fs.writeFileSync(sp, Buffer.from(guardedStrict.code, 'latin1'));
  const sr = runLuau(sp);
  metaChecks.push(['strict clean environment passes checks', sr.status === 0 && sr.stdout === orig01.stdout]);

  const robloxGood = [
    'local game = setmetatable({}, {__roblox = true})',
    'local workspace = setmetatable({}, {__roblox = true})',
    'local function typeof(v)',
    '  local mt = getmetatable(v)',
    '  if type(v) == "table" and mt and mt.__roblox then return "Instance" end',
    '  return type(v)',
    'end',
  ].join('\n') + '\n';
  const rp = path.join(outDir, 'roblox-good.obf.luau');
  fs.writeFileSync(rp, Buffer.from(robloxGood + guarded.code, 'latin1'));
  const rr = runLuau(rp);
  metaChecks.push(['table-based fake roblox environment trapped', rr.status !== 0]);

  const robloxBad = [
    'local game = {}',
    'local function typeof(v) return type(v) end',
  ].join('\n') + '\n';
  const rbp = path.join(outDir, 'roblox-bad.obf.luau');
  fs.writeFileSync(rbp, Buffer.from(robloxBad + guarded.code, 'latin1'));
  const rbr = runLuau(rbp);
  metaChecks.push(['faked roblox environment trapped', rbr.status !== 0]);

  const proxyFake = [
    'local game = newproxy(true)',
    'local workspace = newproxy(true)',
    'local gmt = getmetatable(game)',
    'gmt.__index = function() return setmetatable({}, {}) end',
    'gmt.__namecall = function() return setmetatable({}, {}) end',
    'local wmt = getmetatable(workspace)',
    'wmt.__index = function() return nil end',
    'local function typeof(v)',
    '  if v == game or v == workspace then return "Instance" end',
    '  return type(v)',
    'end',
  ].join('\n') + '\n';
  const pfp = path.join(outDir, 'roblox-proxy.obf.luau');
  fs.writeFileSync(pfp, Buffer.from(proxyFake + guarded.code, 'latin1'));
  const pfr = runLuau(pfp);
  metaChecks.push(['userdata logging proxy environment trapped', pfr.status !== 0]);

  const robloxRealish = [
    'local workspace = newproxy(true)',
    'local players = newproxy(true)',
    'local game = newproxy(true)',
    'local function setup(ud, kind)',
    '  local mt = getmetatable(ud)',
    '  mt.__index = function(self, k)',
    '    if k == "Workspace" then return workspace end',
    '    if k == "Players" then return players end',
    '    if k == "GetService" then',
    '      return function(self2, svc)',
    '        if svc == "Workspace" then return workspace end',
    '        if svc == "Players" then return players end',
    '        return nil',
    '      end',
    '    end',
    '    if k == "Name" then return kind end',
    '    return nil',
    '  end',
    'end',
    'setup(game, "Game")',
    'setup(workspace, "Workspace")',
    'setup(players, "Players")',
    'local function typeof(v)',
    '  if v == game or v == workspace or v == players then return "Instance" end',
    '  return type(v)',
    'end',
  ].join('\n') + '\n';
  const rrp = path.join(outDir, 'roblox-realish.obf.luau');
  fs.writeFileSync(rrp, Buffer.from(robloxRealish + guarded.code, 'latin1'));
  const rrr = runLuau(rrp);
  metaChecks.push(['userdata roblox-like environment passes checks', rrr.status === 0 && rrr.stdout === orig01.stdout]);

  const prelude2 = [
    'local _rt = table',
    'local table = {}',
    'for k, v in pairs(_rt) do table[k] = v end',
    'local _u = table.unpack',
    'table.unpack = function(...) print("HOOK_UNPACK") return _u(...) end',
    'local _p = table.pack',
    'table.pack = function(...) print("HOOK_PACK") return _p(...) end',
  ].join('\n') + '\n';
  const hp2 = path.join(outDir, 'hooked2.obf.luau');
  fs.writeFileSync(hp2, Buffer.from(prelude2 + guardedStrict.code, 'latin1'));
  const hr2 = runLuau(hp2);
  metaChecks.push([
    'hooked pack/unpack trapped before use (strict)',
    hr2.status !== 0 && !hr2.stdout.includes('HOOK_') && !hr2.stderr.includes('HOOK_'),
  ]);

  for (const [name, ok] of metaChecks) {
    if (ok) { pass++; console.log(`PASS ${name}`); }
    else { fail++; console.log(`FAIL ${name}`); }
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
