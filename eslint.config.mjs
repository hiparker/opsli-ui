import ts from 'typescript-eslint'
export default ts.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'vue-admin-better/**', '**/coverage/**'] },
  ...ts.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
)
