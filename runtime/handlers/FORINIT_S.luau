local base = ins[2]
local boxed = ins[3]
local tend = ins[4]
local i0 = regs[base]
local lim = regs[base + 1]
local st = regs[base + 2]
if TY(i0) ~= "number" then ERR("invalid 'for' initial value (number expected, got " .. TY(i0) .. ")") end
if TY(lim) ~= "number" then ERR("invalid 'for' limit (number expected, got " .. TY(lim) .. ")") end
if TY(st) ~= "number" then ERR("invalid 'for' step (number expected, got " .. TY(st) .. ")") end
if boxed == 1 then regs[base + 3] = {i0} else regs[base + 3] = i0 end
if (st > 0 and i0 > lim) or (st < 0 and i0 < lim) or st == 0 then state = BX(tend, skey) end
