// Production build: compiles the TypeScript API into plain JavaScript in dist/,
// so production runs with `node` alone (no tsx or other dev tools at runtime).
// npm packages stay external and are loaded from node_modules (install with --omit=dev).
import { rmSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('dist', { recursive: true, force: true });

await build({
  entryPoints: [
    'src/server.ts',
    // Its own file: run in worker threads by src/services/passwordHasher.ts.
    'src/services/passwordWorker.ts',
    'src/scripts/seed.ts',
    'src/scripts/migrate.ts',
    'src/scripts/backup.ts',
    'src/scripts/restore.ts',
  ],
  outbase: 'src',
  outdir: 'dist',
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: true,
  // The compiled server assumes production unless NODE_ENV says otherwise (see src/server.ts).
  define: { __TICKETBOOTH_BUILD_ENV__: JSON.stringify('production') },
  logLevel: 'info',
});
