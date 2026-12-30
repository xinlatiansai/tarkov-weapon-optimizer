import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const OUT_DIR = 'dist-mobile';

/**
 * Injects a mobile-friendly Content Security Policy into the production HTML
 * bundle while permitting HiGHS WebAssembly compilation, module workers,
 * tarkov.dev data fetches, GitHub Releases checks, and user-configured mirrors.
 */
function mobileContentSecurityPolicy(): Plugin {
  return {
    name: 'mobile-content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const policy = [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https: http:",
          "font-src 'self' data:",
          "connect-src 'self' https: http:",
          "worker-src 'self' blob:",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'none'",
        ].join('; ');
        return html.replace(
          /<head[^>]*>/i,
          (head) => `${head}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        );
      },
    },
  };
}

/**
 * Renames `index.mobile.html` to `index.html` in the production output so
 * Capacitor's WebView loads `dist-mobile/index.html` directly.
 */
function renameMobileHtmlPlugin(): Plugin {
  return {
    name: 'rename-mobile-html',
    apply: 'build',
    generateBundle(_options, bundle) {
      const mobileHtml = bundle['index.mobile.html'];
      if (mobileHtml) {
        mobileHtml.fileName = 'index.html';
        delete bundle['index.mobile.html'];
        bundle['index.html'] = mobileHtml;
      }
    },
    closeBundle() {
      const from = resolve(__dirname, OUT_DIR, 'index.mobile.html');
      const to = resolve(__dirname, OUT_DIR, 'index.html');
      if (existsSync(from)) {
        renameSync(from, to);
      }
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [react(), mobileContentSecurityPolicy(), renameMobileHtmlPlugin()],
  define: {
    __BUILD_TIME__: JSON.stringify(Date.now().toString()),
    __APP_VERSION__: JSON.stringify(process.env.VITE_APP_VERSION || pkg.version),
    __GITHUB_REPO__: JSON.stringify(process.env.VITE_GITHUB_REPO || 'xinlatiansai/tarkov-weapon-optimizer'),
  },
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.mobile.html'),
      },
    },
  },
  worker: {
    format: 'es',
  },
});
