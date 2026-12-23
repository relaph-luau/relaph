local x = 10
x = { x, x + 1, [x] = x * 2 }
print(x[1], x[2], x[10])
local s = "old"
s = "pre:" .. s .. ":post"
print(s)
local a = "A"
a = `[{a}]`
print(a)
local t = { 1, 2, 3 }
local i = 1
i, t[i] = i + 1, 99
print(i, t[1], t[2], t[3])
local u = { v = 1 }
local function bump()
  u.v += 1
  return u.v
end
local k = "v"
u[k] += bump()
print(u.v, k)
local function many(a1, a2, a3, a4, a5, a6, a7, a8, a9, a10)
  return a1 + a2 + a3 + a4 + a5 + a6 + a7 + a8 + a9 + a10, select("#", a1, a2, a3, a4, a5, a6, a7, a8, a9, a10)
end
print(many(1, 2, 3, 4, 5, 6, 7, 8, 9, 10))
local function ret3()
  return "x", "y", "z"
end
local function joinall(...)
  return table.concat({ ... }, "-")
end
print(joinall("a", ret3()))
print(joinall("a", ret3(), "b"))
local function multiarg(a, b, c, d, e)
  return a, b, c, d, e
end
print(multiarg(1, ret3()))
print(multiarg(1, 2, ret3()))
local obj = { base = 5 }
function obj:m(a, b, c)
  return tostring(self.base) .. ":" .. tostring(a) .. ":" .. tostring(b) .. ":" .. tostring(c)
end
print(obj:m(ret3()))
print(obj:m(1, ret3()))
local acc = 0
local function f(v)
  acc = acc + v
  return v
end
local r = f(1) + f(2) * f(3) - f(4)
print(r, acc)
local z = 5
z = (function()
  return z + 1
end)()
print(z)
local cap = 1
local function inc()
  cap += 1
  return cap
end
print(inc() + inc() * inc(), cap)
local shadow = 7
do
  local shadow = shadow + 1
  print(shadow)
end
print(shadow)
local varf = function(...)
  local n = select("#", ...)
  local tp = table.pack(...)
  return n, tp.n, ...
end
print(varf(1, nil, 3))
print((varf(1, nil, 3)))
local q = {}
for idx = 1, 3 do
  local c = idx * 10
  q[idx] = function()
    return c, idx
  end
end
print(q[1]())
print(q[2]())
print(q[3]())
local fs = {}
for idx, val in ipairs({ "p", "q" }) do
  fs[idx] = function()
    return idx .. val
  end
end
print(fs[1](), fs[2]())
