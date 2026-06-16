import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: `${srcDir}/` }],
  },
  test: {
    environment: 'happy-dom',
    // Stop happy-dom from actually fetching/executing external <script src> so
    // tests drive the loader script's load/error lifecycle deterministically.
    environmentOptions: {
      happyDOM: {
        settings: {
          disableJavaScriptFileLoading: true,
          disableJavaScriptEvaluation: true,
          disableCSSFileLoading: true,
        },
      },
    },
    globals: true,
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
    // happy-dom logs a DOMException for every external <script> it refuses to
    // fetch (file loading is disabled on purpose); drop just that noise.
    onConsoleLog(log) {
      if (log.includes('JavaScript file loading is disabled')) return false;
      return undefined;
    },
  },
});
