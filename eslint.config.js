import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist', 'public'] },
  js.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, K: 'readonly', PT: 'readonly' } },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-cond-assign': 'off',
      'no-useless-assignment': 'off',
      'no-constant-condition': ['error', { checkLoops: false }],
    },
  },
  // the tools run in Node, but the functions they send to the page run in the browser, where K is the game
  {
    files: ['tools/**', 'test/**', '*.config.js'],
    languageOptions: {
      globals: {
        ...globals.node,
        K: 'readonly',
        Pilot: 'readonly',
        go: 'readonly',
        T: 'readonly',
        step: 'readonly',
        cap: 'readonly',
      },
    },
  },
];
