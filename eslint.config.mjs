import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-plugin-prettier/recommended';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/interface-name-prefix': 'off',
      '@typescript-eslint/explicit-function-return-type': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
      'no-console': 'error',
      'prettier/prettier': ['error', { singleQuote: true, trailingComma: 'all' }],
    },
  },
  // ────────────────────────────────────────────────────────────────────
  // Test / E2E files — relax strict type-checking for mocks/stubs
  //
  // Los specs mockean heavily Supabase / Prisma / DataSource. Eso dispara:
  //   - unbound-method (mocks pulled off objects without binding)
  //   - no-unsafe-* (mocks retornan Promise<any>)
  //   - explicit-return-type (describe/it callbacks son void implícito)
  //
  // Tests deben seguir PASANDO — estos toggles son ergonomía del linter,
  // no excusa para código roto. Producción (src/**/*.ts NO-spec) mantiene
  // el typing estricto completo.
  // ────────────────────────────────────────────────────────────────────
  {
    files: ['**/*.spec.ts', 'test/**/*.ts', 'e2e/**/*.ts', '**/test-utils/**'],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.spec.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
    },
  },
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      'eslint.config.mjs',
      'commitlint.config.js',
      'e2e.config.js',
      'e2e.config.d.ts',
      'scripts/**/*.mjs',
      'scripts/**/*.js',
      'scripts/**/*.ts',
    ],
  },
);
