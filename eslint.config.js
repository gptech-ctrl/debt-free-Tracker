import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-e2e/**',
      // Third-party text reader, copied in by the build (vite-ocr.ts).
      '**/public/ocr/**',
      '**/dist-demo/**',
      '**/dist-pages/**',
      '**/node_modules/**',
      'reference/**',
      'supabase/functions/_shared/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '.turbo/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        // Context modules export their provider together with its hook.
        {
          allowConstantExport: true,
          allowExportNames: [
            'useAuth',
            'GOAL_CATS',
            'usePayOf',
            'useI18n',
            'captchaRequired',
            'useSheets',
            'useSheetsOptional',
            'copyOrShow',
            'useDebtMeta',
            'typeKey',
            'subKey',
            'cardLevel',
            'queryClient',
            'persister',
            'useMemberName',
            'useSync',
            'useLocalBlobUrl',
          ],
        },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  {
    // packages/core must stay pure and dependency-free (§3).
    files: ['packages/core/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['react', 'react-*', '@supabase/*', '@dft/*'] },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='toISOString']",
          message: 'Never use toISOString() for calendar dates (§4). Use local-date helpers.',
        },
      ],
    },
  },
  prettier,
);
