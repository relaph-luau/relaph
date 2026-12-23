local function classify(n)
  if n < 0 then
    return "neg"
  elseif n == 0 then
    return "zero"
  elseif n < 10 then
    return "small"
  else
    return "big"
  end
end
print(classify(-5), classify(0), classify(3), classify(100))

for i = 1, 10 do
  if i % 2 == 0 then continue end
  if i > 7 then break end
  print("odd", i)
end

for i = 10, 1, -2 do print("down", i) end
for i = 1, 0 do print("never") end
for i = 1, 3 do
  for j = 1, 3 do
    if j == 2 then continue end
    if i == 3 then break end
    print("pair", i, j)
  end
end

local n = 0
while true do
  n += 1
  if n % 2 == 0 then continue end
  if n > 9 then break end
  print("while", n)
end

local r = 0
repeat
  r += 1
  if r == 2 then continue end
  print("repeat", r)
until r >= 4

local t = { a = 1, b = 2, c = 3, 10, 20 }
local keys = {}
for k in pairs(t) do keys[#keys + 1] = tostring(k) end
table.sort(keys)
print("keys", table.concat(keys, ","))
for i, v in ipairs(t) do print("ipairs", i, v) end
for k, v in pairs(t) do
  if k == "b" then continue end
  print("pairs", k, v)
end

local function range(a, b, step)
  step = step or 1
  local cur = a - step
  return function()
    cur += step
    if cur <= b then return cur, cur * cur end
  end
end
for i, sq in range(1, 5) do print("range", i, sq) end

local fns = {}
for i = 1, 5 do
  fns[i] = function() return i end
end
print("loopcaps", fns[1](), fns[2](), fns[3](), fns[4](), fns[5]())
local gns = {}
for k, v in ipairs({ "a", "b", "c" }) do
  gns[k] = function() return k .. v end
end
print("gencaps", gns[1](), gns[2](), gns[3]())

local cnt = 0
repeat
  cnt += 1
  if cnt < 5 then continue end
until true
print("repeatcontinue", cnt)

local calls = 0
local function side(v) calls += 1 return v end
print(side(false) and side(true), calls)
print(side(true) or side(false), calls)
print(side(nil) or side("x"), calls)
print(side(1) and side(2), calls)
print(nil and 1, false or nil, 0 or 5, "" and "yes")
