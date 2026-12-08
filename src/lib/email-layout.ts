import { EmailError } from "./email";
import { SUPPORT_EMAIL } from "./site";

/**
 * The look every email shares (ROO-136): a heading, paragraphs, an optional button and
 * a footer, as HTML with inline styles (what email programs support) and as plain text.
 * Everything given is text, escaped here: never pass HTML in.
 */
export type EmailContent = {
  heading: string;
  paragraphs: string[];
  /** A button (and in the plain text, the link on its own line). https links only. */
  action?: { label: string; url: string };
  /** A small line under the button, such as "This link stops working in 24 hours." */
  note?: string;
};

const BRAND = "#1b7f59"; // the darker green: white text on it passes AA (ROO-11)
const INK = "#1f2a24";
const MUTED = "#5b665f";
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export function emailLayout(content: EmailContent): { html: string; text: string } {
  if (content.action && !content.action.url.startsWith("https://")) {
    // Development links are http://localhost: allowed there and in the browser tests' build.
    const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?:[/?#]|$)/.test(content.action.url);
    const testing =
      process.env.NODE_ENV !== "production" || process.env.ALLOW_EMBEDDED_DATABASE === "1";
    if (!local || !testing) {
      throw new EmailError("An email's link must be https.");
    }
  }
  const p = (s: string, color = INK, size = 16) =>
    `<p style="margin:0 0 16px;font:${size}px/1.5 ${FONT};color:${color}">${escapeHtml(s)}</p>`;
  const button = content.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(content.action.url)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:${BRAND};color:#ffffff;font:600 16px/1.5 ${FONT};text-decoration:none">${escapeHtml(content.action.label)}</a></p>`
    : "";
  const footer = SUPPORT_EMAIL
    ? `Questions? Write to ${SUPPORT_EMAIL}.`
    : "You're getting this email because of your Rootplate account.";
  const html = `<!doctype html>
<html lang="en-GB">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(content.heading)}</title></head>
<body style="margin:0;padding:0;background:#f6f7f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f5"><tr><td align="center" style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px"><tr><td style="padding:32px 24px">
<p style="margin:0 0 24px;font:700 20px/1.2 ${FONT};color:${BRAND}">Rootplate</p>
<h1 style="margin:0 0 16px;font:700 24px/1.3 ${FONT};color:${INK}">${escapeHtml(content.heading)}</h1>
${content.paragraphs.map((s) => p(s)).join("\n")}
${button}
${content.note ? p(content.note, MUTED, 14) : ""}
</td></tr></table>
${p(footer, MUTED, 13)}
</td></tr></table>
</body>
</html>`;
  const text = [
    "Rootplate",
    "",
    content.heading,
    "",
    ...content.paragraphs.flatMap((s) => [s, ""]),
    ...(content.action ? [`${content.action.label}: ${content.action.url}`, ""] : []),
    ...(content.note ? [content.note, ""] : []),
    "-- ", // the signature separator mail programs recognise
    footer,
  ].join("\n");
  return { html, text };
}
