local function ret3() return "x", "y", "z" end
local function ret0() end

local t1 = { 1, 2, 3 }
local t2 = { a = 1, ["b c"] = 2, [true] = 3, [10] = "ten" }
local t3 = { ret3() }
local t4 = { 0, ret3() }
local t5 = { 0, (ret3()) }
local t6 = { 0, ret0() }
local t7 = { [1] = "first", "second", "third", named = "N", [2] = "override" }
local t8 = { 1, 2; 3, 4; }
print(#t1, t1[1], t1[3])
print(t2.a, t2["b c"], t2[true], t2[10])
print(#t3, t3[1], t3[2], t3[3])
print(#t4, t4[1], t4[2], t4[3], t4[4])
print(#t5, t5[1], t5[2], t5[3])
print(#t6, t6[1], t6[2])
print(t7[1], t7[2], t7[3], t7.named)
print(#t8, t8[4])

local function packall(...)
  local t = { ... }
  local u = { "start", ... }
  local v = { ..., "end" }
  return #t, #u, u[1], v[1], v[2]
end
print(packall(10, 20, 30))
print(packall())

local obj = { n = 1, inner = { list = { 10, 20, 30 } } }
obj.n += 4
obj.n *= 3
obj.n //= 2
obj.inner.list[2] -= 5
obj["inner"].list[3] ^= 2
print(obj.n, obj.inner.list[1], obj.inner.list[2], obj.inner.list[3])
local idx = 1
local function getIdx() idx += 1 return idx end
local arr = { 5, 6, 7, 8 }
arr[getIdx()] += 100
print(arr[1], arr[2], arr[3], arr[4], idx)
local key = "dyn"
obj[key] = 0
obj[key] += 9
obj[key] ..= "!"
print(obj.dyn)

local i = 1
local a = {}
i, a[i] = i + 1, 20
print(i, a[1], a[2])
local b = {}
local j = 2
b[j], j = 30, j + 5
print(j, b[1], b[2], b[7])
local x, y, z = 1, 2
print(x, y, z)
x, y = y, x
print(x, y)
local p, q = (function() return 7, 8, 9 end)()
print(p, q)
local m, n = 1, 2, 3
print(m, n)
local t = {}
local function f() t[#t + 1] = "called" return 5 end
local r1, r2 = f(), f()
print(r1, r2, #t, table.concat(t, ","))

print(0xff, 0x10, 0b1011, 0b1111_0000, 1_000_000, 1e3, 1.5e-2, 0xABCDEF)
print(7 // 2, -7 // 2, 7 // -2, -7 // -2, 7 % 3, -7 % 3, 7 % -3, -7 % -3)
print(2 ^ 10, (-2) ^ 2, -2 ^ 2, 2 ^ -1, 2 ^ 3 ^ 2)
print(10 / 4, 10 / 5, -0.0, 1 / 0, -1 / 0)

print(1 == 1.0, "1" == 1, nil == false, 1 < 2, 2 <= 2, 3 > 2, 3 >= 4, "a" < "b")
print(not nil, not false, not 0, not "", #"hello", #{ 1, 2, 3 })
print(false and 1 or 2, true and nil or "fallback", 1 and 2 and 3, nil or false or 0)
print(1 + 2 * 3 ^ 2, (1 + 2) * 3, 2 ^ 2 ^ 3, "a" .. "b" .. "c", 1 .. 2 + 3)
print(- - 5, -(3 + 4), #"abc" + 1)

local s1 = "line1\nline2\ttabbed"
local s2 = 'single \'quoted\' \\ backslash'
local s3 = "\x41\x42\67\u{1F600}"
local s4 = [[long
string with 'quotes' and "double"]]
local s5 = [==[nested ]] brackets ]=] here]==]
print(string.format("%q", s1))
print(string.format("%q", s2))
print(s3, #s3)
print(s4)
print(s5)
print(("hello"):upper(), ("ABC"):lower(), ("abc"):rep(3, "-"), ("abcdef"):sub(2, 4), ("a,b,c"):find(","))
print(string.format("%d %s %.2f %x %q", 42, "str", 3.14159, 255, 'q"uote'))

local name = "luau"
local n = 3
print(`hello {name}, n={n}, n+1={n + 1}, nested={`inner {name}`}`)
print(`sum={1 + 2 * 3} table={( { 10, 20 } )[2]} cond={n > 2 and "yes" or "no"}`)
print(`escaped \` \{{not expr}} \n done`)
local function greet(who) return "hi " .. who end
print(`call={greet("bob")} multi={select("#", 1, 2, 3)}`)
print(`empty={""}`)
print(`{nil} {false} {true} {1.5}`)
