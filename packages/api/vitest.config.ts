import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Edge Functions import ../_shared (copied at deploy time); point tests at the source.
const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  test: { include: ['test/**/*.test.ts'] },
  resolve: {
    alias: [
      { find: /^\.\.\/_shared\/core\/index\.ts$/, replacement: src('../core/src/index.ts') },
      { find: /^\.\.\/_shared\/api\//, replacement: src('src/') },
      { find: /^\.\.\/_shared\/i18n\//, replacement: src('../i18n/src/') },
      { find: 'npm:@supabase/supabase-js@2', replacement: '@supabase/supabase-js' },
    ],
  },
});
