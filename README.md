# RELAPH v1.2.0 - A FREE, OPEN-SOURCE LUAU OBFUSCATOR (MIT LICENSE)
## Relaph is a fully free, open-source register-VM Luau obfuscator licensed under the MIT License ([`LICENSE`](https://raw.githubusercontent.com/relaph-luau/relaph/main/LICENSE)).

### Key Features
**Multi-VM Polymorphism:** Generates up to 8 independent register-based VM instances with randomized opcode maps, register slot offsets, and binary-tree dispatchers.
**Layered Encryption & Integrity Checks:** Uses a nested bootstrap VM, double RC4 bytecode encryption, per-prototype opcode masking, and DJB2-style checksums.
**Control-Flow & AST Transforms:** Supports basic-block control-flow flattening, opaque-predicate junk injection, function outlining, and multi-pool constant splitting.
**Environment & Anti-Debug Guards:** Includes safe Roblox/executor compatibility checks by default plus an optional strict mode for C-closure and hook detection.
**Full Luau Support:** Handles Luau type annotations, type functions, string interpolation, `if` expressions, compound assignments, and generalized iteration.

### Presets & Quick Start
* `fast` - 1 VM, flattening & junk off, safe anti-debug on
* `balanced` - 2 VMs, flattening & junk on, safe anti-debug on
* `max` *(default)* - 3 VMs, flattening & junk on, safe anti-debug on

```sh
npm install @relaph-luau/relaph
npx @relaph-luau/relaph input.luau -o output.obf.luau --preset max
```
* **GitHub Repository:** <https://github.com/relaph-luau/relaph>
* **npm Package:** <https://npmjs.com/@relaph-luau/relaph>

**Unsure? Try deobfuscating!**
https://cdn.itzdanti.dev/alt/scriptiesss/f/zl_plus.luau/

**Try Relaph with our Discord bot - <@1585364510389178564>!**

###### Relaph is an independent, non-commercial open-source project maintained by volunteers and is built completely from scratch without using any source, decompiled, or deobfuscated code from Luraph. Relaph and Luraph are entirely separate projects, any similarities between them are purely coincidental, and Relaph is not affiliated with, endorsed by, or sponsored by Infinimoon, LLC. Luraph is a registered trademark of Infinimoon, LLC.
