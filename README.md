# Rootplate

**Good health starts from your plate.**

Upload a photo of a meal or answer a few questions about it, and get back each food's name, its ingredients with grams and calories, the total calories, nutrients, a health score, whether the ingredients go well together, and foods that pair well or badly with it.

Built with Next.js 16, React 19, Tailwind CSS 4 and the Claude API (vision and structured JSON output).

## Run it locally

You need Node.js 24 or newer (`.nvmrc` pins 26; `nvm use` picks it up) and an Anthropic API key ([get one here](https://platform.claude.com/settings/keys)).

```bash
npm install
cp .env.example .env.local     # then paste your key into .env.local
npm run dev
```

Open http://localhost:3000.

## Environment variables

Set these in `.env.local`. `.env.example` lists every variable the code reads.

| Variable                                            | Required           | Default           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                                 | Yes                |                   | Key for the Claude API.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `ANTHROPIC_MODEL`                                   | No                 | `claude-opus-5-5` | The Claude model used for detection and analysis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ANTHROPIC_MODEL_DETECT`, `ANTHROPIC_MODEL_ANALYZE` | No                 | `ANTHROPIC_MODEL` | A model for one step only: the quick photo look, or the full analysis. Check quality first (see AI cost).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ADMIN_TOKEN`                                       | In production      |                   | Key for the `/admin/corrections` review page, at least 32 random characters (`openssl rand -hex 32`; at least 8 different characters). In production the server won't start without it (it logs why and exits); in development, admin actions work without it. Wrong keys beyond 10 per address in any hour get a 429; the right key always works (the address can be faked until the host's proxy is trusted, ROO-132, so refusing it would let anyone lock the admin out). The 429 doesn't slow guessing (a wrong key still gets an answer): the key's length and randomness are what stop it. The startup check only catches obvious mistakes (too short, too few different characters, a repeated block), so generate the key. A key that breaks these rules blocks the page in development too. |
| `RATE_LIMIT_DESCRIBE_PER_HOUR`                      | No                 | `30`              | Photo checks per visitor per hour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `RATE_LIMIT_ANALYZE_PER_HOUR`                       | No                 | `20`              | Analyses per visitor per hour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `RATE_LIMIT_CORRECTIONS_PER_HOUR`                   | No                 | `20`              | Correction submissions per visitor per hour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `RATE_LIMIT_ALL_CORRECTIONS_PER_HOUR`               | No                 | `5000`            | Correction submissions from all visitors together per hour (bounds the stored counts while addresses can be faked, ROO-132).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `RATE_LIMIT_AUTH_PER_HOUR`                          | No                 | `50`              | Sign-in, sign-up and password requests per address per hour (see Sign-in).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `RATE_LIMIT_AUTH_PER_EMAIL_PER_HOUR`                | No                 | `10`              | Sign-in attempts naming one email address from one address, password checks per account, and reset or confirmation emails sent to one address (past it, nothing more is sent, quietly; from the sign-up and reset tickets, whose email code calls `mayEmailLink`), per hour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `RATE_LIMIT_ALL_AUTH_PER_HOUR`                      | No                 | `5000`            | Sign-ups and email-link requests (password reset, confirmation) from everyone together per hour (bounds the stored counts and the emails while addresses can be faked, ROO-132). Signing in is never in it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`          | For Google sign-in |                   | The Google Cloud OAuth client for "Continue with Google" (see Sign-in). Without both, Google sign-in is off; with both, it stays off until the sign-in page turns it on (`GOOGLE_SIGN_IN_READY`, ROO-67), which startup warns about.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DAILY_AI_CALL_LIMIT`                               | No                 | `500`             | Claude calls from all visitors together in 24 hours.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DATABASE_URL`                                      | In production      |                   | The Postgres connection the app uses (Supabase's Transaction pooler, port 6543; locally, the `docker compose` database). Required in production (the server won't start without it). In development it can be left out: an embedded database in `data/pglite` is used. See Database.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DIRECT_URL`                                        | No                 | `DATABASE_URL`    | The connection migrations run over (Supabase's Session pooler or direct connection, port 5432), as the Transaction pooler can't run them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ALLOW_EMBEDDED_DATABASE`                           | No                 |                   | `1` lets production run on an embedded database (`DATABASE_URL=pglite:...`). Only the browser tests' build sets it; a real deployment never should (its data would stay in one process, on local disk).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`         | In production      |                   | Where saved meals' photos are stored: the Supabase project's URL and its service role key (secret, server only). Photos go to a private bucket and are shown through signed links that expire. The server won't start in production without them, and the Content Security Policy allows images from this address only when it is also set for the build (without it, from any `*.supabase.co` project). In development they can be left out: photos go to `data/photos`.                                                                                                                                                                                                                                                                                                                            |
| `SUPABASE_PHOTO_BUCKET`                             | No                 | `meal-photos`     | The private Storage bucket for photos (create it in the Supabase dashboard with "Public" off).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `CRON_SECRET`                                       | On Vercel          |                   | The key Vercel Cron sends to the hourly prune job (`/api/cron/prune`), at least 16 random characters (`openssl rand -hex 32`). Without it the job is refused. See Deploying.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `RESEND_API_KEY`                                    | In production      |                   | The Resend key for sending email (see Email). In development it can be left out: emails are written to `data/emails` instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `EMAIL_FROM`                                        | With a key         |                   | The sender, on the domain verified in Resend: `Rootplate <hello@mail.example.com>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `EMAIL_PREVIEW`                                     | No                 |                   | `1` writes emails to `data/emails` even with a key. Real production refuses to send with it (and logs why); Vercel previews and the browser tests' build may use it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Database

Postgres (Supabase in production) through [Drizzle](https://orm.drizzle.team). The schema is `src/db/schema.ts`, and every change to it is a migration in `drizzle/`.

**Local setup, once:** start a local Postgres and build it.

```bash
docker compose up -d --wait db      # Postgres 17 on localhost:5432 (docker-compose.yml)
# in .env.local: DATABASE_URL=postgres://postgres:postgres@localhost:5432/rootplate
npm run db:setup             # builds every table, then adds sample data
```

**With no setup at all:** leave `DATABASE_URL` out in development and the app uses an embedded Postgres ([PGlite](https://pglite.dev)) in `data/pglite`, with the migrations applied when it opens. Production won't start without a real `DATABASE_URL`.

Or use a Supabase project: put its two connection strings in `.env.local` (`.env.example` says which is which) and run `npm run db:migrate` alone (the seed only works on a database on this machine). Any database that isn't on this machine is reached over TLS (`sslmode=require` is added unless the URL sets its own).

| Command                         | What it does                                                                                                                                                                                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run db:setup`              | `db:migrate`, then `db:seed`: the one command for a new database.                                                                                                                                                                                                                           |
| `npm run db:migrate`            | Applies the migrations in `drizzle/` that haven't run yet.                                                                                                                                                                                                                                  |
| `npm run db:seed`               | Adds sample data (a person with a saved meal, and two corrections). Safe to run again. It refuses a database that isn't on this machine (`npm run db:seed -- --force` to override), so it never reaches the live one.                                                                       |
| `npm run db:generate`           | After editing `src/db/schema.ts`: writes the new migration. Commit it with the change. Never edit a migration that has run; add a new one.                                                                                                                                                  |
| `npm run db:studio`             | Opens Drizzle Studio to browse the data.                                                                                                                                                                                                                                                    |
| `npm run db:import-corrections` | Moves the corrections from an old `data/corrections.json` into `DATABASE_URL`'s database (before ROO-22 they lived in that file). Once per database: it notes each in `data/corrections.json.imported`, and the server warns at startup while the file hasn't been moved into its database. |

The tables: `users`, `meals` (the saved analysis, photo path, calories and score), `corrections`, `share_links`, `credit_ledger`, `subscriptions` and `payments`. Every table has Row Level Security on with no policies, so Supabase's public Data API can read nothing; the app uses its own server connection. The tests apply the migrations to an empty in-process Postgres ([PGlite](https://pglite.dev)), so neither they nor CI need a database, and fail when `schema.ts` changes without its migration.

## Checks and tests

```bash
npm run format        # format everything with Prettier
npm run format:check  # check formatting without changing files
npm run lint          # ESLint
npm run typecheck     # generate Next.js route types, then tsc
npm run build         # production build
npm test              # unit tests (Vitest), no network or API key needed
npm run test:watch    # tests in watch mode
npm run test:e2e      # browser tests (Playwright); first run: npx playwright install chromium
npx vitest run src/lib/__tests__/questions.test.ts   # one test file
npx vitest run -t "Retry-After"                      # tests whose name matches
```

Unit tests live next to the code in `__tests__` folders and end in `.test.ts`. They use an empty Postgres in memory for each test file (`DATABASE_URL=pglite:memory`, set in `vitest.config.mts`) and a fake clock for rate limits, and never call the Anthropic API. Browser tests live in `e2e/`. They build and start the app, fake the API answers in the browser, and run on a 390 px phone size and a 1440 px desktop size. A failed run keeps a trace and screenshot in `test-results/` (`npx playwright show-trace <trace.zip>`). CI (`.github/workflows/ci.yml`) runs lint, type check, tests, build and the format check on every pull request on Node 24 and 26, and the `CI result` check sums them up.

Pull requests go into `dev`. Each one links its Linear ticket and, for UI work, the Figma frame (see the pull request template).

## Folder layout

```
src/
  app/                 Pages and API routes (Next.js App Router)
    (flow)/            The analysis flow: / and its steps under /analyse/ (one layout)
    admin/corrections/ Admin page to review corrected food names
    api/describe/      Quick look at a photo (what is this meal?)
    api/analyze/       Full nutrition analysis
    api/corrections/   Submit corrections (public) and review them (admin)
    api/photos/        Serves a stored photo through a signed link (development only)
  components/          UI: questionnaire, shared primitives in ui.tsx, icons, logo,
                       wordmark, health disclaimer
    flow/              One component per step (start, confirm, questions, review,
                       analysing, results) and useMealFlow, which makes the requests
    results/           The results: summary, nutrients, food cards, name correction,
                       health, compatibility and pairings
  lib/                 Server and shared logic
    analyze.ts         Claude calls and prompts
    schema.ts          Zod schemas for what Claude must return
    questions.ts       The 10 questions and the description built from the answers
    corrections.ts     Correction store and the ranking used in prompts
    rate-limit.ts      Per-visitor and daily limits
    photo-storage.ts   Saved meals' photos (Supabase Storage, or data/photos locally)
    server-key.ts      Secret keys derived from ADMIN_TOKEN (address hashes, photo links)
    admin.ts           Admin key check
    api-helpers.ts     Shared request validation and error responses
    resize-image.ts    Shrinks photos in the browser before upload
    flow.ts            The analysis flow's steps and state (a reducer)
    flow-store.ts      Holds the flow, keeps it across a refresh, and ties steps to Back
    flow-storage.ts    Saves the flow for a refresh (sessionStorage)
    photo-store.ts     Saves the flow's photo for a refresh (IndexedDB)
    api-client.ts      Typed browser client for the API routes
    portions.ts        Portion maths for the results
  db/                  The database: schema.ts (tables), index.ts (the connection), seed.ts,
                       import-corrections.ts (moves an old corrections file in)
drizzle/               Database migrations (written by npm run db:generate)
scripts/               db-seed.mts (npm run db:seed), import-corrections.mts
                       (npm run db:import-corrections)
public/                App icons
data/                  pglite/ (the development database) and photos/, created at runtime (gitignored)
```

## The flow

1. **With a photo:** the app takes a quick look and shows what it thinks the meal is. The user confirms ("Yes, analyse it") or rejects it ("No, it's something else").
2. **Rejected, or no photo:** the user answers 10 short questions (meal type, dish name, proteins, starches, vegetables, cooking method, sauces, portion, drink, notes). There is no free-text description box.
3. **Review:** the answers are shown back as a summary. The user analyses or changes answers.
4. **Result:** the full analysis card. Food names can still be corrected there.

How it works:

- Photos must be JPEG, PNG or WebP and under 5 MB (`src/lib/photo-rules.ts`). The browser converts other images it can open (such as HEIC or a GIF's first frame) to JPEG, checks the result before uploading, and the server checks again with the same reason text.
- Photos are shrunk in the browser to at most 1568 px before upload, which keeps them under the 5 MB limit and lowers cost.
- Claude returns JSON validated against a Zod schema (`src/lib/schema.ts`), so the page never parses free text.
- Calories are shown as ranges, and every result carries a health disclaimer.
- Each food also gets protein, carbs, fat, saturated fat, fibre, sugar and salt (shown in grams, from the sodium the AI estimates). Users can make each portion smaller or larger on the result, and calories and nutrients rescale in the browser without a new AI call.

## How user corrections "teach" the AI

Claude can't be retrained by an app. Instead:

1. Corrections are saved when a user rejects the photo detection and gives the dish name in the questions, or fixes a food name with "Wrong name?" on the result card.
2. On every photo detection and analysis, the most relevant approved corrections (matching words first, then the most frequent and most recent, up to 25) are added to the prompt as known facts.
3. The analysis is re-run with the user's names, so ingredients and calories match the real dish.

New corrections are saved as **pending** and are not shown to Claude until an admin approves them at `/admin/corrections`, so one bad or malicious correction cannot mislead everyone. The user's own re-analysis uses their names right away.

## AI cost

Every AI call is recorded with its tokens and cost: one row in the database's `ai_usage` table (kept 90 days) and one `[ai]` line in the server log. If the row can't be saved, the analysis still answers and the log line is the copy that lasts. Each call carries the meal it belongs to (the flow's id) and a visitor key that is hashed, never the address. Prices are in `src/lib/ai-usage.ts`; check them against Anthropic's price list when adding a model.

- **The report:** `curl -H "x-admin-token: $ADMIN_TOKEN" http://localhost:3000/api/usage` gives the average and worst-case cost of one meal, and per step the average, the largest cost, the largest output (to set `max_tokens` against) and the tokens read from the prompt cache.
- **One meal:** add `?meal=<id>` for that meal's calls and total. Meal ids come from the browser, so treat the meal figures as a guide: a visitor could reuse an id, and a duplicated browser tab keeps its meal's id. When a model declines and the fallback answers, both attempts are counted, each at its own model's price.
- **Prompt caching:** the system prompts are marked for caching. A prefix under the model's minimum (512 tokens on current models) isn't cached; the report's `cacheReadTokens` show whether it is. With calls more than 5 minutes apart, each call pays the cache write (1.25 times the input price) and nothing reads it; if a step's cache writes stay far above its reads, remove its cache mark in `src/lib/analyze.ts`.
- **Before switching a step's model:** run the same fixed set of at least 20 meal photos through both models, compare the foods, calories and scores side by side, and compare the cost per meal in the report. Switch only when the quality holds.

## Abuse protection

Each visitor is limited per hour, and all visitors together are limited per day (see the environment variables above). The counts are kept in the database, so they hold across restarts and across every server instance; if the database can't be reached, they're counted in the server's memory until it's back. A refused request gets a 429 with `Retry-After` and `retryAt`, the time the limit lifts.

## Sign-in

Accounts use [Better Auth](https://www.better-auth.com) (ROO-65), set up in `src/lib/auth.ts`, on the app's own Postgres through Drizzle: its `users`, `sessions`, `accounts` and `verifications` tables are in `src/db/schema.ts`, so they're migrated with the rest.

- **Why Better Auth:** it works with Next.js 16 and Drizzle, keeps people in the same database as their meals and credits (one backup, one place to delete an account from), runs on the embedded database in development and tests, and adds no other service or bill. Supabase Auth was the alternative: it would keep the accounts in Supabase's own `auth` schema, reached through its SDK, and the tests would need a Supabase project.
- **Ways in:** email and password (at least 8 characters, hashed with scrypt; never stored as typed), and Google once the sign-in page ships (ROO-67 turns on `GOOGLE_SIGN_IN_READY` in `src/lib/site.ts`, after deciding what happens to an unconfirmed account already holding a Google user's address) and `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. A new account can analyse straight away and confirm its email later (sign-up, ROO-66). So, as on most sites, signing up with an address that already has an account says so (a 422): someone could use that to learn whether an address uses Rootplate, slowed only by the sign-up limits. Hiding it would mean confirming the email before signing in, or not signing in at sign-up; ROO-66 may revisit.
- **Sessions:** a cookie (`rootplate.session_token`, `__Secure-` in production) that is `HttpOnly`, `Secure` in production and `SameSite=Lax`, holding a signed token for a row in `sessions`. It lasts 30 days and is renewed (at most daily) by the signed-in API routes (as the sign-in tickets add them) and `/api/auth/get-session`, where the cookie can be renewed with it; a page reads it without renewing. Signing out or resetting the password ends it at once. No IP address or browser name is kept with it, and no answer's body carries the token (Better Auth would put it in some; `/api/auth` takes it out), so a script on the page can't read it. The signing key comes from `ADMIN_TOKEN`, so changing that key signs everyone out, and stored Google tokens (encrypted with it) can't be read until each person signs in with Google again.
- **Rate limits** (`RATE_LIMIT_AUTH_*`, in the same database as the other limits; Better Auth's own limiter is off): every sign-in, sign-up and password request is counted per address. A sign-in attempt is also counted per email address and address together (10), so guessing one person's password from one address is slow, while nobody elsewhere can use up that person's own attempts. It is never counted per email address alone: any count low enough to stop guessing would let anyone lock the person out. So until addresses can be trusted (ROO-132: today a request can make one up), guessing from made-up addresses isn't bounded, and the sign-in page (ROO-67) must not go live before ROO-132. Changing or checking a password, or deleting an account with one, is also counted per account (10), so a stolen session can't be used to guess the password. Sign-ups and email links are counted for everyone together, so a flood can stop new sign-ups and reset emails for an hour, never signing in. Each inbox is sent at most 10 links an hour: the code that sends them (`mayEmailLink`, from ROO-66 and ROO-68) counts each one as it goes, and past that sends nothing while Better Auth answers as usual, so a flood can't make the person's own request fail, and the links already sent still work. Other signed-in account changes aren't counted here. Expired sessions and links are deleted hourly (`/api/cron/prune`).
- **In code:** pages and API routes check the person on the server with `src/lib/session.ts`. `requireUser(path)` sends a guest to Sign in and back afterwards, `redirectIfSignedIn()` sends a signed-in person from Sign in to Home, and `signedInOnly(req)` answers a guest's API call with a 401. Better Auth's endpoints are at `/api/auth/*`; in production they answer 404 until their page ships (sign-in, password checks and resets with `SIGN_IN_READY`, sign-up and the other email links with `SIGN_UP_READY`, in `src/lib/site.ts`), and in development and the browser tests' build they always answer.
- **Google (once, before turning it on):** in Google Cloud, APIs & Services > Credentials > Create credentials > OAuth client ID, type "Web application". Add the authorised redirect URI `https://<domain>/api/auth/callback/google` (and a second client for previews, or each preview's address). Set its ID and secret as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Admins:** `users.is_admin` is never set from a request. To make someone an admin, set it in the database by hand (`update users set is_admin = true where lower(email) = lower('…')`).

## Email

Every email goes through `sendEmail` in `src/lib/email.ts`, with its look from `emailLayout` (`src/lib/email-layout.ts`). The provider is [Resend](https://resend.com) (the owner's choice, ROO-136).

- **In development**, without `RESEND_API_KEY`, nothing is sent: each email is written to `data/emails` as an `.html` file (open it in a browser) and a `.txt` file with its headers and plain text, and the server log names the file. `EMAIL_PREVIEW=1` does the same with a key.
- **Try it:** `npm run email:test -- you@example.com` sends one sample email (or writes it, without a key).

### Setting up the sending domain (once, before launch)

1. In Resend, Domains > Add domain: a subdomain of the site's domain, such as `mail.<domain>`, keeps the site's own mail reputation apart.
2. Add the DNS records Resend shows at the domain's DNS host: the DKIM `TXT` record (`resend._domainkey`), and the SPF records for the sending subdomain (an `MX` and a `TXT` with `v=spf1 include:amazonses.com ~all`, as shown). Wait for Resend to mark the domain Verified.
3. Add DMARC: a `TXT` record at `_dmarc.<domain>` with `v=DMARC1; p=none; rua=mailto:<an address you read>`. Once the reports show only your own mail passing for a few weeks, change `p=none` to `p=quarantine`.
4. Create an API key with "Sending access" for that domain only, and set `RESEND_API_KEY` and `EMAIL_FROM` (an address on the domain) in production. Previews can use a second key, or `EMAIL_PREVIEW=1` (nothing is sent; on Vercel the files go to the instance's temporary folder, where they can't be viewed).
5. Check delivery: `npm run email:test -- <a Gmail address>` and again with an Outlook address. Each should land in the inbox, not spam; in Gmail, "Show original" should say PASS for SPF, DKIM and DMARC.

Callers must pass an `idempotencyKey` naming the event (printable ASCII, at most 256 characters) (as the credit ledger's keys do), so a retried send never goes out twice, and get an `EmailError` whose `retryable` says whether trying later can help (the provider busy or unreachable). Recipients' addresses never reach the server log.

## Deploying

The app is hosted on Vercel (the owner's choice, ROO-122). `vercel.json` sets the framework and an hourly Vercel Cron job.

### First setup (once)

1. **Project:** in Vercel, import the GitHub repository `charles-ike-dev/root-plate`. Keep the framework as Next.js and the build command as `npm run build`. Under Settings > Git, set the production branch to `main`. Then every merge into `main` deploys production, and every pull request (and the `dev` branch) gets a preview link.
2. **Plan:** the Pro plan. `/api/analyze` can take up to 120 s (`maxDuration` in its route), and the prune job runs hourly; the Hobby plan allows cron jobs only once a day.
3. **Node:** Settings > General > Node.js version: 24 (`engines` allows 24 and 26).
4. **Two Supabase projects:** one for production and one for previews, each with a private `meal-photos` bucket. Run `npm run db:migrate` against each (`DIRECT_URL` set to that project's Session pooler), never `db:setup`.
5. **Environment variables** (Settings > Environment Variables). Set each for **Production** and, with different values, for **Preview**, so previews never use production's AI key or data:

   | Variable                                    | Production                                | Preview                                                           |
   | ------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------- |
   | `ANTHROPIC_API_KEY`                         | the production key                        | a separate key, with a lower spending limit                       |
   | `ADMIN_TOKEN`                               | `openssl rand -hex 32`                    | another one                                                       |
   | `DATABASE_URL`, `DIRECT_URL`                | the production Supabase project           | the preview project                                               |
   | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | the production project                    | the preview project                                               |
   | `CRON_SECRET`                               | `openssl rand -hex 32`                    | (not needed: cron jobs run on production only)                    |
   | `RESEND_API_KEY`, `EMAIL_FROM`              | the production key and sender             | a second key, or `EMAIL_PREVIEW=1`                                |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`  | the production OAuth client (see Sign-in) | a preview client, or left out (Google sign-in off)                |
   | `NEXT_PUBLIC_SUPPORT_EMAIL`                 | the support address                       | the same                                                          |
   | `NEXT_PUBLIC_SITE_URL`                      | `https://<domain>`                        | (not needed: on a preview the app uses the preview's own address) |

   Optional ones (`ANTHROPIC_MODEL`, the rate limits) as in the table above. `SUPABASE_URL`, `NEXT_PUBLIC_SUPPORT_EMAIL` and `NEXT_PUBLIC_SITE_URL` are also read when building, and Vercel gives a build the same variables, so nothing more is needed. Never set `ALLOW_EMBEDDED_DATABASE`.

6. **Domain:** Settings > Domains: add the domain and set the DNS records Vercel shows. HTTPS certificates are automatic.
7. **Logs:** the `[ai]` log lines carry meal ids and visitor keys, so the privacy policy's 30 days for server logs must hold: Vercel's own runtime logs are kept for less than that; a log drain added later must be set to 30 days at most.

### Checking a deployment

- `GET /api/health` answers 200 `{ "ok": true }` when every required setting is there and the database answers, else 503 `{ "ok": false }`. With the admin key it lists the problems: `curl -H "x-admin-token: $ADMIN_TOKEN" https://<domain>/api/health`. Point an uptime monitor at it.
- A missing `ADMIN_TOKEN`, `DATABASE_URL` or photo storage stops the server starting (it logs why, and every request fails); a missing `ANTHROPIC_API_KEY`, or `CRON_SECRET` on production, is logged at startup and makes the health check answer 503. Email setup (see Email) joins them once a feature sends email (`EMAIL_REQUIRED` in `src/lib/email.ts`, turned on with sign-up); until then a missing one is only a startup warning.
- After a first deploy, analyse one real meal photo from start to result, to check it finishes well within the 120 s.
- In the Vercel dashboard, Settings > Cron Jobs should list `/api/cron/prune`, and its log should show 200s each hour.

### The scheduled prune

Vercel Cron calls `GET /api/cron/prune` hourly with `Authorization: Bearer $CRON_SECRET`. It deletes rate limit hits over a day old and AI cost records over 90 days old, as the privacy policy says. The server also prunes on its own timer and on traffic, but Vercel freezes idle instances, so on a quiet site only the job keeps those promises. Without a usable `CRON_SECRET` the job is refused with a 401, as a wrong key is; the server log and the admin's health check say why. To run it by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/prune`.

### Database changes

Migrations aren't run by the build. Before merging a pull request that adds a file in `drizzle/`, run `npm run db:migrate` against the preview project (with its `DIRECT_URL`), then after merging into `main`, against production, before or straight after the deploy. Write migrations that the code before them still works with (add columns before using them, drop them a release later), so a rollback doesn't need the database rolled back too.

### Rolling back

- **Fast:** in Vercel, Deployments, pick the last good production deployment, then "Instant Rollback". It switches the domain back in seconds, without a build. Automatic deploys from `main` pause until you promote a deployment again.
- **Then fix forward:** revert the bad merge on `main` (`git revert -m 1 <merge commit>`, through a pull request) and promote the new deployment, which resumes automatic deploys.
- A rollback doesn't undo migrations: see Database changes above.

### Without Vercel

`npm run build`, then `npm start` runs the production server on any Node 24 or 26 host. Set the same variables. There the server's own hourly timer prunes, so `CRON_SECRET` isn't needed.
