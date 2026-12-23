type Num = number
type Pair<T> = { first: T, second: T }
type Callback = (number, string) -> (boolean, string?)
type Weird = { [string]: number, read foo: string, write bar: number? }
export type Exported = Num | string | nil

local n: number = 5
local s: string = "hi"
local flag: boolean = true
local maybe: number? = nil
local arr: { number } = { 1, 2, 3 }
local dict: { [string]: number } = { a = 1, b = 2 }
local pair: Pair<number> = { first = 1, second = 2 }
local fn: (number, number) -> number = function(a: number, b: number): number
  return a + b
end
local typed: typeof(pair) = pair
print(n, s, flag, maybe, #arr, dict.a, pair.first, fn(3, 4), typed.second)

local function generic<T>(value: T, transform: (T) -> T): T
  return transform(value)
end
print(generic(10, function(x: number): number return x * 2 end))
print(generic("ab", function(x: string): string return x .. "!" end))

local function complex(
  a: number,
  b: { x: number, y: { z: string } }?,
  c: (number) -> ((string) -> boolean)?,
  ...: any
): (number, string)
  local extra: number = select("#", ...)
  return a + extra, (b and b.y.z) or "none"
end
print(complex(1, { x = 2, y = { z = "deep" } }, nil, "x", "y"))
print(complex(10, nil, nil))

local t: {
  a: number,
  b: string,
} = { a = 1, b = "two" }
print(t.a, t.b)

local type = "not an alias"
local continue = 10
continue += 5
print(type, continue)
local export = { value = 42 }
print(export.value)

for i: number = 1, 3 do
  print("i", i)
end
for k: string, v: number in pairs({ a = 1, b = 2 }) do
  print("kv", k, v)
end
local xs: { number } = {}
for _, x: number in ipairs({ 10, 20 }) do
  table.insert(xs, x)
end
print(table.concat(xs, ","))

local function unions(x: number | string | boolean, y: ({ a: number } & { b: string })?): string
  return tostring(x) .. tostring(y and y.a)
end
print(unions("u", nil), unions(true, { a = 7, b = "b" }))

local function mapPair<A, B>(a: A, b: B): (A, B)
  return a, b
end
print(mapPair(1, "x"))

local obj = { v = 3 }
function obj.double(self: typeof(obj)): number
  return self.v * 2
end
print(obj:double())

local nested: { list: { { id: number, name: string } } } = {
  list = { { id = 1, name = "one" }, { id = 2, name = "two" } },
}
for _, item: { id: number, name: string } in ipairs(nested.list) do
  print(item.id, item.name)
end
