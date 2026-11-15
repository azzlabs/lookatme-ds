import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/db/cli.ts', 'src/modules/imports/pdfWorker.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Il codice di shared/ è TypeScript sorgente: va incluso nel bundle.
  noExternal: ['@lookatme/shared'],
});
