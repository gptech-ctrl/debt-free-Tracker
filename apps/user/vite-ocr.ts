import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Puts the text reader (Tesseract) into public/ocr/, so it is served from our own site.
 * Only the files a phone actually asks for: the worker, the three engine builds, English.
 */
export function ocrFiles(): Plugin {
  return {
    name: 'dft-ocr-files',
    config() {
      const require = createRequire(import.meta.url);
      const root = (pkg: string, from = require) => dirname(from.resolve(`${pkg}/package.json`));
      const js = root('tesseract.js');
      const core = root('tesseract.js-core', createRequire(join(js, 'package.json')));
      const out = join(dirname(require.resolve('./package.json')), 'public/ocr');
      mkdirSync(out, { recursive: true });
      const files = [
        join(js, 'dist/worker.min.js'),
        ...['', '-simd', '-relaxedsimd'].map((v) => join(core, `tesseract-core${v}-lstm.wasm.js`)),
        join(root('@tesseract.js-data/eng'), '4.0.0_best_int/eng.traineddata.gz'),
      ];
      for (const f of files) copyFileSync(f, join(out, f.slice(f.lastIndexOf('/') + 1)));
    },
  };
}
