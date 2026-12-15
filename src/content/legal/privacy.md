---
title: Privacy policy
lastUpdated: DRAFT
---

<!--
DRAFT for the owner to complete and have checked by a legal professional (ROO-113 · 06).
Not shown anywhere until the legal pages ship (ROO-112 · 57) and LEGAL_PAGES_READY is on.
Fill in these values before launch:
  {{COMPANY}}         the legal name of the business that runs Rootplate
  {{COMPANY_DETAILS}} its registered address and company number
The app fills in {{SUPPORT_EMAIL}} (NEXT_PUBLIC_SUPPORT_EMAIL) and {{SHARE_LINK_DAYS}}
from src/lib/site.ts: leave those as they are.
Check every provider named below against the ones actually in use at launch.
-->

Rootplate is run by {{COMPANY}} ({{COMPANY_DETAILS}}). We are the controller of the personal data described here, under UK data protection law (UK GDPR and the Data Protection Act 2018). This policy explains what we collect, why, who helps us process it, and your rights.

## What we collect

- **Meal photos and answers.** The photos you take or choose and your answers to the meal questions. You decide what to share. Please don't include people or anything personal in your photos.
- **Food name corrections.** When you tell us a food was named wrongly, we keep the original and corrected names, with the meal's description from your answers, so the app gets it right for everyone. We check corrections before they are used. They don't include your photo or who sent them.
- **Your account.** Your email address, name, and a securely stored password, or your Google sign-in details if you use Google. Also your plan, credits and saved meals.
- **Payments.** What you bought and when. Your card, PayPal or crypto wallet details go straight to our payment providers. We never see or store them.
- **Technical data.** Your IP address, used to stop abuse (such as too many analyses an hour): a scrambled form of it, which can't be turned back into the address without our server's key, is kept with each request and deleted after about a day (for sign-in attempts, and for password reset, confirmation and change-of-address emails, a scrambled form of the email address they name too, kept and deleted the same way; for password checks and changes and account deletion, your account's id), and a scrambled visitor key, used to count AI costs, that we can't link back to your address once the server restarts. Basic server logs, kept for up to 30 days.
- **On your device.** The app keeps your meal in progress, its photo and the cookie notice's "OK" in your browser's own storage, so a refresh doesn't lose them. They are not sent to us except when you ask for an analysis. Once you sign in, an essential cookie keeps you signed in. We use no advertising or analytics cookies.

## How we use your photos

- Your photo is sent to our AI provider, Anthropic, to recognise the foods and estimate their nutrition. Anthropic processes it under its commercial terms, which don't allow it to use your photos to train its models.
- **Without an account,** we don't keep your photo after the analysis. Your browser keeps a copy on your device, so a refresh doesn't lose it, until you start another meal. Otherwise the app deletes it the next time you open Rootplate a day or more later. Clearing your browser's site data deletes it at once.
- **With an account,** we keep the photo with the saved meal, so you can see it in My meals. It is deleted when you delete that meal or your account, or when the Free plan's history limit removes the meal.
- We never sell your photos, use them for advertising, or show them to anyone else unless you share a link to a result.

## Accounts and payments

- We use your account details to sign you in, keep your meals and credits, and send emails you need, such as confirming your address or resetting your password.
- Payments are handled by Stripe (cards, and PayPal where we offer it) and CoinGate (crypto). They process your payment details under their own privacy policies. We keep a record of each purchase for as long as tax law requires (currently six years).

## Emails and shared links

- We only send emails about your account, your purchases, or results you ask us to email to you. We don't send marketing emails unless you choose to receive them, and every one has a way to stop them.
- When you share a result, anyone with the link can see that result (the meal, its photo and its analysis) until the link expires after {{SHARE_LINK_DAYS}} days or you turn it off. Shared results don't show your name or email address.

## Who processes data for us

We use these providers, each under a contract that limits what they can do with your data:

- Anthropic (AI analysis), Vercel (hosting), Supabase (database and photo storage), Resend (email), Stripe and CoinGate (payments).

Some of them process data outside the UK, for example in the United States. When they do, the transfer is protected by the UK's adequacy regulations or by the UK International Data Transfer Addendum.

## How long we keep it

- Account data and saved meals: until you delete them or your account.
- Purchase records: six years, for tax.
- Server logs (including a line for each AI call, with its meal id and scrambled visitor key): up to 30 days. Abuse-prevention counts (a scrambled address per request, and for sign-in and account emails a scrambled email address): about a day. Sign-in sessions: until you sign out, or at most 30 days after you last used the app.
- AI cost records (each analysis's meal id and scrambled visitor key, with what it cost): deleted after 90 days (within a few days of that).
- Food name corrections: kept, without anything that identifies you, for as long as they improve the app.

## Your rights

You can ask to see, correct, delete or download your data, or object to how we use it. You can delete saved meals and your whole account yourself in the app. For anything else, email us at [{{SUPPORT_EMAIL}}](mailto:{{SUPPORT_EMAIL}}) and we'll reply within one month.

If you're unhappy with how we handle your data, you can complain to the Information Commissioner's Office ([ico.org.uk](https://ico.org.uk)), although we'd like the chance to put it right first.

Rootplate gives general estimates, not medical advice, and it isn't meant for children under 13.

## Contact us

{{COMPANY}}, {{COMPANY_DETAILS}}. Email: [{{SUPPORT_EMAIL}}](mailto:{{SUPPORT_EMAIL}}).

We'll update this page when anything changes, and change the "Last updated" date at the top. If a change matters, we'll tell you by email or in the app first.
