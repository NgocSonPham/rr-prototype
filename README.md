# RevenuesRocket — Interactive UI Prototype (WorkOptional.ai)

Standalone, zero-backend interactive prototype for the **RevenuesRocket Agent OS** marketing experience, pre-seeded with the **WorkOptional.ai** (*The Ten Commandments for the AI Age*) book-launch showcase and **Ikigai** assistant.

No database, API keys, or environment files are required to run or deploy.

## Quick Start

```bash
pnpm install
pnpm dev
```

Open:
- **Full Onboarding Flow**: `http://localhost:3000/onboarding`
- **Workspace & Ikigai Chat**: `http://localhost:3000/workoptional-ai`

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Run Next.js dev server in offline mock mode |
| `pnpm build` | Production build (`NEXT_PUBLIC_MOCK=1 NEXT_PUBLIC_RELEASE_SCOPE=all RR_CONTEXT_MODE=off`) |
| `pnpm start` | Serve the production build locally |
| `pnpm typecheck` | Run TypeScript checks on `@rr/web` |
| `pnpm lint` | Run ESLint on `@rr/web` |
| `pnpm test` | Run Vitest unit & component tests |

## Key UI Directories

- `apps/web/src/components/onboarding/` — 4-step Onboarding (`Company` → `Brand Kit` → `Brand Book` → `Meet Your Team`)
- `apps/web/src/components/assistant/` — Shared Ikigai Chat, Composer (`+` Upload / Brand Assets), Thinking steps & Artifact Panel
- `apps/web/src/components/project-os/` — Campaigns (Board/List/Archived), 5-tab Campaign Detail (`Overview` · `Content` · `Approvals` · `Analytics` · `Running`)
- `apps/web/src/components/approvals/` — Inbox-Zero Approvals, 10-Idea Guided Review Tour & Review/Rework flows
- `apps/web/src/components/content-os/` — Content Library, Inline WYSIWYG `Edit with Ikigai`, Schedule & Live Post Insights
- `apps/web/src/components/shell/` — App Shell, Sidenav (`AI Engine` / `Settings`), Resizable Notion-style Ikigai Dock
- `apps/web/public/demo/workoptional/` — Brand logo and curated launch media assets

## Deploying to Vercel

- **Root Directory**: `apps/web`
- **Build Command**: `NEXT_PUBLIC_MOCK=1 NEXT_PUBLIC_RELEASE_SCOPE=all RR_CONTEXT_MODE=off pnpm build`
- **Install Command**: `pnpm install --frozen-lockfile`
- **Environment Variables**: Already declared in `apps/web/vercel.json` (zero secrets needed).
