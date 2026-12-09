// Builds the file:// fallback: process.bundle.js (three inlined, classic script) + models.js (GLBs as base64).
// Run after editing process.js:  node build-standalone.mjs <dir with node_modules/three and esbuild>
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const deps = path.resolve(process.argv[2] || '.');
const require = createRequire(path.join(deps, 'package.json'));
const esbuild = require('esbuild');
const here = path.dirname(new URL(import.meta.url).pathname);
const three = path.join(deps, 'node_modules/three');
await esbuild.build({
  entryPoints: [path.join(here, 'process.js')], bundle: true, minify: true, format: 'iife',
  globalName: 'FourestProcess', outfile: path.join(here, 'process.bundle.js'), legalComments: 'none',
  alias: { 'three/addons': path.join(three, 'examples/jsm'), three: path.join(three, 'build/three.module.js') },
});
const models = Object.fromEntries(['casual', 'farmer', 'truck'].map(n => [n, fs.readFileSync(path.join(here, 'models', n + '.glb')).toString('base64')]));
fs.writeFileSync(path.join(here, 'models.js'), 'globalThis.__PROCESS_MODELS=' + JSON.stringify(models) + ';\n');
console.log('built process.bundle.js', fs.statSync(path.join(here, 'process.bundle.js')).size, 'models.js', fs.statSync(path.join(here, 'models.js')).size);
