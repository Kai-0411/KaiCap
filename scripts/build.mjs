// SPDX-License-Identifier: GPL-2.0-only

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const stripCacheBustPlugin = {
  name: 'strip-cache-bust',
  setup(build) {
    build.onResolve({ filter: /\?v=\d+$/ }, (args) => {
      const cleanPath = args.path.replace(/\?v=\d+$/, '');
      return { path: path.resolve(args.resolveDir, cleanPath) };
    });
  }
};

await esbuild.build({
  entryPoints: [path.join(rootDir, 'src/app.js')],
  outfile: path.join(rootDir, 'dist/app.bundle.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2022'],
  plugins: [stripCacheBustPlugin]
});

await esbuild.build({
  stdin: {
    contents: '@import "./styles/tokens.css";\n@import "./styles/app.css";\n',
    resolveDir: rootDir,
    loader: 'css'
  },
  outfile: path.join(rootDir, 'dist/app.bundle.css'),
  bundle: true,
  minify: true
});

await esbuild.build({
  entryPoints: [path.join(rootDir, 'src/core/bg-worker.js')],
  outfile: path.join(rootDir, 'dist/bg-worker.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2022']
});

console.log('Built dist/app.bundle.js, dist/bg-worker.js, and dist/app.bundle.css');
