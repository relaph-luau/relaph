local sub = ins[2]
local a = regs[ins[3]]
local b = regs[ins[4]]
local t = ins[5]
local r
if sub == 0 then r = a < b
elseif sub == 1 then r = a <= b
elseif sub == 2 then r = a > b
elseif sub == 3 then r = a >= b
elseif sub == 4 then r = a == b
else r = a ~= b end
if not r then state = BX(t, skey) end
