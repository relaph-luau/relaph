local d = ins[2]
local k = ins[3]
local v = consts[k]
if v == nil then v = GETC(pr, k) end
regs[d] = v
