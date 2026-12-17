import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Edge Functions import core from ../_shared/core (copied at deploy time); point tests at the source.
const core = fileURLToPath(new URL('../core/src/index.ts', import.meta.url));

export default defineConfig({
  test: { include: ['test/**/*.test.ts'] },
  resolve: { alias: [{ find: /^\.\.\/_shared\/core\/index\.ts$/, replacement: core }] },
});
