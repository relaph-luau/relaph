local t = ins[2]
local st = ins[3]
local b = ins[4]
local cnt = multi
local rt = regs[t]
for j = 1, cnt do
  rt[st + j - 1] = regs[b + j - 1]
end
multi = 0
