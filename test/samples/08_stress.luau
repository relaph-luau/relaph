local function quicksort(list, lo, hi)
  lo = lo or 1
  hi = hi or #list
  if lo < hi then
    local pivot = list[hi]
    local i = lo - 1
    for j = lo, hi - 1 do
      if list[j] <= pivot then
        i += 1
        list[i], list[j] = list[j], list[i]
      end
    end
    list[i + 1], list[hi] = list[hi], list[i + 1]
    quicksort(list, lo, i)
    quicksort(list, i + 2, hi)
  end
  return list
end

local seed = 1234567
local function rand()
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed
end
local data = {}
for i = 1, 200 do data[i] = rand() % 10000 end
quicksort(data)
print("sort head", data[1], data[2], data[3], data[100], data[199], data[200])
local sorted = true
for i = 2, #data do if data[i - 1] > data[i] then sorted = false break end end
print("sorted", sorted)

local function sieve(n)
  local isPrime = {}
  for i = 2, n do isPrime[i] = true end
  for i = 2, math.floor(math.sqrt(n)) do
    if isPrime[i] then
      for j = i * i, n, i do isPrime[j] = false end
    end
  end
  local out = {}
  for i = 2, n do if isPrime[i] then out[#out + 1] = i end end
  return out
end
local primes = sieve(2000)
print("primes", #primes, primes[1], primes[#primes])

local memo = {}
local function fib(n)
  if n <= 1 then return n end
  if memo[n] then return memo[n] end
  local v = fib(n - 1) + fib(n - 2)
  memo[n] = v
  return v
end
print("fib", fib(40), fib(60))

local function matmul(a, b)
  local rows, inner, cols = #a, #b, #b[1]
  local c = {}
  for i = 1, rows do
    c[i] = {}
    for j = 1, cols do
      local sum = 0
      for k = 1, inner do sum += a[i][k] * b[k][j] end
      c[i][j] = sum
    end
  end
  return c
end
local A = { { 1, 2, 3 }, { 4, 5, 6 } }
local B = { { 7, 8 }, { 9, 10 }, { 11, 12 } }
local C = matmul(A, B)
print("matmul", C[1][1], C[1][2], C[2][1], C[2][2])

local function bsearch(arr, target)
  local lo, hi = 1, #arr
  while lo <= hi do
    local mid = (lo + hi) // 2
    if arr[mid] == target then return mid
    elseif arr[mid] < target then lo = mid + 1
    else hi = mid - 1 end
  end
  return nil
end
print("bsearch", bsearch(data, data[42]), bsearch(data, -1))

local graph = {
  A = { "B", "C" },
  B = { "D", "E" },
  C = { "F" },
  D = { "G" },
  E = { "G", "H" },
  F = { "H" },
  G = {},
  H = {},
}
local function bfs(start)
  local seen = { [start] = true }
  local queue = { start }
  local order = {}
  local head = 1
  while head <= #queue do
    local node = queue[head]
    head += 1
    order[#order + 1] = node
    for _, nxt in ipairs(graph[node]) do
      if not seen[nxt] then
        seen[nxt] = true
        queue[#queue + 1] = nxt
      end
    end
  end
  return table.concat(order, ">")
end
print("bfs", bfs("A"))

local Animal = {}
Animal.__index = Animal
function Animal.new(name, sound)
  return setmetatable({ name = name, sound = sound }, Animal)
end
function Animal:speak() return self.name .. " says " .. self.sound end
function Animal:describe() return "Animal(" .. self.name .. ")" end

local Dog = setmetatable({}, { __index = Animal })
Dog.__index = Dog
function Dog.new(name)
  local self = Animal.new(name, "woof")
  return setmetatable(self, Dog)
end
function Dog:fetch() return self.name .. " fetches the ball" end
function Dog:describe() return "Dog(" .. self.name .. ")" end

local d = Dog.new("Rex")
print(d:speak(), d:describe(), d:fetch())

local function encode(v, indent)
  indent = indent or ""
  local tv = type(v)
  if tv == "nil" then return "null"
  elseif tv == "boolean" then return tostring(v)
  elseif tv == "number" then return string.format("%.4g", v)
  elseif tv == "string" then return '"' .. v:gsub('"', '\\"') .. '"'
  elseif tv == "table" then
    local isArray = true
    local n = 0
    for k in pairs(v) do
      n += 1
      if type(k) ~= "number" then isArray = false end
    end
    local parts = {}
    if isArray and n == #v then
      for i = 1, #v do parts[i] = encode(v[i], indent .. " ") end
      return "[" .. table.concat(parts, ",") .. "]"
    else
      local keys = {}
      for k in pairs(v) do keys[#keys + 1] = tostring(k) end
      table.sort(keys)
      for i, k in ipairs(keys) do
        parts[i] = k .. ":" .. encode(v[k], indent .. " ")
      end
      return "{" .. table.concat(parts, ",") .. "}"
    end
  end
  return "?"
end
print("json", encode({ name = "test", values = { 1, 2, 3 }, ok = true, nested = { a = "x", b = { 4, 5 } } }))

local words = "the quick brown fox jumps over the lazy dog"
local counts = {}
for w in words:gmatch("%a+") do
  counts[w] = (counts[w] or 0) + 1
end
local out = {}
for _, w in ipairs({ "the", "fox", "dog", "quick" }) do
  out[#out + 1] = w .. "=" .. tostring(counts[w] or 0)
end
print("words", table.concat(out, " "))
print("caps", words:gsub("(%a)(%a*)", function(a, b) return a:upper() .. b end))

local total = 0
for i = 1, 20 do
  if i % 3 == 0 then continue end
  for j = 1, 3 do
    if j == 2 then continue end
    total += i * j
  end
  if i > 15 then break end
end
print("total", total)

local function sum(...)
  local t = table.pack(...)
  local s = 0
  for i = 1, t.n do s += t[i] or 0 end
  return s, t.n
end
print("sum", sum(1, 2, 3, 4, 5, 6, 7, 8, 9, 10))
print("sum2", sum(1, nil, 3, nil, 5))

local function map(t, fn)
  local r = {}
  for i, v in ipairs(t) do r[i] = fn(v, i) end
  return r
end
local function filter(t, fn)
  local r = {}
  for _, v in ipairs(t) do if fn(v) then r[#r + 1] = v end end
  return r
end
local function reduce(t, fn, init)
  local acc = init
  for _, v in ipairs(t) do acc = fn(acc, v) end
  return acc
end
local nums = map({ 1, 2, 3, 4, 5, 6, 7, 8 }, function(v, i) return v * i end)
print("map", table.concat(nums, ","))
local evens = filter(nums, function(v) return v % 2 == 0 end)
print("filter", table.concat(evens, ","))
print("reduce", reduce(evens, function(a, b) return a + b end, 0))
