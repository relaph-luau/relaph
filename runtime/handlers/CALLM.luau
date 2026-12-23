local d = ins[2]
local cf = ins[3]
local ab = ins[4]
local nfixed = ins[5]
local nres = ins[6]
local nargs = nfixed + multi
local callee = regs[cf]
local w = WEAK[callee]
if nres <= 3 then
  if nres == 0 then
    if w then
      local at = {}
      for i = 1, nargs do at[i] = regs[ab + i - 1] end
      run(w[1], w[2], at, nargs)
    else
      CALLR(callee, regs, ab, nargs)
    end
    multi = 0
  elseif nres == 1 then
    local x
    if w then
      local at = {}
      for i = 1, nargs do at[i] = regs[ab + i - 1] end
      x = run(w[1], w[2], at, nargs)
    else
      x = CALLR(callee, regs, ab, nargs)
    end
    regs[d] = x
    multi = 1
  elseif nres == 2 then
    local x, y
    if w then
      local at = {}
      for i = 1, nargs do at[i] = regs[ab + i - 1] end
      x, y = run(w[1], w[2], at, nargs)
    else
      x, y = CALLR(callee, regs, ab, nargs)
    end
    regs[d] = x
    regs[d + 1] = y
    multi = 2
  else
    local x, y, z
    if w then
      local at = {}
      for i = 1, nargs do at[i] = regs[ab + i - 1] end
      x, y, z = run(w[1], w[2], at, nargs)
    else
      x, y, z = CALLR(callee, regs, ab, nargs)
    end
    regs[d] = x
    regs[d + 1] = y
    regs[d + 2] = z
    multi = 3
  end
else
  local res
  if w then
    local at = {}
    for i = 1, nargs do at[i] = regs[ab + i - 1] end
    res = PACK(run(w[1], w[2], at, nargs))
  else
    res = PACK(CALLR(callee, regs, ab, nargs))
  end
  if nres == 255 then
    local rc = res.n
    for i = 1, rc do regs[d + i - 1] = res[i] end
    multi = rc
  else
    for i = 1, nres do regs[d + i - 1] = res[i] end
    multi = nres
  end
end
