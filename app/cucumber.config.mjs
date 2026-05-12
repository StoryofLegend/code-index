const cucumberConfig = {
  paths: ['tests/bdd/features/**/*.feature'],
  import: [
    'tests/bdd/support/world.ts',
    'tests/bdd/support/hooks.ts',
    'tests/bdd/steps/**/*.ts',
  ],
  format: ['@cucumber/pretty-formatter'],
  publishQuiet: true,
  // Scenari marcati @pending sono documentazione / work in progress (es. indicizzazione_repository.feature).
  tags: 'not @pending',
}

export default cucumberConfig
