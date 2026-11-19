# Rootplate

**Good health starts on your plate.**

Upload a photo of a meal or answer a few questions about it, and get back each food's name, its ingredients with grams and calories, the total calories, a health score, whether the ingredients go well together, and foods that pair well or badly with it.

Built with Next.js 16 and the Claude API (vision + structured JSON output).

## Run it locally

You need Node.js 20.9 or newer and an Anthropic API key ([get one here](https://platform.claude.com/settings/keys)).

```bash
npm install
cp .env.example .env.local     # then paste your key into .env.local
npm run dev
```

Open http://localhost:3000.

## The flow

1. **With a photo:** the app takes a quick look and shows what it thinks the meal is. The user confirms ("Yes, analyze it") or rejects it ("No, it's something else").
2. **Rejected, or no photo:** the user answers 10 short questions (meal type, dish name, proteins, starches, vegetables, cooking method, sauces, portion, drink, notes). There is no free-text description box.
3. **Review:** the answers are shown back as a summary; the user analyzes or changes answers.
4. **Result:** the full analysis card. Food names can still be corrected there.

Edit the questions in `src/lib/questions.ts`.

## How it works

| Piece | File |
| --- | --- |
| Page and step flow | `src/app/page.tsx` |
| Questions and description builder | `src/lib/questions.ts`, `src/components/Questionnaire.tsx` |
| Result card | `src/components/ResultCard.tsx` |
| Photo quick look (detect step) | `src/app/api/describe/route.ts`, `detectFood` in `src/lib/analyze.ts` |
| Claude call and prompt | `src/lib/analyze.ts` |
| Response schema (what Claude must return) | `src/lib/schema.ts` |
| Analyze endpoint | `src/app/api/analyze/route.ts` |
| Corrections store and endpoint | `src/lib/corrections.ts`, `src/app/api/corrections/route.ts` |
| Corrections review page | `src/app/corrections/page.tsx` |

- Photos are shrunk in the browser to at most 1568 px before upload, which keeps them under the 5 MB limit and lowers cost.
- Claude (`claude-opus-5-5` by default, change with `ANTHROPIC_MODEL`) returns JSON validated against a Zod schema, so the page never parses free text.
- Calories are shown as ranges, and every result carries a health disclaimer.
- Each food also gets protein, carbs, fat, saturated fat, fiber, sugar and sodium. Users can make each portion smaller or larger on the result; calories and nutrients rescale in the browser without a new AI call.

## How user corrections "teach" the AI

Claude can't be retrained by an app. Instead:

1. Corrections are saved when a user rejects the photo detection and gives the dish name in the questions, or fixes a food name with "Wrong name?" on the result card.
2. On every photo detection and analysis, the most relevant saved corrections (matching words first, then most frequent and most recent, up to 25) are added to the prompt as known facts.
3. The analysis is re-run with the user's names, so ingredients and calories match the real dish.

New corrections are saved as **pending** and are not shown to Claude until you approve them at `/corrections`, so one bad or malicious correction cannot mislead everyone. The user's own re-analysis uses their names right away. The page asks for the `ADMIN_TOKEN` you set in `.env.local`; without one, it is open in development only.

## Abuse protection

Each visitor is limited per hour (30 photo checks, 20 analyses, 20 correction submissions), and all visitors together are limited to 500 Claude calls a day. Change these in `.env.local` (see `.env.example`). The counts are kept in server memory, so they reset on restart and are per instance on serverless hosts.

**Current limitation:** corrections are saved to `data/corrections.json` on the server's disk. That works on your computer, but hosts like Vercel do not keep files, so phase 2 moves corrections (and history) to Postgres.

## Next phases

- Phase 2: Postgres (Neon or Supabase) with Drizzle, image storage, history page, sign-in.
- Phase 3: an approval step for corrections, similarity search so photos of the same dish find past corrections.
