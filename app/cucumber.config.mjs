const cucumberConfig = {
  paths: ['tests/bdd/features/**/*.feature'],
  import: [
    'tests/bdd/support/world.ts',
    'tests/bdd/support/hooks.ts',
    'tests/bdd/steps/**/*.ts',
  ],
  format: ['@cucumber/pretty-formatter'],
  publishQuiet: true,
}

export default cucumberConfig
