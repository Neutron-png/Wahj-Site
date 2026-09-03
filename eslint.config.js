import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const nodeGlobals = { ...globals.node };
const workerGlobals = {
  console: 'readonly',
  crypto: 'readonly',
  atob: 'readonly',
  btoa: 'readonly',
  fetch: 'readonly',
  Response: 'readonly',
  Request: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  FormData: 'readonly',
};

export default tseslint.config(
  { ignores: ['dist', 'dist-site', 'node_modules', '.wrangler', 'legacy-site', 'public/**', 'supabase'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,mjs}'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      'no-control-regex': 'off',
    },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs'],
    languageOptions: { globals: nodeGlobals },
  },
  {
    files: ['worker/**/*.ts'],
    languageOptions: { globals: workerGlobals },
  },
  {
    files: ['src/**/*.tsx', 'src/**/*.ts', 'tests/unit/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
  },
);
