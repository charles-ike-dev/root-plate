import { randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";

/**
 * Sending email (ROO-136 · 32.1): the one module every feature sends through (account
 * confirmation, password reset, results, receipts, renewal notices, account deletion).
 *
 * - With RESEND_API_KEY it sends through Resend (the owner's choice), over its REST API,
 *   from EMAIL_FROM on the domain verified in Resend (SPF, DKIM, DMARC: README, Email).
 * - Without a key outside production, or with EMAIL_PREVIEW=1, nothing is sent: each
 *   email is written to data/emails as an .html file to open in a browser and a .txt
 *   file with its headers and plain text, and the server log names them.
 * - Production without a key refuses to send (EmailError), and the startup log and the
 *   health check say why (settingProblems in startup-checks.ts).
 *
 * Recipients' addresses never reach the server log.
 */

const RESEND_URL = "https://api.resend.com/emails";
/** Each call's limit, so a stalled provider never holds a request for long. */
const SEND_TIMEOUT_MS = 15_000;
const MAX_SUBJECT = 200;
/** One address: no spaces, commas or angle brackets, so no header can be smuggled in. */
const ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
/** EMAIL_FROM: an address, or `Name <address>`. */
const FROM =
  /^(?:[^<>\r\n"]{1,64} <([^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+)>|([^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+))$/;
/** Resend's tag rule: ASCII letters, digits, underscores and dashes, up to 256. */
const TAG = /^[A-Za-z0-9_-]{1,256}$/;

export type Email = {
  /** One recipient. */
  to: string;
  subject: string;
  /** Both parts are sent: the plain text helps deliverability and plain-text readers. */
  html: string;
  text: string;
  /** What kind of email, for the provider's dashboard and the log ("confirm-account"). */
  tag: string;
  /**
   * Names the event, so a retry never sends it twice (Resend keeps it 24 hours), as the
   * credit ledger's keys do: "confirm-account/<user id>/<token id>".
   */
  idempotencyKey?: string;
  replyTo?: string;
};

export type Sent = { id: string; preview?: string };

/** A send that failed. `retryable`: the provider was busy or unreachable, try later. */
export class EmailError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
    readonly status?: number,
  ) {
    super(message);
    this.name = "EmailError";
  }
}

const key = () => process.env.RESEND_API_KEY?.trim() ?? "";
const production = () => process.env.NODE_ENV === "production";
/** Writing files instead of sending: asked for, or no key outside production. */
const previewing = () => process.env.EMAIL_PREVIEW === "1" || (!key() && !production());

/** Why email can't be sent as configured, or null. Startup log and health check. */
export function emailProblem(): string | null {
  if (process.env.EMAIL_PREVIEW === "1") {
    return production() ? "EMAIL_PREVIEW is on: emails are written to files, not sent." : null;
  }
  if (!key()) return production() ? "RESEND_API_KEY is not set: emails can't be sent." : null;
  const from = process.env.EMAIL_FROM?.trim() ?? "";
  if (!FROM.test(from)) {
    return "EMAIL_FROM must be an address on the domain verified in Resend, or `Name <address>`.";
  }
  return null;
}

/** Sends one email, or in preview writes it to data/emails. Throws EmailError. */
export async function sendEmail(email: Email): Promise<Sent> {
  const to = email.to.trim();
  if (!ADDRESS.test(to) || to.length > 254) throw new EmailError("That isn't an email address.");
  // A line break in a subject could add a header; other control characters go too.
  const subject = Array.from(email.subject.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim())
    .slice(0, MAX_SUBJECT)
    .join("");
  if (!subject) throw new EmailError("An email needs a subject.");
  if (!email.html || !email.text) throw new EmailError("An email needs HTML and plain text.");
  if (!TAG.test(email.tag)) throw new EmailError(`Bad email tag: ${email.tag}`);
  const replyTo = email.replyTo?.trim();
  if (replyTo && !ADDRESS.test(replyTo)) throw new EmailError("Bad reply-to address.");
  const message = { ...email, to, subject, replyTo };
  if (previewing()) return preview(message);
  const problem = emailProblem();
  if (problem) {
    console.error(`[email] Not sent (${email.tag}): ${problem}`);
    throw new EmailError("Email isn't set up on the server.");
  }
  return send(message);
}

async function send(email: Email): Promise<Sent> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key()}`,
    "Content-Type": "application/json",
  };
  if (email.idempotencyKey) headers["Idempotency-Key"] = email.idempotencyKey.slice(0, 256);
  let res: Response;
  try {
    res = await fetch(RESEND_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: process.env.EMAIL_FROM!.trim(),
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        tags: [{ name: "kind", value: email.tag }],
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (err) {
    console.error(`[email] Could not reach Resend (${email.tag}):`, err);
    throw new EmailError("The email service couldn't be reached.", true);
  }
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !body.id) {
    // Resend's message names the problem (a bad key, an unverified domain), never secrets.
    console.error(`[email] Resend refused (${email.tag}): ${res.status} ${body.message ?? ""}`);
    const retryable = res.status === 429 || res.status >= 500;
    throw new EmailError("The email couldn't be sent.", retryable, res.status);
  }
  console.info(`[email] Sent ${email.tag} (${body.id})`);
  return { id: body.id };
}

/** Writes the email to data/emails (resolved on each call, so tests can move it). */
async function preview(email: Email): Promise<Sent> {
  const dir = path.join(process.cwd(), "data", "emails");
  await fs.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const name = `${stamp}-${email.tag}-${randomBytes(3).toString("hex")}`;
  const headers = [
    `From: ${process.env.EMAIL_FROM?.trim() || "(EMAIL_FROM not set)"}`,
    `To: ${email.to}`,
    ...(email.replyTo ? [`Reply-To: ${email.replyTo}`] : []),
    `Subject: ${email.subject}`,
    `Tag: ${email.tag}`,
    ...(email.idempotencyKey ? [`Idempotency-Key: ${email.idempotencyKey}`] : []),
  ];
  await fs.writeFile(path.join(dir, `${name}.txt`), `${headers.join("\n")}\n\n${email.text}\n`);
  // The headers as a comment, so the page itself shows only the email.
  const comment = headers.join("\n").replace(/--/g, "- -");
  await fs.writeFile(path.join(dir, `${name}.html`), `<!--\n${comment}\n-->\n${email.html}`);
  const file = path.join("data", "emails", `${name}.html`);
  console.info(`[email] Not sent (preview): ${file}`);
  return { id: `preview:${name}`, preview: file };
}
