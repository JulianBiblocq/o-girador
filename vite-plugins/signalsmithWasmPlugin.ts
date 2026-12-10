import fs from 'fs';
import path from 'path';
import type { Plugin } from 'vite';

const VIRTUAL_ID = 'virtual:signalsmith-stretch-wasm-base64';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

/**
 * Extrait la charge WASM base64 embarquée dans `node_modules/signalsmith-stretch/SignalsmithStretch.mjs`
 * et l'expose via un module virtuel 100 % autonome (Web Worker, Build Prod, PWA et Vitest).
 */
export function signalsmithWasmPlugin(): Plugin {
  let rootDir = process.cwd();
  let cachedBase64: string | null = null;

  function loadEmbeddedWasmBase64(): string {
    if (cachedBase64) return cachedBase64;
    const pkgPath = path.resolve(rootDir, 'node_modules/signalsmith-stretch/SignalsmithStretch.mjs');
    const source = fs.readFileSync(pkgPath, 'utf8');
    const match = source.match(/data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)/);
    if (!match || !match[1]) {
      throw new Error('[signalsmithWasmPlugin] Base64 WASM payload introuvable dans SignalsmithStretch.mjs');
    }
    cachedBase64 = match[1];
    return cachedBase64;
  }

  return {
    name: 'vite-plugin-signalsmith-stretch-wasm',
    configResolved(config) {
      rootDir = config.root;
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const base64 = loadEmbeddedWasmBase64();
      return `export default ${JSON.stringify(base64)};`;
    },
  };
}
