const cucumberConfig = {
  paths: ['tests/bdd/features/**/*.feature'],
  import: [
    'tests/bdd/support/world.ts',
    'tests/bdd/support/hooks.ts',
    'tests/bdd/steps/**/*.ts',
  ],
  format: ['@cucumber/pretty-formatter'],
  publishQuiet: true,
  // Scenari marcati @pending e @manual sono documentazione o verifiche manuali.
  tags: 'not @pending and not @manual',
}

export default cucumberConfig
