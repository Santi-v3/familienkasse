// Code-Prüfung: npx eslint .
export default [
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        window: 'readonly', document: 'readonly', navigator: 'readonly', location: 'readonly', history: 'readonly',
        localStorage: 'readonly', sessionStorage: 'readonly', crypto: 'readonly', console: 'readonly', fetch: 'readonly',
        setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', requestAnimationFrame: 'readonly', cancelAnimationFrame: 'readonly', performance: 'readonly', getComputedStyle: 'readonly',
        addEventListener: 'readonly', scrollY: 'readonly', matchMedia: 'readonly', createImageBitmap: 'readonly',
        MutationObserver: 'readonly', URL: 'readonly', Notification: 'readonly', caches: 'readonly', innerWidth: 'readonly', innerHeight: 'readonly', Response: 'readonly', Request: 'readonly', atob: 'readonly', btoa: 'readonly', self: 'readonly', TextEncoder: 'readonly', File: 'readonly', Blob: 'readonly', Event: 'readonly', Intl: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
      'no-undef': 'error',
      'prefer-const': 'error',
      eqeqeq: ['error', 'smart'],
    },
  },
  { ignores: ['config.js', 'node_modules/**'] },
];
