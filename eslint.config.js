import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// Единый flat-конфиг ESLint на всю монорепу (apps/* + packages/*).
export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/*.config.js', '**/*.config.mjs'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // Отключает правила, конфликтующие с Prettier — должен идти последним.
  prettier,
);
