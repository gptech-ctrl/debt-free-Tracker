// Copies shared code into supabase/functions/_shared before deploying Edge Functions (§3):
//   core (all of packages/core/src), i18n dictionaries, and the API row mappers with their
//   imports rewritten for Deno. Tests are skipped.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const shared = here('../supabase/functions/_shared/');
for (const d of ['core', 'i18n', 'api']) rmSync(shared + d, { recursive: true, force: true });

cpSync(here('../packages/core/src'), shared + 'core', {
  recursive: true,
  filter: (p) => !p.endsWith('.test.ts'),
});
mkdirSync(shared + 'i18n', { recursive: true });
for (const f of ['en.json', 'ml.json'])
  cpSync(here(`../packages/i18n/src/${f}`), shared + `i18n/${f}`);
mkdirSync(shared + 'api', { recursive: true });
for (const f of ['mappers.ts', 'database.types.ts']) {
  const src = readFileSync(here(`../packages/api/src/${f}`), 'utf8')
    .replace(/from '@dft\/core'/g, "from '../core/index.ts'")
    .replace(/from '\.\/database\.types'/g, "from './database.types.ts'");
  writeFileSync(shared + `api/${f}`, src);
}
console.log(`Copied core, i18n and api mappers -> ${shared}`);
