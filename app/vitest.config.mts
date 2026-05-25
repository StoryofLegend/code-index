import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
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
            RAG_SERVICE_URL: '',
          },
        },
      },
    ],
  },
})
