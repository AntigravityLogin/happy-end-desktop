// ESLint flat config: CommonJS для main/providers, браузерные глобалы для renderer.
const globals = require('globals');

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'src/renderer/vendor/**',
      'src/providers/scratch_*.js',
      'scripts/copy-logo.js',
      'test/fixtures/**',
      'coverage/**',
    ],
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
      },
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'after-used', caughtErrors: 'none' }],
      'no-empty': 'warn',
      'no-control-regex': 'warn',
      eqeqeq: ['warn', 'smart'],
      'no-var': 'off',
    },
  },
  {
    files: ['src/renderer/js/**/*.js'],
    rules: {
      // Классические скрипты + inline-обработчики в index.html: функции app.js вызываются по имени из HTML
      'no-unused-vars': 'off',
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        window: 'writable',
        document: 'readonly',
        localStorage: 'readonly',
        Hls: 'readonly',
        DoramaPlayer: 'readonly',
        Storage: 'writable',
        // функции app.js вызываются из inline-обработчиков index.html
        openDorama: 'readonly',
        openActorModal: 'readonly',
        getActorFallbackSvg: 'readonly',
        // escapeHtml объявлена в security.js (классические скрипты → глобальная область)
        escapeHtml: 'readonly',
      },
    },
  },
  {
    // scripts/*.js могут отсутствовать в репозитории — правило только для существующих файлов
    files: ['test/**/*.js'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
];
