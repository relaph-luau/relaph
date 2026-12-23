local d = ins[2]
local t = ins[3]
local k = ins[4]
local key = consts[k]
if key == nil then key = GETC(pr, k) end
regs[d] = regs[t][key]
