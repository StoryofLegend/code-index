import nextConfig from 'eslint-config-next'

// @typescript-eslint is bundled inside eslint-config-next — extract it so
// custom rules referencing it can be placed in their own config block.
const tsPlugin = nextConfig.find((c) => c.plugins?.['@typescript-eslint'])?.plugins[
  '@typescript-eslint'
]

const eslintConfig = [
  ...nextConfig,
  {
    plugins: { '@typescript-eslint': tsPlugin },
    rules: {
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          args: 'after-used',
          ignoreRestSiblings: false,
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^(_|ignore)',
        },
      ],
    },
  },
  {
    ignores: ['.next/', 'coverage/', 'node_modules/'],
  },
]

export default eslintConfig
