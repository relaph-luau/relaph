local d = ins[2]
local k = PBYID[ins[3]]
local pr2 = protos[k]
local descs = pr2[3]
local ups2 = {}
for j = 1, #descs do
  local dd = descs[j]
  if dd[1] == 0 then ups2[j] = regs[dd[2]] else ups2[j] = ups[dd[2]] end
end
local npar = pr2[6]
local isva = pr2[2]
local fn
if isva == 0 and npar <= 8 then
  fn = W[npar](k, ups2)
else
  fn = function(...)
    local a = PACK(...)
    return run(k, ups2, a, a.n)
  end
end
WEAK[fn] = {k, ups2}
regs[d] = fn
