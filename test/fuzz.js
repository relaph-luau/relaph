'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { obfuscate } = require('../src/emitter');

const root = path.join(__dirname, '..');
const localLuau = path.join(root, 'tools', 'luau', process.platform === 'win32' ? 'luau.exe' : 'luau');
const luau = process.env.LUAU || (fs.existsSync(localLuau) ? localLuau : 'luau');
const outDir = path.join(__dirname, 'out-fuzz');
fs.mkdirSync(outDir, { recursive: true });

function run(file) {
  const r = spawnSync(luau, [file], { encoding: 'latin1', timeout: 60000 });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error) : null };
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

function genProgram(seed, size) {
  const rng = makeRng(seed);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const lines = [];
  const nv = 5;
  for (let i = 0; i < nv; i++) lines.push(`local v${i} = ${ri(1, 30)}`);
  lines.push('local t = { 0, 0, 0 }');
  lines.push('local function mix(a, b) return (a * 3 + b - 1) % 97 end');
  for (let s = 0; s < size; s++) {
    const i = ri(0, nv - 1);
    const j = ri(0, nv - 1);
    const k = ri(1, 9);
    switch (ri(0, 11)) {
      case 0:
        lines.push(`v${i} = (v${i} + ${k}) % 89`);
        break;
      case 1:
        lines.push(`v${i} = (v${i} * ${ri(2, 5)} + ${k}) % 97`);
        break;
      case 2:
        lines.push(`v${i} = v${i} - ${k}`);
        break;
      case 3:
        lines.push(`if v${i} % 2 == 0 then v${i} = v${i} + ${k} else v${i} = v${i} - 1 end`);
        break;
      case 4:
        lines.push(`for q = 1, ${ri(2, 5)} do v${i} = (v${i} + q) % 83 end`);
        break;
      case 5:
        lines.push(`v${i} = mix(v${i}, ${k})`);
        break;
      case 6:
        lines.push(`t[1 + (v${i} % 3)] = v${i}`);
        break;
      case 7:
        lines.push(`v${i}, v${j} = v${j} % 71, v${i} + ${k}`);
        break;
      case 8:
        lines.push(`while v${i} % 5 ~= 0 do v${i} = v${i} + 1 end`);
        break;
      case 9:
        lines.push(`local c = 0 for z = 1, ${ri(2, 4)} do c = c + z end v${i} = (v${i} + c) % 79`);
        break;
      case 10:
        lines.push(`do local w = v${i} + ${k} v${j} = (v${j} + w) % 73 end`);
        break;
      default:
        lines.push(`v${i} = (v${i} * v${j} + ${k}) % 61`);
        break;
    }
  }
  const prints = [];
  for (let i = 0; i < nv; i++) prints.push(`v${i}`);
  prints.push('t[1]', 't[2]', 't[3]');
  lines.push(`print("FZ", ${prints.join(', ')})`);
  return lines.join('\n') + '\n';
}

function genAdvanced(seed) {
  const rng = makeRng(seed);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const n = 6 + ri(0, 5);
  const k = ri(2, 9);
  const base = ri(10, 50);
  return `local function makeCounter(start)
  local n = start
  return function(step) n += step or 1 return n end, function() return n end
end
local inc, get = makeCounter(${base})
print("adv", inc(), inc(${k}), get())
local Vec = {}
Vec.__index = Vec
function Vec.new(x, y) return setmetatable({x=x, y=y}, Vec) end
function Vec:__add(o) return Vec.new(self.x + o.x, self.y + o.y) end
function Vec:__tostring() return "(" .. self.x .. "," .. self.y .. ")" end
local a, b = Vec.new(${ri(1,9)}, ${ri(1,9)}), Vec.new(${ri(1,9)}, ${ri(1,9)})
print("vec", tostring(a + b))
local items = {}
for i = 1, ${n} do items[i] = (i * ${k} + ${base}) % ${ri(40,90)} end
table.sort(items, function(x, y) return x > y end)
print("sort", table.concat(items, ","))
local co = coroutine.wrap(function()
  local acc = 0
  for i = 1, 4 do
    local v = coroutine.yield(i * ${k})
    acc += v or 0
  end
  return acc
end)
print("co", co(), co(), co(), co())
local ok, err = pcall(function() error("boom") end)
print("pcall", ok, string.find(err, "boom") ~= nil)
local t = { x = ${base}, y = ${k} }
setmetatable(t, { __index = function(_, key) return key .. ":" .. ${base} end })
print("idx", t.x, t.zzz)
local function var(a, ...)
  local cnt = select("#", ...)
  return cnt, a, ...
end
print("var", var(${k}, ${base}, nil, ${n}))
local s = ""
for i = 1, 3 do s ..= "[" .. (if i % 2 == 0 then "e" else "o") .. i .. "]" end
print("str", s, #s)
local iter = setmetatable({}, { __iter = function() local i = 0 return function() i += 1 if i <= 3 then return i, i * ${k} end end end })
local acc = 0
for i, v in iter do acc += v end
print("iter", acc)
`;
}

function genBig() {
  const lines = ['local total = 0'];
  for (let f = 0; f < 50; f++) {
    lines.push(`local function f${f}(x)`);
    lines.push('  local s = 0');
    lines.push(`  for i = 1, ${5 + (f % 7)} do s = (s + i * x + ${f}) % 100000 end`);
    lines.push('  return s');
    lines.push('end');
    lines.push(`total = (total + f${f}(${f + 1})) % 1000000007`);
  }
  lines.push('print("BIG", total)');
  return lines.join('\n') + '\n';
}

const presets = [
  { preset: 'fast' },
  { preset: 'balanced', pools: 4 },
  { preset: 'max' },
  { preset: 'max', pools: 5 },
];
let pass = 0;
let fail = 0;

function check(name, source, options) {
  const inPath = path.join(outDir, name + '.luau');
  const outPath = path.join(outDir, name + '.obf.luau');
  fs.writeFileSync(inPath, source, 'latin1');
  const orig = run(inPath);
  if (orig.error || orig.status !== 0) {
    fail++;
    console.log(`FAIL ${name} (native status ${orig.status})`);
    return;
  }
  let res;
  try {
    res = obfuscate(source, options);
  } catch (err) {
    fail++;
    console.log(`FAIL ${name} (obfuscate: ${err.message})`);
    return;
  }
  fs.writeFileSync(outPath, Buffer.from(res.code, 'latin1'));
  const got = run(outPath);
  if (got.error || got.status !== orig.status || got.stdout !== orig.stdout) {
    fail++;
    console.log(`FAIL ${name} (status ${got.status}, ${got.error || 'mismatch'})`);
    if (got.stderr) console.log(got.stderr.split('\n').slice(0, 3).join('\n'));
    return;
  }
  pass++;
  console.log(`PASS ${name} (${res.stats.instructions} insns, ${res.stats.outputBytes}B)`);
}

const count = 40;
for (let i = 0; i < count; i++) {
  const seed = 1000 + i * 37;
  const src = genProgram(seed, 22 + (i % 5) * 6);
  const opts = presets[i % presets.length];
  check(`fuzz-${i}`, src, { seed: 'fuzz-' + seed, ...opts });
}
for (let i = 0; i < 8; i++) {
  const seed = 7000 + i * 53;
  const opts = presets[i % presets.length];
  check(`adv-${i}`, genAdvanced(seed), { seed: 'adv-' + seed, ...opts });
}
check('big-stress', genBig(), { seed: 'big-stress', preset: 'max' });
check('big-stress-balanced', genBig(), { seed: 'big-stress-balanced', preset: 'balanced' });
check('big-stress-fast', genBig(), { seed: 'big-stress-fast', preset: 'fast' });

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
