import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';

const resolve = createRequire(import.meta.url).resolve;
const runtimeFiles = [
  ['litert_wasm_compat_internal.js', 'text/javascript'],
  ['litert_wasm_compat_internal.wasm', 'application/wasm'],
].map(([name, type]) => ({ name: `assets/${name}`, type, path: resolve(`@litertjs/core/wasm/${name}`) }));

export default defineConfig({
  plugins: [{
    name: 'painting-runtime-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const asset = runtimeFiles.find(file => request.url?.split('?')[0] === `/${file.name}`);
        if (!asset) return next();
        response.setHeader('Content-Type', asset.type);
        response.end(readFileSync(asset.path));
      });
    },
    generateBundle() {
      for (const asset of runtimeFiles) this.emitFile({ type: 'asset', fileName: asset.name, source: readFileSync(asset.path) });
    },
  }],
});
