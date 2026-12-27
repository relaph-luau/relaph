local TY = type
local UNPACK = table.unpack
local PACK = table.pack
local SMETA = setmetatable
local NEXT = next
local GETMT = getmetatable
local RAWGET = rawget
local RAEQUAL = rawequal
local BX = bit32.bxor
local BL = bit32.lshift
local BR = bit32.rshift
local BO = bit32.bor
local BA = bit32.band
local BRR = bit32.rrotate
local ERR = error
local function TRAP()
  while true do end
end
local GGET = {}
local GSET = {}
@__GLOBALS__@
local NBYTES = @NBYTES@
local DATA = {}
@__DATA__@
local CH = @__CH__@
local HMAC = @__HMAC__@
local STRS = {}
local SDATA = @__SDATA__@
local SKEY = @__SKEY__@
for si = 1, #SDATA do
  local entry = SDATA[si]
  local len = entry[1]
  local s = @__EMPTYSTR__@
  for q = 1, len do
    local bb = (entry[q + 1] - ((q * 37 + SKEY * 53 + si * 11) % 256)) % 256
    s = s .. CH[bb + 1]
  end
  STRS[si] = s
end
local LIVE = nil
@ANTI@
local ACOUNT = @ACOUNT@
local ENC = @ENC@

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
local M32 = 4294967296
local SHAK = {
  1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,
  3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,
  3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,
  2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,
  666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,
  2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,
  430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,
  1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298,
}
local SHAH = {1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225}
local function SHAC(H, b, off)
  local w = {}
  for i = 0, 15 do
    local o = off + i * 4
    w[i + 1] = b[o] * 16777216 + b[o + 1] * 65536 + b[o + 2] * 256 + b[o + 3]
  end
  for i = 17, 64 do
    local x = w[i - 15]
    local y = w[i - 2]
    local s0 = BX(BX(BRR(x, 7), BRR(x, 18)), BR(x, 3))
    local s1 = BX(BX(BRR(y, 17), BRR(y, 19)), BR(y, 10))
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) % M32
  end
  local a, b1, c, d, e, f, g, h = H[1], H[2], H[3], H[4], H[5], H[6], H[7], H[8]
  for i = 1, 64 do
    local S1 = BX(BX(BRR(e, 6), BRR(e, 11)), BRR(e, 25))
    local ch = BX(BA(e, f), BA(BX(e, 4294967295), g))
    local t1 = (h + S1 + ch + SHAK[i] + w[i]) % M32
    local S0 = BX(BX(BRR(a, 2), BRR(a, 13)), BRR(a, 22))
    local maj = BX(BX(BA(a, b1), BA(a, c)), BA(b1, c))
    local t2 = (S0 + maj) % M32
    h = g
    g = f
    f = e
    e = (d + t1) % M32
    d = c
    c = b1
    b1 = a
    a = (t1 + t2) % M32
  end
  H[1] = (H[1] + a) % M32
  H[2] = (H[2] + b1) % M32
  H[3] = (H[3] + c) % M32
  H[4] = (H[4] + d) % M32
  H[5] = (H[5] + e) % M32
  H[6] = (H[6] + f) % M32
  H[7] = (H[7] + g) % M32
  H[8] = (H[8] + h) % M32
end
local function SHAPAD(H, tail, padLen, totalBits)
  local lo = totalBits % M32
  local hi = totalBits // M32
  tail[padLen - 7] = hi // 16777216 % 256
  tail[padLen - 6] = hi // 65536 % 256
  tail[padLen - 5] = hi // 256 % 256
  tail[padLen - 4] = hi % 256
  tail[padLen - 3] = lo // 16777216 % 256
  tail[padLen - 2] = lo // 65536 % 256
  tail[padLen - 1] = lo // 256 % 256
  tail[padLen] = lo % 256
end
local function HMACBLK(b, off, len, ipad, opad, tag)
  local H = {SHAH[1], SHAH[2], SHAH[3], SHAH[4], SHAH[5], SHAH[6], SHAH[7], SHAH[8]}
  SHAC(H, ipad, 1)
  local full = len // 64
  for i = 0, full - 1 do
    SHAC(H, b, off + i * 64)
  end
  local rem = len % 64
  local tail = {}
  local base = off + full * 64
  for i = 1, rem do
    tail[i] = b[base + i - 1]
  end
  tail[rem + 1] = 128
  local padLen = rem < 56 and 64 or 128
  for i = rem + 2, padLen do
    tail[i] = 0
  end
  SHAPAD(H, tail, padLen, (64 + len) * 8)
  SHAC(H, tail, 1)
  if padLen == 128 then SHAC(H, tail, 65) end
  local dig = {}
  for i = 1, 8 do
    local v = H[i]
    dig[(i - 1) * 4 + 1] = v // 16777216 % 256
    dig[(i - 1) * 4 + 2] = v // 65536 % 256
    dig[(i - 1) * 4 + 3] = v // 256 % 256
    dig[(i - 1) * 4 + 4] = v % 256
  end
  local H2 = {SHAH[1], SHAH[2], SHAH[3], SHAH[4], SHAH[5], SHAH[6], SHAH[7], SHAH[8]}
  SHAC(H2, opad, 1)
  local tail2 = {}
  for i = 1, 32 do
    tail2[i] = dig[i]
  end
  tail2[33] = 128
  for i = 34, 64 do
    tail2[i] = 0
  end
  SHAPAD(H2, tail2, 64, (64 + 32) * 8)
  SHAC(H2, tail2, 1)
  for i = 1, 8 do
    if H2[i] ~= tag[i] then
      return false
    end
  end
  return true
end
local keyb = {}
local ks = BX(BX(seed1, seed2), chk)
for i = 1, 32 do
  ks = (ks * 1664525 + 1013904223) % M32
  keyb[i] = ks // 16777216 % 256
end
local ipad = {}
local opad = {}
for i = 1, 64 do
  local kb = i <= 32 and keyb[i] or 0
  ipad[i] = BX(kb, 54)
  opad[i] = BX(kb, 92)
end
local okh = 0
local nblk = #HMAC
for bi = 1, nblk do
  local off = (bi - 1) * 4096 + 1
  local blen = nbytes - (bi - 1) * 4096
  if blen > 4096 then blen = 4096 end
  if blen > 0 then
    if not HMACBLK(bytes, off, blen, ipad, opad, HMAC[bi]) then
      okh = 1
    end
  end
end
local seed2o = seed2
if okh == 1 then
  seed1 = BX(seed1, 1515870810)
  seed2 = BX(seed2, 2779096485)
end
local h = seed2o
for i = 1, nbytes do
  h = (h * 33 + bytes[i]) % M32
end
if h ~= chk then
  @TRAPINT@
end

local function ROTL(x, n)
  return BO(BL(x, n), BR(x, 32 - n))
end
local function QR(x, a, b, c, d)
  x[a] = (x[a] + x[b]) % 4294967296
  x[d] = ROTL(BX(x[d], x[a]), 16)
  x[c] = (x[c] + x[d]) % 4294967296
  x[b] = ROTL(BX(x[b], x[c]), 12)
  x[a] = (x[a] + x[b]) % 4294967296
  x[d] = ROTL(BX(x[d], x[a]), 8)
  x[c] = (x[c] + x[d]) % 4294967296
  x[b] = ROTL(BX(x[b], x[c]), 7)
end
local function CHACHA(buf, sd, n)
  local kb = {}
  local st = sd
  for i = 1, 44 do
    st = (st * 1664525 + 1013904223) % 4294967296
    kb[i] = (st // 16777216) % 256
  end
  local kw = {}
  for i = 0, 7 do
    local o = i * 4 + 1
    kw[i] = kb[o] + kb[o + 1] * 256 + kb[o + 2] * 65536 + kb[o + 3] * 16777216
  end
  local nw = {}
  for i = 0, 2 do
    local o = 33 + i * 4
    nw[i] = kb[o] + kb[o + 1] * 256 + kb[o + 2] * 65536 + kb[o + 3] * 16777216
  end
  local state = {1634760805, 857760878, 2036477234, 1797285236}
  for i = 0, 7 do state[5 + i] = kw[i] end
  state[13] = 0
  state[14] = nw[0]
  state[15] = nw[1]
  state[16] = nw[2]
  local x = {}
  local block = {}
  local counter = 0
  for k = 1, n do
    local bi = (k - 1) % 64
    if bi == 0 then
      state[13] = counter
      counter = counter + 1
      for i = 1, 16 do x[i] = state[i] end
      for r = 1, 10 do
        QR(x, 1, 5, 9, 13)
        QR(x, 2, 6, 10, 14)
        QR(x, 3, 7, 11, 15)
        QR(x, 4, 8, 12, 16)
        QR(x, 1, 6, 11, 16)
        QR(x, 2, 7, 12, 13)
        QR(x, 3, 8, 9, 14)
        QR(x, 4, 5, 10, 15)
      end
      for i = 1, 16 do
        local w = (x[i] + state[i]) % 4294967296
        local o = (i - 1) * 4
        block[o + 1] = w % 256
        block[o + 2] = (w // 256) % 256
        block[o + 3] = (w // 65536) % 256
        block[o + 4] = (w // 16777216) % 256
      end
    end
    buf[k] = BX(buf[k], block[bi + 1])
  end
end
CHACHA(bytes, seed2, nbytes)
CHACHA(bytes, seed1, nbytes)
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
  local stateKey = rv()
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
    local sid = BX(rv(), stateKey)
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
  local nins = rv()
  local nconst = rv()
  local consts = {}
  local ctag, cstart, clen, cstart2, csplit, ckey = {}, {}, {}, {}, {}, {}
  local function addPool(pool)
    local cp = cpool[pool]
    if not cp then
      cp = {}
      cpool[pool] = cp
      cpoolN[pool] = 0
    end
    return cp
  end
  for j = 1, nconst do
    local tag = rv()
    ctag[j] = tag
    if tag == 1 or tag == 2 then
      local p1 = rv()
      local p2 = rv()
      local key = rv()
      ckey[j] = key
      if tag == 1 then
        clen[j] = rv()
      else
        clen[j] = 8
      end
      local split = rv()
      csplit[j] = split
      local cp1 = addPool(p1)
      local start1 = cpoolN[p1] + 1
      for q = 1, split do
        cpoolN[p1] = cpoolN[p1] + 1
        local pp = cpoolN[p1]
        cp1[pp] = (bytes[pos] + ((pp * 37 + p1 * 53 + key * 19 + seed) % 256)) % 256
        pos = pos + 1
      end
      cstart[j] = p1 * 16777216 + start1
      local cp2 = addPool(p2)
      local start2 = cpoolN[p2] + 1
      for q = split + 1, clen[j] do
        cpoolN[p2] = cpoolN[p2] + 1
        local pp = cpoolN[p2]
        cp2[pp] = (bytes[pos] + ((pp * 37 + p2 * 53 + key * 19 + seed) % 256)) % 256
        pos = pos + 1
      end
      cstart2[j] = p2 * 16777216 + start2
    end
  end
  protos[pi] = {maxLocals, isVararg, ups, {}, consts, nparams, vmId, flat, entry, btab, ctag, cstart, clen, slotOffset, rawcode, pid, codeChk, nins, cstart2, csplit, ckey, stateKey}
  PBYID[pid] = pi
end

bytes = nil
DATA = nil

local function DECODE(pr)
  local raw = pr[15]
  local fnid = pr[16]
  local vmId = pr[7]
  local ac = ACOUNT[vmId + 1]
  local enc = ENC[vmId + 1]
  local len = #raw
  local hh = fnid % 4294967296
  for q = 1, len do
    hh = (hh * 33 + raw[q]) % 4294967296
  end
  if hh ~= pr[17] then ERR("integrity check failed") end
  local plain = {}
  for q = 1, len do
    local rb = (raw[q] - ((fnid * 37 + q * 131 + seed) % 256)) % 256
    plain[q] = XBYTE(rb, (fnid * 53 + q * 97 + seed2) % 256)
  end
  local chunkBits = enc[1]
  local dataBase = 2 ^ (chunkBits - 1)
  local msb = enc[2]
  local chi = enc[3]
  local opMask = enc[4]
  local rev = enc[5]
  local bitPos = 0
  local function readBits(nbits)
    local v, mul = 0, 1
    for i = 1, nbits do
      local byteIdx = (bitPos // 8) + 1
      local bitIdx = bitPos % 8
      if msb == 1 then bitIdx = 7 - bitIdx end
      local b = plain[byteIdx]
      local bit = (b // (2 ^ bitIdx)) % 2
      v = v + bit * mul
      mul = mul * 2
      bitPos = bitPos + 1
    end
    return v
  end
  local function readVal()
    local v, mul = 0, 1
    while true do
      local chunk = readBits(chunkBits)
      local data, cont
      if chi == 1 then
        cont = chunk // dataBase
        data = chunk % dataBase
      else
        data = chunk // 2
        cont = chunk % 2
      end
      v = v + data * mul
      if cont == 0 then return v end
      mul = mul * dataBase
    end
  end
  local nins = pr[18]
  local code = {}
  for ci = 1, nins do
    local op = XBYTE(readBits(8), opMask)
    local n = ac[op]
    if n == nil then ERR("bad opcode") end
    local ins = {op}
    if rev == 0 then
      for q = 1, n do ins[q + 1] = readVal() end
    else
      for q = n, 1, -1 do ins[q + 1] = readVal() end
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
    local key = pr[21][k]
    local st1 = pr[12][k]
    local st2 = pr[19][k]
    local split = pr[20][k]
    local pool1 = st1 // 16777216
    local off1 = st1 % 16777216
    local pool2 = st2 // 16777216
    local off2 = st2 % 16777216
    local cp1 = cpool[pool1]
    local cp2 = cpool[pool2]
    local ln = pr[13][k]
    local parts = {}
    for q = 1, ln do
      local bb
      if q <= split then
        local p = off1 + q - 1
        bb = (cp1[p] - ((p * 37 + pool1 * 53 + key * 19 + seed) % 256)) % 256
      else
        local p = off2 + (q - split) - 1
        bb = (cp2[p] - ((p * 37 + pool2 * 53 + key * 19 + seed) % 256)) % 256
      end
      parts[q] = CH[bb + 1]
    end
    v = join(parts, ln)
  elseif tag == 2 then
    local key = pr[21][k]
    local st1 = pr[12][k]
    local st2 = pr[19][k]
    local split = pr[20][k]
    local pool1 = st1 // 16777216
    local off1 = st1 % 16777216
    local pool2 = st2 // 16777216
    local off2 = st2 % 16777216
    local cp1 = cpool[pool1]
    local cp2 = cpool[pool2]
    local bs = {}
    for q = 1, 8 do
      local bb
      if q <= split then
        local p = off1 + q - 1
        bb = (cp1[p] - ((p * 37 + pool1 * 53 + key * 19 + seed) % 256)) % 256
      else
        local p = off2 + (q - split) - 1
        bb = (cp2[p] - ((p * 37 + pool2 * 53 + key * 19 + seed) % 256)) % 256
      end
      bs[q] = bb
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
  local skey = pr[22]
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
    state = BX(state, skey)
    local t = btab[state]
    if not t then ERR("bad state") end
    pc = t
  end
  @DISPATCH@
end

if not PBYID[mainId] then ERR("bad entry") end
local va = PACK(...)
return run(PBYID[mainId], {}, va, va.n)
