import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Each test file opens its own SQLite file, so files can run in parallel safely.
    pool: 'forks',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts', 'src/scripts/seed.ts', 'src/scripts/migrate.ts', 'src/scripts/backup.ts', 'src/scripts/restore.ts'],
      reporter: ['text', 'html', 'json-summary'],
    },
  },
});
