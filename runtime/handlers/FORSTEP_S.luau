local base = ins[2]
local boxed = ins[3]
local tbody = ins[4]
local lim = regs[base + 1]
local st = regs[base + 2]
local i = regs[base] + st
if (st > 0 and i <= lim) or (st < 0 and i >= lim) then
  regs[base] = i
  if boxed == 1 then regs[base + 3] = {i} else regs[base + 3] = i end
  state = BX(tbody, skey)
end
