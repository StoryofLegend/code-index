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

| Variable         | Description                              |
| ---------------- | ---------------------------------------- |
| `PAYLOAD_SECRET` | Secret string used to sign Payload JWTs  |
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

## Useful commands

| Command              | Description                          |
| -------------------- | ------------------------------------ |
| `pnpm dev`           | Start dev server                     |
| `pnpm build`         | Production build                     |
| `pnpm generate:types`| Regenerate `payload-types.ts`        |
| `pnpm lint`          | Run ESLint                           |

## Switching to Postgres

Replace the adapter in `payload.config.ts`:

```ts
import { postgresAdapter } from '@payloadcms/db-postgres'

db: postgresAdapter({
  pool: { connectionString: process.env.DATABASE_URL },
})
```
