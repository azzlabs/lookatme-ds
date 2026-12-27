import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/db/cli.ts', 'src/modules/imports/pdfWorker.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // The shared/ code is TypeScript source: it must be included in the bundle.
  noExternal: ['@lookatme/shared'],
});
