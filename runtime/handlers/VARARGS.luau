local d = ins[2]
local n = ins[3]
for i = 1, n do regs[d + i - 1] = vtab[i] end
