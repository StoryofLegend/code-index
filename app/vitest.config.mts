import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage',
      reporter: ['text', 'html', ['cobertura', { file: 'cobertura-coverage.xml' }]],
      thresholds: {
        branches: 80,
        functions: 80,
        lines: 80,
        statements: 80,
      },
      exclude: [
        'coverage/**',
        '.next/**',
        'tests/**',
        '**/*.config.*',
        '**/*.d.ts',
        'src/app/(frontend)/**',
        'src/payload-types.ts',
        'src/payload.config.ts',
        'src/app/(payload)/**',
        'src/collections/**',
        'src/components/**',
        'src/lib/server/mcp-static-analysis.ts',
        'src/lib/server/static-analysis.ts',
        'src/lib/utils.ts',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: [
            'tests/unit/**/*.test.ts',
            'tests/unit/**/*.test.tsx',
            'src/**/*.test.ts',
            'src/**/*.test.tsx',
          ],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'int',
          include: ['tests/int/**/*.int.spec.ts'],
          environment: 'node',
          setupFiles: ['./vitest.setup.ts'],
          fileParallelism: false,
          // In-memory SQLite: ogni processo ottiene un DB fresco,
          // eliminando conflitti di schema tra file eseguiti separatamente.
          // RAG_SERVICE_URL vuoto: evita chiamate reali al RAG service non ancora sviluppato.
          env: {
            DATABASE_URL: ':memory:',
            PAYLOAD_SECRET: 'test-payload-secret',
            RAG_SERVICE_URL: '',
          },
        },
      },
    ],
  },
})
