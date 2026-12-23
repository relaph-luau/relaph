local base = ins[2]
local nf = ins[3]
local cnt = multi
if cnt == 0 then
  if nf == 0 then return end
  if nf == 1 then return regs[base] end
  if nf == 2 then return regs[base], regs[base + 1] end
  if nf == 3 then return regs[base], regs[base + 1], regs[base + 2] end
  return UNPACK(regs, base, base + nf - 1)
end
return UNPACK(regs, base, base + nf + cnt - 1)
