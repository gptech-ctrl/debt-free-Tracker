// Final touches on the GitHub Pages build (apps/user/dist-pages).
import { existsSync, writeFileSync } from 'node:fs';

const out = new URL('../apps/user/dist-pages/', import.meta.url);
for (const f of ['index.html', 'sw.js', 'admin/index.html', 'admin/sw.js']) {
  if (!existsSync(new URL(f, out))) throw new Error(`pages build is missing ${f}`);
}
// Serve the files as they are (no Jekyll processing).
writeFileSync(new URL('.nojekyll', out), '');
console.log('GitHub Pages build ready: apps/user/dist-pages');
