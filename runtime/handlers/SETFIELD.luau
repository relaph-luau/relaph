local t = ins[2]
local k = ins[3]
local v = ins[4]
local key = consts[k]
if key == nil then key = GETC(pr, k) end
regs[t][key] = regs[v]
