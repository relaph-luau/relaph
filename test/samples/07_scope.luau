local x = "outer"
do
  local x = "inner"
  local y = x .. "-y"
  do
    local x = "innermost"
    print(x, y)
  end
  print(x, y)
end
print(x)

local a = 10
do
  local a = a + 5
  print("shadow init", a)
end
print("outer a", a)

local function make()
  local n = 0
  local function inc() n += 1 return n end
  local function dec() n -= 1 return n end
  local function get() return n end
  return inc, dec, get
end
local inc, dec, get = make()
print(inc(), inc(), inc(), dec(), get())

local value = 1
local function readValue() return value end
value = 99
print("upval after", readValue())
value += 1
print("upval after2", readValue())

local function level1(a)
  return function(b)
    return function(c)
      return function(d)
        return a + b + c + d
      end
    end
  end
end
print("deep", level1(1)(2)(3)(4))

local p = "global-ish"
local function paramShadow(p)
  return function() p ..= "!" return p end
end
local ps = paramShadow("param")
print("param", ps(), ps(), p)

local count = 0
repeat
  local done = count >= 3
  local nextCount = count + 1
  count = nextCount
until done or nextCount >= 3
print("repeat scope", count)
local fns = {}
local k = 0
repeat
  k += 1
  local current = k * 10
  fns[k] = function() return current end
until current >= 30
print("repeat closures", fns[1](), fns[2](), fns[3]())

local i = 100
local caps = {}
for i = 1, 4 do
  local original = i
  i += 10
  caps[original] = function() return original, i end
end
print("loop shadow", i)
for n = 1, 4 do print("cap", caps[n]()) end

local wf = {}
local wi = 0
while wi < 3 do
  wi += 1
  local wv = wi * 100
  wf[wi] = function() return wv end
end
print("while closures", wf[1](), wf[2](), wf[3]())

do
  local secret = "s3cr3t"
  local function expose()
    local function inner() return secret end
    return inner
  end
  secret = secret .. "!"
  print("nested", expose()())
end

local gf = {}
for idx, val in ipairs({ "a", "b", "c" }) do
  gf[idx] = function() return idx .. ":" .. val end
end
print("generic closures", gf[1](), gf[2](), gf[3]())

g_test_value = 123
print("global", g_test_value, _G.g_test_value)
g_test_value = nil
print("global cleared", g_test_value)

local function distinct()
  local first = 1
  local f1 = function() return first end
  local second = 2
  local f2 = function() return second end
  first += 10
  second += 20
  return f1() + f2()
end
print("distinct", distinct())

local function varargUpvalue(...)
  local args = table.pack(...)
  return function()
    return args.n, table.unpack(args, 1, args.n)
  end
end
local vu = varargUpvalue("x", nil, "z")
print("vararg upvalue", vu())
