# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project

Rootplate ("Good health starts on your plate"): a Next.js 16 app (package name `rootplate`). The user uploads a photo of a meal or answers a questionnaire, and Claude returns its foods, ingredients with grams and calories, nutrients, a health score, compatibility notes and food pairings. The product plan is in `Food Health MVP plan.pdf`. The UI design is in Figma: https://www.figma.com/design/3tUSD4GCY8N8wrM84gvnb7 (fileKey `3tUSD4GCY8N8wrM84gvnb7`).

Next.js 16.4 with React 19.3, Tailwind CSS 4 (loaded through the `@tailwindcss/turbopack` loader in `next.config.ts`), Zod 4 and `@anthropic-ai/sdk`. `next.config.ts` turns on `cacheComponents` and `partialPrefetching`. As AGENTS.md says, check `node_modules/next/dist/docs/` before using Next.js APIs. For example, `layout.tsx` uses the global `LayoutProps<"/">` type.

## Commands

```bash
npm install
cp .env.example .env.local   # set ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
npm run build
npm run format               # Prettier (printWidth 100); CI runs format:check
npm run lint                 # ESLint 9 flat config (next core-web-vitals + typescript)
npm run typecheck            # next typegen + tsc --noEmit (typegen creates the global LayoutProps/PageProps types)
npm test                     # Vitest, all tests (vitest.config.mts)
npm run test:e2e             # Playwright (e2e/), builds + starts the app on :3100; one test: npx playwright test -g "photo journey"
npx vitest run src/lib/__tests__/rate-limit.test.ts   # one file;  add -t "name" for one test
```

Tests are Vitest, in `src/**/__tests__/*.test.ts`, and never call the real Anthropic API. `corrections.ts` resolves its file from `process.cwd()` on each call, so tests spy on `process.cwd` to use a temp folder. `rate-limit.ts` reads env and keeps counts at module level, so tests `vi.stubEnv` then `vi.resetModules()` and re-import, with fake `Date`. Route tests (`src/app/api/__tests__/routes.test.ts`) mock `@anthropic-ai/sdk` with a subclass whose `beta.messages.parse` is a `vi.fn()`, so the real error classes and `analyze.ts` prompt code run; build SDK errors with `Anthropic.APIError.generate(status, body, message, headers)`. Browser tests fake `/api/*` with `page.route` via `e2e/fake-api.ts` (fixtures typed by `src/lib/schema.ts`); Next renders an empty `role="alert"` route announcer, so filter alerts by text. CI runs them in a separate `Browser tests` job that `CI result` also requires. CI (`.github/workflows/ci.yml`) runs `npm ci`, then lint, typecheck, tests if present, build and format check (each runs even if an earlier one fails) on every pull request and on pushes to `main` and `dev`, without an `ANTHROPIC_API_KEY`. Node is pinned to 26 in `.nvmrc`; CI tests Node 24 and 26 (`engines`: `^24 || >=26`, since Vitest 5 skips Node 25; enforced by `engine-strict` in `.npmrc`). Branch protection should require the single `CI result` check. PRs go into `dev` and use `.github/pull_request_template.md` (Linear ticket + Figma frame). Line endings are LF (`.gitattributes`).

Environment variables (see `.env.example`): `ANTHROPIC_API_KEY` (required), `ANTHROPIC_MODEL` (default `claude-opus-5-5`), `ADMIN_TOKEN` (required in production for `/corrections`), and `RATE_LIMIT_*_PER_HOUR` / `DAILY_AI_CALL_LIMIT`.

## Architecture

**Client flow.** `src/app/page.tsx` is one client component that runs a step machine: `start → confirm → result` when the user takes a photo and accepts the detection, otherwise `start → questions → review → result`. Before upload, the browser shrinks photos to 1568 px at most (`lib/resize-image.ts`). The questions are defined in `lib/questions.ts`, and `buildDescription` turns the answers into the text description sent to the API. The user cannot type free text about the meal. `ResultCard` rescales portions, calories and nutrients in the browser, with no new AI call.

**API routes** (`src/app/api/*/route.ts`). Every route follows the same pattern: first `rateLimit(req, route)`, then `missingKeyResponse()`, then it parses the `FormData`/JSON body with Zod, calls a function in `lib/`, and maps errors through `errorResponse()` in `lib/api-helpers.ts`. `AnalysisError` maps to 422, an invalid API key to 503, an AI rate limit to 429, other API errors to 502 and anything else to 500. Public messages never name env vars or files: a missing or invalid key returns the generic `UNAVAILABLE` text (503) and the detail goes to the server log. Photo types and the 5 MB limit live in `lib/photo-rules.ts`, shared by the browser check in `page.tsx` and `readImage()`; the server takes JPEG/PNG/WebP only, and `resizeImage` converts other readable images (HEIC, AVIF, a GIF's first frame) to JPEG in the browser first. `POST /api/corrections` answers 503 when the review queue is full, and the page only thanks the user when a correction was really saved.

- `describe`: a quick photo check. It calls `detectFood` and returns a `Detection`.
- `analyze`: the full analysis from `text` and an optional `image`, plus optional `nameFixes` (the user's corrected food names).
- `corrections`: POST is public and rate-limited. GET, PATCH and DELETE are admin-only (the `x-admin-token` header, checked in `lib/admin.ts`).

**Claude calls** (`src/lib/analyze.ts`). Both calls use `client.beta.messages.parse` with `output_config.format: betaZodOutputFormat(Schema)`, so responses come back as typed `parsed_output` and the code never parses JSON by hand. The schemas in `lib/schema.ts` are the contract between Claude and the UI. A field's `.describe()` text acts as instructions to the model, so to change what Claude returns, edit the schema and the `SYSTEM` prompt together. A `LEGACY_MODEL` regex removes `effort` and the server-side fallback beta for older models that reject them. `checkStop` turns `refusal`/`max_tokens` stops into user-facing `AnalysisError`s.

**Corrections loop** (`src/lib/corrections.ts`). Claude can't be retrained, so the app saves corrected food names and adds them to the prompt instead. Users submit corrections, which are stored as `pending` in `data/corrections.json` (gitignored, on local disk). An admin approves them at `/corrections`. `relevantCorrections()` ranks the approved ones by keyword overlap, then frequency, then recency, and adds the top 25 to every detect and analyze prompt in a `<past_corrections>` block. The user's own re-analysis gets their fixes right away through `nameFixes` / `<user_confirmed_names>`.

**Known MVP limits.** Rate-limit counters (`lib/rate-limit.ts`) live in server memory, so they reset on restart and are counted per instance. Corrections are a JSON file on disk, which serverless hosts don't keep. The planned phase 2 moves to Postgres (Neon or Supabase) with Drizzle, image storage, history and sign-in.

## UI conventions

- Design tokens are CSS variables in `src/app/globals.css` with the same names and Light/Dark values as the Figma "Rootplate colours" collection (21 variables), mapped to Tailwind names in `@theme inline`: `bg`, `surface`, `surface-2`, `line`, `line-strong`, `ink`, `muted`, `brand`, `brand-strong`, `brand-soft`, `on-brand`, `good`/`warn`/`bad`/`info` with `-soft` variants, `saffron`, `tomato`, plus `shadow-card` and `animate-rise`. Dark mode is handled only by redefining these variables, so use the token classes, not raw colours or `dark:` variants.
- Type: use the Figma type scale utilities `text-display`, `text-h1`, `text-h2`, `text-h3`, `text-body`, `text-body-m`, `text-label`, `text-small`, `text-small-b`, `text-caption`, `text-num` (each sets size, line height, tracking and weight; a `font-*` class overrides the weight). No arbitrary `text-[..px]` or Tailwind default sizes. `text-wordmark`/`text-wordmark-hero` are logo sizes.
- Buttons: `<Button>` from `src/components/Button.tsx` (variants `primary`, `secondary`, `ghost`, `soft`; sizes `default` 48px and `small` 40px; `icon`/`iconEnd`, `loading`/`loadingLabel`; renders a Next `Link` when given `href`). It matches the Figma Foundations buttons and the "States (reference)" board. Use `buttonClasses()` only for an element that can't be a `Button`. Exceptions: the Dialog's icon-only Close (a bare 20px X, as in Figma) and the TextField's inline Show/Hide are small plain buttons with their own focus ring. Don't pass padding or colour overrides through `className`: Tailwind orders utilities by property, so they won't reliably win.
- Choices: `<OptionGroup type="single" | "multi">` from `src/components/Option.tsx` (Figma Option/Default and Option/Selected). Single is a radio group (one tab stop, arrows move and select), multi a checkbox group (arrows move, Space toggles). It reports `onSelect(value)` and the parent owns the rules (for example "None" clearing other choices). Options can have a `description` line and a `trailing` value such as a price. Browser tests find options by role `radio`/`checkbox`, not `button`.
- Overlays and forms: `<Dialog>` / `<Sheet>` (`components/Dialog.tsx`, native `<dialog>` + `showModal()`: focus stays inside, Escape and backdrop tap call `onClose`, focus returns to the opener; Sheet is a bottom sheet below `sm`), `useToast()("Link copied")` from `components/Toast.tsx` (`ToastProvider` is in the root layout; the visible toast is a top-layer popover so it shows above an open dialog, announced through a `role="status"` live region), and `<TextField label help error type>` (`components/TextField.tsx`; errors and help are linked with `aria-describedby`, `type="password"` gets Show/Hide). The backdrop uses the `scrim` token. Browser tests for these run against `/dev-components`, which exists only when built with `E2E_DEV_PAGES=1` (set by `playwright.config.ts`) and is a 404 otherwise.
- Other shared primitives are in `src/components/ui.tsx`: `Card`, `SiteHeader` and `ErrorBanner`. Icons are the 23 Figma icons (`public/icons/*.svg`, the Figma exports unchanged), drawn by `components/icons.tsx` as a CSS mask filled with `currentColor` (`.icon` in globals.css): use `<CameraIcon className="size-4" />` or `<Icon name="camera" />`, and pass `label` when the icon carries meaning (otherwise it's `aria-hidden`). To add an icon, export it from Figma into `public/icons/` and add its name to `ICON_NAMES`. An icon that reports a status (a tick, cross, alert or info sign meaning success, failure, warning or notice) always uses `<StatusIcon kind tone size>`: a circle, never a rounded square. A plain glyph used as decoration (like the disclaimer's info icon) can use the icon directly. Masked icons need the `forced-colors` and `print` rules in globals.css; keep them. The font is Plus Jakarta Sans (`--font-jakarta`).
- Every result shows the health disclaimer (`components/Disclaimer.tsx`), and calories are shown as ranges.
- Import paths use the `@/*` alias for `src/*`.
