print("hello from relaph")
local x = 10
local y = 32
print(x + y, x * y, y / 4, y // 3, y % 5, 2 ^ 10)
local s = "abc" .. 123 .. "def"
print(s, #s, s:upper())
local t = { 1, 2, 3, a = "A", ["b"] = "B", [10] = "ten" }
print(t[1], t[2], t[3], t.a, t.b, t[10])
for i = 1, 5 do
  print("for", i)
end
local i = 0
while i < 3 do
  i += 1
  print("while", i)
end
repeat
  i -= 1
  print("repeat", i)
until i == 0
local function fib(n)
  if n < 2 then return n end
  return fib(n - 1) + fib(n - 2)
end
print("fib", fib(15))
print("done")
