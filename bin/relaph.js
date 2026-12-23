#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { obfuscate, PRESETS } = require('../src/emitter');

function usage() {
  console.log(`relaph - register VM Luau obfuscator

Usage:
  relaph <input.luau> -o <output.luau> [options]

Options:
  -o, --output <file>   Output file (default: <input>.obf.luau)
  --preset <name>       fast | balanced | max (default: max)
  --vms <n>             Number of independent VM instances (1-8)
  --flatten             Enable bytecode control-flow flattening
  --no-flatten          Disable bytecode control-flow flattening
  --junk                Enable dead-code / opaque-predicate injection
  --no-junk             Disable dead-code / opaque-predicate injection
  --anti-debug          Enable safe environment checks (default: on)
  --strict-anti-debug   Enable strict C-closure / executor / debug checks
  --no-anti-debug       Disable environment checks
  --pools <n>           Constant pool count (1-8, default: 3)
  --outline             Enable source-level outlining (default: on)
  --no-outline          Disable source-level outlining
  --transforms          Enable number/string AST transforms (default: on)
  --no-transforms       Disable number/string AST transforms
  --minify              Minify generated output (default: on)
  --no-minify           Disable output minification
  --trap <mode>         error | crash (default: error)
  --seed <string>       Deterministic build seed
  --watermark <text>    Embed an encrypted, unused watermark constant
  -h, --help            Show this help
  -v, --version         Show version

Presets:
  fast      vms=1 flatten=off junk=off anti-debug=on
  balanced  vms=2 flatten=on  junk=on  anti-debug=on
  max       vms=3 flatten=on  junk=on  anti-debug=on
`);
}

function main(argv) {
  const args = argv.slice(2);
  let input = null;
  let output = null;
  let seed = null;
  let watermark = null;
  let preset = 'max';
  let vms;
  let flatten;
  let junk;
  let antiDebug;
  let strictAntiDebug;
  let outline;
  let transforms;
  let pools;
  let minify;
  let trap;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--strict-anti-debug') { antiDebug = true; strictAntiDebug = true; continue; }
    if (a === '--outline') { outline = true; continue; }
    if (a === '--no-outline') { outline = false; continue; }
    if (a === '--transforms') { transforms = true; continue; }
    if (a === '--no-transforms') { transforms = false; continue; }
    if (a === '--pools') {
      const v = args[++i];
      if (v === undefined) { console.error('error: missing value for --pools'); return 2; }
      pools = Number(v);
      if (!Number.isInteger(pools) || pools < 1 || pools > 8) {
        console.error('error: --pools must be an integer between 1 and 8');
        return 2;
      }
      continue;
    }
    if (a === '--minify') { minify = true; continue; }
    if (a === '--no-minify') { minify = false; continue; }
    if (a === '--junk') { junk = true; continue; }
    if (a === '--no-junk') { junk = false; continue; }
    if (a === '--flatten') { flatten = true; continue; }
    if (a === '--no-flatten') { flatten = false; continue; }
    if (a === '--anti-debug') { antiDebug = true; continue; }
    if (a === '--no-anti-debug') { antiDebug = false; continue; }
    if (a === '--trap') {
      trap = args[++i];
      if (trap !== 'error' && trap !== 'crash') {
        console.error('error: --trap must be error or crash');
        return 2;
      }
      continue;
    }
    if (a === '--preset') {
      preset = args[++i];
      if (!preset) { console.error('error: missing value for --preset'); return 2; }
      continue;
    }
    if (a === '--vms') {
      const v = args[++i];
      if (v === undefined) { console.error('error: missing value for --vms'); return 2; }
      vms = Number(v);
      if (!Number.isInteger(vms) || vms < 1 || vms > 8) {
        console.error('error: --vms must be an integer between 1 and 8');
        return 2;
      }
      continue;
    }
    if (a === '--watermark') {
      watermark = args[++i];
      if (watermark === undefined) { console.error('error: missing value for --watermark'); return 2; }
      continue;
    }
    if (a === '-h' || a === '--help') { usage(); return 0; }
    if (a === '-v' || a === '--version') {
      console.log(require('../package.json').version);
      return 0;
    }
    if (a === '-o' || a === '--output') {
      output = args[++i];
      if (!output) { console.error('error: missing value for ' + a); return 2; }
    } else if (a === '--seed') {
      seed = args[++i];
      if (seed === undefined) { console.error('error: missing value for --seed'); return 2; }
    } else if (a.startsWith('-')) {
      console.error(`error: unknown option '${a}'`);
      return 2;
    } else if (input === null) {
      input = a;
    } else {
      console.error(`error: unexpected argument '${a}'`);
      return 2;
    }
  }
  if (!input) { usage(); return 2; }
  if (!Object.prototype.hasOwnProperty.call(PRESETS, preset)) {
    console.error(`error: unknown preset '${preset}' (expected fast, balanced or max)`);
    return 2;
  }
  const inputPath = path.resolve(input);
  if (!fs.existsSync(inputPath)) {
    console.error(`error: input file not found: ${input}`);
    return 2;
  }
  if (!output) {
    const dir = path.dirname(inputPath);
    const base = path.basename(inputPath).replace(/\.[^.]+$/, '');
    output = path.join(dir, base + '.obf.luau');
  }

  const source = fs.readFileSync(inputPath).toString('latin1').replace(/^\u00ef\u00bb\u00bf/, '');
  const t0 = Date.now();
  let result;
  try {
    result = obfuscate(source, { seed, junk, flatten, antiDebug, strictAntiDebug, outline, transforms, pools, minify, vms, preset, watermark, trap });
  } catch (err) {
    console.error(`error: ${err.message}`);
    return 1;
  }
  fs.writeFileSync(path.resolve(output), Buffer.from(result.code, 'latin1'));
  const st = result.stats;
  console.error(
    `relaph: ${input} -> ${output}\n` +
    `  seed=${result.seed} preset=${preset} vms=${st.vms} flatten=${st.flattened} ` +
    `protos=${st.protos} instructions=${st.instructions} globals=${st.globals} ` +
    `bytecode=${st.blobBytes}B output=${st.outputBytes}B time=${Date.now() - t0}ms`
  );
  return 0;
}

process.exitCode = main(process.argv);
