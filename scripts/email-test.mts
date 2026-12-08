/**
 * `npm run email:test -- you@example.com`: sends one sample email through lib/email.ts
 * (ROO-136), to check delivery: that it lands in the inbox, not spam, in Gmail and
 * Outlook, with SPF, DKIM and DMARC passing (in Gmail: the message's menu, "Show
 * original"). Without RESEND_API_KEY it writes the email to data/emails instead.
 */
import { loadEnvFiles } from "@/db/env";

loadEnvFiles();
// After the env files: site.ts reads the support address when it loads.
const { sendEmail } = await import("@/lib/email");
const { emailLayout } = await import("@/lib/email-layout");

const to = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!to) {
  console.error("Name the address to send to: npm run email:test -- you@example.com");
  process.exit(1);
}
const { html, text } = emailLayout({
  heading: "A test from Rootplate",
  paragraphs: [
    "This email checks that Rootplate's emails arrive.",
    "If it landed in your inbox (not spam), sending works.",
  ],
  note: `Sent ${new Date().toUTCString()}.`,
});
try {
  const sent = await sendEmail({
    to,
    subject: "Rootplate test email",
    html,
    text,
    tag: "test",
    idempotencyKey: `test/${Date.now()}`,
  });
  console.info(sent.preview ? `Written to ${sent.preview} (not sent).` : `Sent: ${sent.id}`);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
