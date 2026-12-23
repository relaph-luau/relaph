#!/usr/bin/env luau

@native
local function add(a: number, b: number): number
  return a + b
end

@native
function mul(a: number, b: number): number
  return a * b
end

local sub = @native function(a: number, b: number): number
  return a - b
end

type function pickFirst(a, b)
  local chosen = if a then a else b
  return chosen
end
export type First = pickFirst<number, string>
type TableOf<T> = { [string]: T }
type Complex = (number, string) -> (boolean, string?)

local x: First = add(2, 3)
local tbl: TableOf<number> = { a = 1, b = 2 }
print("attrs", x, mul(3, 4), sub(10, 4), tbl.a + tbl.b)

local function id(v) return v end
print "string call"
print(id "hello", id { 1, 2, 3 }[2], id [[long arg]])
local obj = { tag = "obj" }
function obj:show(v) return self.tag .. ":" .. tostring(v) end
local function count(t) return #t end
print(obj:show "x", count { 1, 2 }, obj:show [[y]])

local a = 1; local b = 2; print(a + b);
local t = { 1, 2, 3, }
print(#t, t[3]);

print(not 1 == 2, not (1 == 2), not nil and true, -2 ^ 2, (-2) ^ 2)
print(1 .. 2 == "12", "a" .. "b" == "ab", #"abc" .. "x")
print(false or nil and 1 or "z", true and false or "z")
print(1 < 2 == true, 2 > 1 and 3 <= 3)

local ls = [==[
line one
line two with ]=] and ]] inside
]==]
print(#ls > 0, ls:find("line two") ~= nil)
print("\a\b\f\n\r\t\v\\\"\'\z
      continued", "\x48\x69", "\72\105", "\u{48}\u{69}")
print("a\z
   b")

local builder = { parts = {} }
function builder:add(s) self.parts[#self.parts + 1] = s return self end
function builder:build() return table.concat(self.parts, "-") end
print(builder:add("a"):add("b"):add("c"):build())

print(0, -0, 1e0, 1E+2, 1e-2, .5, 5., 0x0, 0xFF_FF, 0b0, 0b1_0_1)
print(math.type and math.type(1) or "n/a", 2 ^ 53, 2 ^ 53 + 1, 2 ^ 53 == 2 ^ 53 + 1)
