local function grade(n)
  return if n >= 90 then "A" elseif n >= 80 then "B" elseif n >= 70 then "C" else "F"
end
print(grade(95), grade(85), grade(75), grade(10))
local v = if true then 10 else 20
print(v, if false then 1 else 2, 1 + (if true then 2 else 3))
local side = 0
local function bump(x) side += 1 return x end
local chosen = if true then bump(1) else bump(2)
print("ifexpr side", chosen, side)
side = 0
chosen = if false then bump(1) else bump(3)
print("ifexpr side", chosen, side)

local Vec = {}
Vec.__index = Vec
function Vec.new(x, y)
  return setmetatable({ x = x, y = y }, Vec)
end
function Vec:__add(o) return Vec.new(self.x + o.x, self.y + o.y) end
function Vec:__sub(o) return Vec.new(self.x - o.x, self.y - o.y) end
function Vec:__mul(k) return Vec.new(self.x * k, self.y * k) end
function Vec:__div(k) return Vec.new(self.x / k, self.y / k) end
function Vec:__unm() return Vec.new(-self.x, -self.y) end
function Vec:__eq(o) return self.x == o.x and self.y == o.y end
function Vec:__lt(o) return self.x ^ 2 + self.y ^ 2 < o.x ^ 2 + o.y ^ 2 end
function Vec:__le(o) return not (o < self) end
function Vec:__tostring() return "(" .. self.x .. ", " .. self.y .. ")" end
function Vec:__concat(o) return tostring(self) .. "+" .. tostring(o) end
function Vec:__len() return 2 end
function Vec:__call(dx, dy) return Vec.new(self.x + dx, self.y + dy) end
local a = Vec.new(1, 2)
local b = Vec.new(3, 4)
print(tostring(a + b), tostring(a - b), tostring(a * 3), tostring(b / 2), tostring(-a))
print(a == Vec.new(1, 2), a == b, a < b, a <= b, b <= a, #a)
print(tostring(a .. b), tostring(a(10, 20)))

local log = {}
local proxy = setmetatable({}, {
  __index = function(_, k) return "missing:" .. tostring(k) end,
  __newindex = function(t, k, v) log[#log + 1] = tostring(k) rawset(t, k, v * 10) end,
})
proxy.foo = 5
print(proxy.foo, proxy.bar, table.concat(log, ","))

local iterable = setmetatable({}, {
  __iter = function()
    local i = 0
    return function()
      i += 1
      if i <= 3 then return i, i * i end
    end
  end,
})
for k, sq in iterable do print("iter", k, sq) end
local plain = { x = 1, y = 2, 10, 20 }
local seen = {}
for k, val in plain do seen[#seen + 1] = tostring(k) .. "=" .. tostring(val) end
table.sort(seen)
print("geniter", table.concat(seen, " "))

local ok, err = pcall(function() error("boom") end)
print(ok, string.find(err, "boom") ~= nil)
local ok2, a2, b2 = pcall(function() return 1, 2 end)
print(ok2, a2, b2)
local ok3, err3 = pcall(function() error({ code = 42 }) end)
print(ok3, type(err3), err3.code)
local ok4, err4 = pcall(function() local x = nil; return x.y end)
print(ok4, type(err4))
print(assert(123, "unused"), (assert("ok")))
local ok5, err5 = pcall(assert, false, "assert msg")
print(ok5, err5)
local ok6, res6 = xpcall(function() error("xp") end, function(e) return "handled:" .. tostring(e):match("xp") end)
print(ok6, res6)
local ok7, res7 = xpcall(function() return "fine" end, function(e) return e end)
print(ok7, res7)

local co = coroutine.create(function(start)
  local total = start
  for i = 1, 3 do
    total += coroutine.yield(i * 10)
  end
  return total
end)
print("co1", coroutine.resume(co, 5))
print("co2", coroutine.resume(co, 1))
print("co3", coroutine.resume(co, 2))
print("co4", coroutine.resume(co, 3))
print("co5", coroutine.status(co), coroutine.resume(co))
local gen = coroutine.wrap(function()
  for i = 1, 4 do coroutine.yield(i * i) end
end)
print("wrap", gen(), gen(), gen(), gen())
local coerr = coroutine.create(function() error("inside") end)
local okc, errc = coroutine.resume(coerr)
print("coerr", okc, string.find(errc, "inside") ~= nil)

local fn = loadstring("local a, b = ... return a * b")
print("load", fn(6, 7))
local fn2 = loadstring("return 'loaded'")
print(fn2())

local lib = { 5, 2, 8, 1, 9, 3 }
table.sort(lib)
print("sorted", table.concat(lib, ","))
table.sort(lib, function(x, y) return x > y end)
print("rev", table.concat(lib, ","))
table.insert(lib, 100)
table.insert(lib, 1, 0)
print("ins", table.concat(lib, ","), table.remove(lib), table.remove(lib, 1), table.concat(lib, ","))
print("unpack", table.unpack({ "a", "b", "c" }))
print("concat", table.concat({ 1, 2, 3 }, "-", 2, 3))
print("pack", table.pack("x", nil, "z").n, table.pack(1, 2).n)
print("find", table.find({ 10, 20, 30 }, 20), table.find({ 10, 20, 30 }, 99))
local clr = { 1, 2, 3 }
table.clear(clr)
print("clear", next(clr), #clr)

print(math.floor(3.7), math.ceil(3.2), math.max(1, 5, 3), math.min(4, 2, 8), math.abs(-7))
print(math.huge > 1e300, -math.huge < -1e300, math.clamp(15, 0, 10))
print(string.rep("ab", 3), string.reverse("abc"), string.byte("A"), string.char(65, 66))
print(bit32.band(0xF0, 0x3C), bit32.bor(1, 2, 4), bit32.bxor(5, 3), bit32.lshift(1, 4), bit32.rshift(16, 2))
