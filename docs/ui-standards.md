# UI Standards

Short reference for frontend UI conventions in this project.

## Prefer shadcn components

- Prefer components from `@/components/ui` whenever possible (`Button`, `Input`, `Card`, etc.).
- Add new reusable primitives under `app/src/components/ui/`.
- Export every UI component from `app/src/components/ui/index.ts` so usage stays consistent.

Example import:

```tsx
import { Button, Input, Label } from '@/components/ui'
```

Documentation can be found [here](https://ui.shadcn.com/docs)

## Components folder structure

- `app/src/components/ui/`: reusable, design-system-like primitives.
- `app/src/components/layout/`: page-level layout elements (header, shell, navigation blocks).

Rule of thumb:

- If it can be reused across pages/features, it belongs in `ui/`.
- If it structures a page or section, it belongs in `layout/`.

## API integration

TanStack Query is the standard library for frontend server-state management in this project: it helps with fetching/mutating data, caching, syncing, and background updates in a consistent way.

How to use it here:



- Use `useQuery` for reads and `useMutation` for writes (forms, create/update/delete flows).
- Keep network functions in `app/src/lib/api/` and validate payloads/responses with Zod before using them in UI.

Reference documentation: [TanStack Query React overview](https://tanstack.com/query/v5/docs/framework/react/overview)

## Additional conventions

- Keep page files in `app/src/app/(frontend)/` focused on composition, not low-level styling logic.
- Prefer utility classes and shared UI components over ad-hoc custom HTML/CSS.

