import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from './en.json';

/** Every literal t('key') in the apps and UI package must exist in en.json (ml parity is checked separately). */
const ROOT = resolve(__dirname, '../../..');
const DIRS = ['apps/user/src', 'apps/admin/src', 'packages/ui/src'];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

describe('i18n usage', () => {
  it('has a string for every literal key used with t()', () => {
    const keys = new Set(Object.keys(en));
    const missing: string[] = [];
    for (const d of DIRS)
      for (const f of files(join(ROOT, d))) {
        const src = readFileSync(f, 'utf8');
        for (const m of src.matchAll(/\bt\(\s*'([a-z][a-z0-9_]*)'(?!\s*,\s*')/g))
          if (!keys.has(m[1]!)) missing.push(`${f.slice(ROOT.length + 1)}: ${m[1]}`);
      }
    expect(missing).toEqual([]);
  });
});
