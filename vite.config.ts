import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/** Writes sw.js with the list of files that make up the game, so it opens without internet. The big face finder is kept only once somebody used it. */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter(f => !/vision|\.woff$|\.map$|\.html$/.test(f)).sort(), list = ['./', './icon.svg', './manifest.webmanifest', ...files.map(f => './' + f)];
    const src = readFileSync('src/sw.js', 'utf8').replace('__FILES__', JSON.stringify(list)).replace('__VERSION__', createHash('sha1').update(list.join()).digest('hex').slice(0, 10));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
  },
});

// base './' so the build works from any GitHub Pages sub-path (https://<user>.github.io/<repo>/)
export default defineConfig({
  base: './',
  plugins: [offline()],
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
