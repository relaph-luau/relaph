local function add(a, b) return a + b end
local function multi() return 1, 2, 3 end
local function none() end
local function echo(...)
  local n = select("#", ...)
  local t = table.pack(...)
  return n, t.n, ...
end

print(add(2, 3), add(-10, 4), add(0.5, 0.25))
print(multi())
print((multi()))
print(none())
print(echo(10, nil, 30))
local a, b, c, d = multi()
print(a, b, c, d)
local x, y = 5, 6
x, y = y, x
print(x, y)

local function counter(start)
  local n = start
  return function(step)
    n += step or 1
    return n
  end
end
local c1 = counter(10)
local c2 = counter(100)
print(c1(), c1(5), c2(), c1(), c2(10))

local function outer(v)
  local function mid()
    local function inner()
      v += 1
      return v
    end
    return inner
  end
  return mid()
end
local inc = outer(41)
print(inc(), inc())

local function fwd(...)
  return echo(...)
end
print(fwd("a", "b"))
local function sum(...)
  local s = 0
  for i = 1, select("#", ...) do
    s += select(i, ...)
  end
  return s
end
print(sum(1, 2, 3, 4, 5))
local function last(...)
  return (...)
end
print(last(7, 8, 9))

local obj = { value = 10 }
function obj:get()
  return self.value
end
function obj.set(self, v)
  self.value = v
end
function obj:add(n)
  self.value += n
  return self
end
print(obj:get(), obj.set(obj, 20), obj:get(), obj:add(5):add(7):get())

local makers = {
  function(n) return function(x) return x + n end end,
  function(n) return function(x) return x * n end end,
}
print(makers[1](10)(5), makers[2](3)(7))

local isEven, isOdd
function isEven(n) if n == 0 then return true end return isOdd(n - 1) end
function isOdd(n) if n == 0 then return false end return isEven(n - 1) end
print(isEven(10), isOdd(10), isEven(7), isOdd(7))

local function fact(n, acc)
  acc = acc or 1
  if n <= 1 then return acc end
  return fact(n - 1, acc * n)
end
print(fact(10))

local function makeFib()
  local fib
  fib = function(n)
    if n < 2 then return n end
    return fib(n - 1) + fib(n - 2)
  end
  return fib
end
print(makeFib()(20))
