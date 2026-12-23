local base = ins[2]
local n = ins[3]
if n == 0 then return end
if n == 1 then return regs[base] end
if n == 2 then return regs[base], regs[base + 1] end
if n == 3 then return regs[base], regs[base + 1], regs[base + 2] end
if n == 4 then return regs[base], regs[base + 1], regs[base + 2], regs[base + 3] end
return UNPACK(regs, base, base + n - 1)
