local base = ins[2]
local nvars = ins[3]
local boxed = ins[4]
local tbody = ins[5]
local f = regs[base]
local s = regs[base + 1]
local c = regs[base + 2]
if TY(f) ~= "function" then
  local mt = GETMT(f)
  local it = TY(mt) == "table" and RAWGET(mt, "__iter") or nil
  if it then
    local ir = PACK(it(f))
    f = ir[1]
    s = ir[2]
    c = ir[3]
  elseif TY(f) == "table" then
    s = f
    f = NEXT
    c = nil
  end
  regs[base] = f
  regs[base + 1] = s
  regs[base + 2] = c
end
local r = PACK(f(s, c))
if r[1] ~= nil then
  regs[base + 2] = r[1]
  if boxed == 1 then
    for j = 1, nvars do regs[base + 2 + j] = {r[j]} end
  else
    for j = 1, nvars do regs[base + 2 + j] = r[j] end
  end
  state = BX(tbody, skey)
end
