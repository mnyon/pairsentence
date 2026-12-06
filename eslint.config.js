import js from '@eslint/js';
import globals from 'globals';

export default [
  {ignores: ['dist/**', 'coverage/**', 'node_modules/**']},
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.es2021,
        structuredClone: 'readonly',
        crypto: 'readonly'
      }
    },
    rules: {
      'no-unused-vars': ['error', {argsIgnorePattern: '^_', varsIgnorePattern: '^_'}],
      'no-empty': ['error', {allowEmptyCatch: true}],
      'no-constant-condition': ['error', {checkLoops: false}]
    }
  },
  {
    files: ['plugin/**/*.mjs', 'tools/**/*.mjs', 'test/**/*.js', 'eslint.config.js'],
    languageOptions: {globals: {...globals.node}}
  },
  {
    files: ['src/adapters/**/*.js', 'src/plugin/**/*.cjs'],
    languageOptions: {globals: {...globals.browser, ...globals.node}}
  },
  {
    files: ['src/ui/**/*.js'],
    languageOptions: {globals: {...globals.browser}}
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {sourceType: 'commonjs'}
  }
];
