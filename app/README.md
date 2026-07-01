# App

Next.js + Payload CMS application for code-index. Handles the UI, collections, and business logic APIs.

## Stack

- [Next.js 16](https://nextjs.org) (App Router)
- [Payload CMS](https://payloadcms.com) — collections, admin panel, REST/GraphQL APIs
- SQLite (local dev via `payload.db`) — swap to Postgres for production

## Getting started

```bash
pnpm install
pnpm dev
```

Visit `http://localhost:3000/admin` to create your first admin user.

## Environment variables

Copy `.env.example` to `.env.local` and fill in the values:

```bash
cp .env.example .env.local
```

| Variable         | Description                                |
| ---------------- | ------------------------------------------ |
| `PAYLOAD_SECRET` | Secret string used to sign Payload JWTs    |
| `DATABASE_URL`   | SQLite file path, e.g. `file:./payload.db` |

## Project structure

```
src/
├── app/
│   ├── (frontend)/      # UI pages and layouts
│   └── (payload)/       # Payload admin routes (do not edit)
├── collections/         # Payload collection configs
└── payload.config.ts    # Main Payload config
```

## Linting & formatting

| Tool     | Config              | Scope                   |
| -------- | ------------------- | ----------------------- |
| ESLint 9 | `eslint.config.mjs` | TypeScript / JavaScript |
| Prettier | `.prettierrc.json`  | All files               |

**Prettier options:** `singleQuote`, no semicolons, `trailingComma: all`, 100 char print width.

**ESLint rules on top of `eslint-config-next`:**

| Rule                                      | Severity | Notes                                                     |
| ----------------------------------------- | -------- | --------------------------------------------------------- |
| `@typescript-eslint/no-explicit-any`      | warn     | Avoid `any`; use `unknown` or proper types                |
| `@typescript-eslint/no-unused-vars`       | warn     | Prefix with `_` to intentionally ignore                   |
| `@typescript-eslint/no-empty-object-type` | warn     | Use `Record<string, never>` instead                       |
| `@typescript-eslint/ban-ts-comment`       | warn     | Avoid `@ts-ignore`; use `@ts-expect-error` with a comment |

**Editor integration** (`.vscode/settings.json`): format on save via Prettier and ESLint auto-fix on save are enabled for all TS/JS/JSON files. Requires the [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) and [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode) extensions.

### Commands

| Command             | Description                      |
| ------------------- | -------------------------------- |
| `pnpm lint`         | Check for ESLint errors          |
| `pnpm lint:fix`     | Auto-fix ESLint errors           |
| `pnpm format`       | Format all files with Prettier   |
| `pnpm format:check` | Check formatting without writing |

## Useful commands

| Command               | Description                             |
| --------------------- | --------------------------------------- |
| `pnpm dev`            | Start dev server                        |
| `pnpm build`          | Production build                        |
| `pnpm test:coverage`  | Run Vitest with HTML/Cobertura coverage |
| `pnpm generate:types` | Regenerate `payload-types.ts`           |

## Test coverage

`pnpm test:coverage` runs the Vitest unit and integration projects with V8
coverage enabled. It writes:

- `coverage/index.html` for local inspection.
- `coverage/cobertura-coverage.xml` for GitLab coverage reports.

The coverage gate is configured in `vitest.config.mts` and fails below 80%.
The gate focuses on deterministic application logic and excludes generated,
declarative, and presentational files such as Payload generated types and UI
components.

## Switching to Postgres

Replace the adapter in `payload.config.ts`:

```ts
import { postgresAdapter } from '@payloadcms/db-postgres'

db: postgresAdapter({
  pool: { connectionString: process.env.DATABASE_URL },
})
```
