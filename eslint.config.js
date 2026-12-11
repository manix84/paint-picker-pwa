import tseslint from 'typescript-eslint';

export default [
  { ignores: ['dist/**', 'dist-pages/**'] },
  ...tseslint.configs.recommended,
  { rules: { '@typescript-eslint/no-non-null-assertion': 'error' } },
];
