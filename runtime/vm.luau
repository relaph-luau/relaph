local TY = type
local UNPACK = table.unpack
local PACK = table.pack
local SMETA = setmetatable
local NEXT = next
local GETMT = getmetatable
local RAWGET = rawget
local ERR = error
local function TRAP()
  while true do end
end
local GGET = {}
local GSET = {}
@__GLOBALS__@
local NBYTES = @NBYTES@
@ANTI@
local DATA = {}
@__DATA__@
local CH = @__CH__@
local ACOUNT = @ACOUNT@

local XT = {}
for a = 0, 15 do
  local row = {}
  for b = 0, 15 do
    local aa, bb, r, bit = a, b, 0, 1
    while aa > 0 or bb > 0 do
      local x, y = aa % 2, bb % 2
      if x ~= y then r = r + bit end
      aa = (aa - x) / 2
      bb = (bb - y) / 2
      bit = bit * 2
    end
    row[b + 1] = r
  end
  XT[a + 1] = row
end

local bytes = {}
local nw = 0
for ci = 1, #DATA do
  local chunk = DATA[ci]
  for wi = 1, #chunk do
    local w = chunk[wi]
    local b0 = w % 256
    w = (w - b0) / 256
    local b1 = w % 256
    w = (w - b1) / 256
    local b2 = w % 256
    w = (w - b2) / 256
    local b3 = w % 256
    bytes[nw + 1] = b0
    bytes[nw + 2] = b1
    bytes[nw + 3] = b2
    bytes[nw + 4] = b3
    nw = nw + 4
  end
end
local nbytes = NBYTES

local MCODE = @MCODE@
local MBOOT = {}
do
  local st = {}
  local sp = 0
  local mp = 1
  while true do
    local mi = MCODE[mp]
    mp = mp + 1
    local mo = mi[1]
    if mo == @MPUSH@ then
      sp = sp + 1
      st[sp] = mi[2]
    elseif mo == @MADD@ then
      local b = st[sp]
      local a = st[sp - 1]
      sp = sp - 1
      st[sp] = (a + b) % 4294967296
    elseif mo == @MMOD@ then
      local b = st[sp]
      local a = st[sp - 1]
      sp = sp - 1
      st[sp] = a % b
    elseif mo == @MSTORE@ then
      MBOOT[mi[2]] = st[sp]
      sp = sp - 1
    else
      break
    end
  end
end
local seed1 = MBOOT[1]
local seed2 = MBOOT[2]
local chk = MBOOT[3]
local h = seed2
for i = 1, nbytes do
  h = (h * 33 + bytes[i]) % 4294967296
end
if h ~= chk then
  @TRAPINT@
end

local function RC4DEC(buf, sd, n)
  local key = {}
  local st = sd
  for i = 1, 16 do
    st = (st * 1664525 + 1013904223) % 4294967296
    key[i] = (st // 16777216) % 256
  end
  local S = {}
  for i = 0, 255 do
    S[i] = i
  end
  local j = 0
  for i = 0, 255 do
    j = (j + S[i] + key[(i % 16) + 1]) % 256
    S[i], S[j] = S[j], S[i]
  end
  local ii, jj = 0, 0
  for k = 1, n do
    ii = (ii + 1) % 256
    jj = (jj + S[ii]) % 256
    S[ii], S[jj] = S[jj], S[ii]
    local kb = S[(S[ii] + S[jj]) % 256]
    local a = buf[k]
    local lo = XT[(a % 16) + 1][(kb % 16) + 1]
    local hi = XT[(a // 16) + 1][(kb // 16) + 1] * 16
    buf[k] = lo + hi
  end
end
RC4DEC(bytes, seed2, nbytes)
RC4DEC(bytes, seed1, nbytes)
local seed = seed1

local function XBYTE(v, kb)
  return XT[(v % 16) + 1][(kb % 16) + 1] + XT[(v // 16) + 1][(kb // 16) + 1] * 16
end

local function join(t, n)
  while n > 1 do
    local m = n // 2
    for i = 1, m do
      t[i] = t[i * 2 - 1] .. t[i * 2]
    end
    if n % 2 == 1 then
      t[m + 1] = t[n]
    end
    n = (n + 1) // 2
  end
  return t[1] or ""
end

local pos = 1
local function rv()
  local v, m = 0, 1
  while true do
    local b = bytes[pos]
    pos = pos + 1
    v = v + (b % 128) * m
    if b < 128 then return v end
    m = m * 128
  end
end

local cpool = {}
local cpoolN = {}

local nprotos = rv()
local mainId = rv()
local protos = {}
local PBYID = {}
for pi = 1, nprotos do
  local pid = rv()
  local maxLocals = rv()
  local slotOffset = rv()
  local nparams = rv()
  local isVararg = rv()
  local vmId = rv()
  local flat = rv()
  local entry = rv()
  local nup = rv()
  local ups = {}
  for j = 1, nup do
    local kind = rv()
    local idx = rv()
    ups[j] = {kind, idx}
  end
  local nbtab = rv()
  local btab = {}
  for j = 1, nbtab do
    local sid = rv()
    local toff = rv()
    btab[sid] = toff
  end
  local codelen = rv()
  local rawcode = {}
  for j = 1, codelen do
    rawcode[j] = bytes[pos]
    pos = pos + 1
  end
  local codeChk = rv()
  local nconst = rv()
  local consts = {}
  local ctag, cstart, clen = {}, {}, {}
  for j = 1, nconst do
    local tag = rv()
    ctag[j] = tag
    if tag == 1 or tag == 2 then
      local pool = rv()
      local cp = cpool[pool]
      if not cp then
        cp = {}
        cpool[pool] = cp
        cpoolN[pool] = 0
      end
      local startPos = cpoolN[pool] + 1
      cstart[j] = pool * 16777216 + startPos
      if tag == 1 then
        clen[j] = rv()
      else
        clen[j] = 8
      end
      for q = 1, clen[j] do
        cpoolN[pool] = cpoolN[pool] + 1
        local pp = cpoolN[pool]
        cp[pp] = (bytes[pos] + ((pp * 37 + pool * 53 + seed) % 256)) % 256
        pos = pos + 1
      end
    end
  end
  protos[pi] = {maxLocals, isVararg, ups, {}, consts, nparams, vmId, flat, entry, btab, ctag, cstart, clen, slotOffset, rawcode, pid, codeChk}
  PBYID[pid] = pi
end

bytes = nil
DATA = nil

local function DECODE(pr)
  local raw = pr[15]
  local fnid = pr[16]
  local vmId = pr[7]
  local ac = ACOUNT[vmId + 1]
  local len = #raw
  local hh = fnid % 4294967296
  for q = 1, len do
    hh = (hh * 33 + raw[q]) % 4294967296
  end
  if hh ~= pr[17] then ERR("integrity check failed") end
  local cpos = 1
  local ci = 0
  local code = {}
  while cpos <= len do
    local ra = (raw[cpos] - ((fnid * 37 + cpos * 131 + seed) % 256)) % 256
    local op = XBYTE(ra, (fnid * 53 + cpos * 97 + seed2) % 256)
    cpos = cpos + 1
    local n = ac[op]
    if n == nil then ERR("bad opcode") end
    ci = ci + 1
    local ins = {op}
    for q = 1, n do
      local v, m = 0, 1
      while true do
        local rb = (raw[cpos] - ((fnid * 37 + cpos * 131 + seed) % 256)) % 256
        local b = XBYTE(rb, (fnid * 53 + cpos * 97 + seed2) % 256)
        cpos = cpos + 1
        v = v + (b % 128) * m
        if b < 128 then break end
        m = m * 128
      end
      ins[q + 1] = v
    end
    code[ci] = ins
  end
  pr[4] = code
  pr[15] = nil
  return code
end

local function GETC(pr, k)
  local tag = pr[11][k]
  local v
  if tag == 1 then
    local st = pr[12][k]
    local pool = st // 16777216
    local off = st % 16777216
    local cp = cpool[pool]
    local ln = pr[13][k]
    local parts = {}
    for q = 1, ln do
      local p = off + q - 1
      local bb = (cp[p] - ((p * 37 + pool * 53 + seed) % 256)) % 256
      parts[q] = CH[bb + 1]
    end
    v = join(parts, ln)
  elseif tag == 2 then
    local st = pr[12][k]
    local pool = st // 16777216
    local off = st % 16777216
    local cp = cpool[pool]
    local bs = {}
    for q = 1, 8 do
      local p = off + q - 1
      bs[q] = (cp[p] - ((p * 37 + pool * 53 + seed) % 256)) % 256
    end
    local n0, n1, n2, n3 = bs[1], bs[2], bs[3], bs[4]
    local n4, n5, n6, n7 = bs[5], bs[6], bs[7], bs[8]
    local sgn = 1
    if n7 >= 128 then sgn = -1 end
    local ex = (n7 % 128) * 16 + (n6 // 16)
    local fr = (n6 % 16) * 281474976710656
      + n5 * 1099511627776
      + n4 * 4294967296
      + n3 * 16777216
      + n2 * 65536
      + n1 * 256
      + n0
    if ex == 0 then
      if fr == 0 then
        v = sgn * 0
      else
        v = sgn * (fr / 4503599627370496) * 2 ^ (-1022)
      end
    else
      v = sgn * (1 + fr / 4503599627370496) * 2 ^ (ex - 1023)
    end
  elseif tag == 3 then
    v = true
  elseif tag == 4 then
    v = false
  else
    v = nil
  end
  pr[5][k] = v
  return v
end

local function CALLR(f, r, b, n)
  if n == 0 then return f()
  elseif n == 1 then return f(r[b])
  elseif n == 2 then return f(r[b], r[b + 1])
  elseif n == 3 then return f(r[b], r[b + 1], r[b + 2])
  elseif n == 4 then return f(r[b], r[b + 1], r[b + 2], r[b + 3])
  elseif n == 5 then return f(r[b], r[b + 1], r[b + 2], r[b + 3], r[b + 4])
  elseif n == 6 then return f(r[b], r[b + 1], r[b + 2], r[b + 3], r[b + 4], r[b + 5])
  elseif n == 7 then return f(r[b], r[b + 1], r[b + 2], r[b + 3], r[b + 4], r[b + 5], r[b + 6])
  elseif n == 8 then return f(r[b], r[b + 1], r[b + 2], r[b + 3], r[b + 4], r[b + 5], r[b + 6], r[b + 7])
  else
    local at = {}
    for i = 1, n do at[i] = r[b + i - 1] end
    return f(UNPACK(at, 1, n))
  end
end

local WEAK = SMETA({}, {__mode = "k"})

local run
local W = {
  [0] = function(k, u) return function() return run(k, u, {}, 0) end end,
  [1] = function(k, u) return function(a1) return run(k, u, {a1}, 1) end end,
  [2] = function(k, u) return function(a1, a2) return run(k, u, {a1, a2}, 2) end end,
  [3] = function(k, u) return function(a1, a2, a3) return run(k, u, {a1, a2, a3}, 3) end end,
  [4] = function(k, u) return function(a1, a2, a3, a4) return run(k, u, {a1, a2, a3, a4}, 4) end end,
  [5] = function(k, u) return function(a1, a2, a3, a4, a5) return run(k, u, {a1, a2, a3, a4, a5}, 5) end end,
  [6] = function(k, u) return function(a1, a2, a3, a4, a5, a6) return run(k, u, {a1, a2, a3, a4, a5, a6}, 6) end end,
  [7] = function(k, u) return function(a1, a2, a3, a4, a5, a6, a7) return run(k, u, {a1, a2, a3, a4, a5, a6, a7}, 7) end end,
  [8] = function(k, u) return function(a1, a2, a3, a4, a5, a6, a7, a8) return run(k, u, {a1, a2, a3, a4, a5, a6, a7, a8}, 8) end end,
}

run = function(pi, ups, args, nargs)
  local pr = protos[pi]
  local code = pr[4]
  if not code[1] then code = DECODE(pr) end
  local consts = pr[5]
  local nparams = pr[6]
  local vmId = pr[7]
  local flat = pr[8]
  local state = pr[9]
  local btab = pr[10]
  local so = pr[14]
  local regs = {}
  for i = 1, nargs do
    if i <= nparams then
      regs[so + i] = args[i]
    end
  end
  local vtab = {}
  local nv = 0
  if pr[2] == 1 then
    for i = nparams + 1, nargs do
      nv = nv + 1
      vtab[nv] = args[i]
    end
  end
  local multi = 0
  local pc = 1
  if flat == 1 then
    local t = btab[state]
    if not t then ERR("bad state") end
    pc = t
  end
  @DISPATCH@
end

if not PBYID[mainId] then ERR("bad entry") end
run(PBYID[mainId], {}, {}, 0)
