import { randomBytes } from "crypto";
import { promises as fs } from "fs";
import os from "os";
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
 * - Production without a key refuses to send (EmailError). The startup log says why; the
 *   health check too once EMAIL_REQUIRED is on (settingProblems in startup-checks.ts).
 *
 * Recipients' addresses never reach the server log.
 */

/**
 * Whether the app needs email yet: off until the first feature that sends one (account
 * confirmation, ROO-66 · 33). Until then a missing setup is only a startup warning, so
 * the health check doesn't report an outage for a feature nobody uses; turn it on there.
 */
export const EMAIL_REQUIRED = false;

const RESEND_URL = "https://api.resend.com/emails";
/** Each call's limit, so a stalled provider never holds a request for long. */
const SEND_TIMEOUT_MS = 15_000;
const MAX_SUBJECT = 200;
/** One address: no spaces, commas or angle brackets, so no header can be smuggled in. */
// The domain's labels exclude the dot between them, so checking takes linear time.
const NOT_ADDRESS = `\\s@,;<>"\\p{Cc}\\p{Cf}`; // nor control or invisible characters
const MAILBOX = `[^${NOT_ADDRESS}]+@[^${NOT_ADDRESS}.]+(?:\\.[^${NOT_ADDRESS}.]+)+`;
const ADDRESS = new RegExp(`^${MAILBOX}$`, "u");
/** The longest address email allows; checked before the pattern. */
const MAX_ADDRESS = 254;
/**
 * EMAIL_FROM: an address, or `Name <address>`. A name with punctuation (a comma, a full
 * stop) must be in double quotes, as email's rules say, or Resend refuses every send.
 */
const FROM = new RegExp(
  `^(?:(?:"[^"\\\\\\p{Cc}\\p{Cf}]{1,64}"|[\\p{L}\\p{N} !#$%&'*+/=?^_\`{|}~-]{1,64}) <${MAILBOX}>|${MAILBOX})$`,
  "u",
);
/** An idempotency key: printable ASCII, no spaces, as a header carries it (Resend: 256). */
const IDEMPOTENCY_KEY = /^[!-~]{1,256}$/;
/** Breaks a subject can't hold (a line break could add a header): each run, a space. */
const BREAKS_IN_SUBJECT = /[\p{Cc}\u2028\u2029]+/gu;
/**
 * Invisible format characters (a soft hyphen, a bidi control), removed rather than made
 * a space mid-word: all but the joiners names need and the flags' tag characters.
 */
const INVISIBLE_IN_SUBJECT = /(?![\u200c\u200d\u{e0020}-\u{e007f}])\p{Cf}/gu;
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
/** A flag made of tag characters (kept), or a tag character anywhere else (removed). */
const FLAG_OR_TAG = /(\u{1f3f4}[\u{e0020}-\u{e007e}]{1,12}\u{e007f})|[\u{e0000}-\u{e007f}]/gu;
/** The most a subject may hold in UTF-16 units, however few graphemes. */
const MAX_SUBJECT_UNITS = 900;
/** Resend's tag rule (ASCII letters, digits, underscores and dashes), up to 64 here. */
const TAG = /^[A-Za-z0-9_-]{1,64}$/;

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
   * credit ledger's keys do: "confirm-account/<user id>/<token id>". Required: a send that
   * timed out may have gone, and only the key makes trying again safe. Printable ASCII
   * without spaces, at most 256 characters (never cut: two events would become one).
   */
  idempotencyKey: string;
  replyTo?: string;
};

/** `id`: Resend's, "unknown" when it accepted the email but its answer was lost. */
export type Sent = { id: string; preview?: string };

/** A send that failed. `retryable`: the provider was busy or unreachable, try later. */
export class EmailError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
    readonly status?: number,
    /** From Resend's Retry-After, when it says how long to wait. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "EmailError";
  }
}

const key = () => process.env.RESEND_API_KEY?.trim() ?? "";
const production = () => process.env.NODE_ENV === "production";
/** Writing files instead of sending: asked for, or no key outside production. */
const previewing = () => process.env.EMAIL_PREVIEW === "1" || (!key() && !production());
/** Where previews are fine in a production build: the browser tests' build, Vercel previews. */
const previewAllowed = () =>
  process.env.ALLOW_EMBEDDED_DATABASE === "1" || process.env.VERCEL_ENV === "preview";

/** Why email can't be sent as configured, or null. Startup log and health check. */
export function emailProblem(): string | null {
  if (process.env.EMAIL_PREVIEW === "1") {
    return production() && !previewAllowed()
      ? "EMAIL_PREVIEW is on: emails are written to files, not sent."
      : null;
  }
  if (!key()) return production() ? "RESEND_API_KEY is not set: emails can't be sent." : null;
  // A header can't carry anything else: a pasted line break would fail every send.
  if (!/^[!-~]+$/.test(key())) return "RESEND_API_KEY has spaces or other characters inside it.";
  const from = process.env.EMAIL_FROM?.trim() ?? "";
  if (!FROM.test(from)) {
    return "EMAIL_FROM must be an address on the domain verified in Resend, or `Name <address>`.";
  }
  return null;
}

/** Sends one email, or in preview writes it to data/emails. Throws EmailError. */
export async function sendEmail(email: Email): Promise<Sent> {
  const to = email.to.trim();
  if (to.length > MAX_ADDRESS || !ADDRESS.test(to)) {
    throw new EmailError("That isn't an email address.");
  }
  // A line break in a subject could add a header; other control characters go too.
  const clean = email.subject
    .replace(/\p{Cs}/gu, "") // a lone surrogate: half a character
    .replace(BREAKS_IN_SUBJECT, " ")
    .replace(INVISIBLE_IN_SUBJECT, "")
    // Tag characters only inside a flag (England, Scotland, Wales): elsewhere hidden text.
    .replace(FLAG_OR_TAG, (_, flag: string | undefined) => flag ?? "");
  // Cut by what's seen (graphemes), so no emoji or flag is split, and by length too (a
  // grapheme can hold any number of combining marks); trimmed after the cut.
  let subject = "";
  let kept = 0;
  for (const { segment } of graphemes.segment(clean)) {
    if (kept++ === MAX_SUBJECT || subject.length + segment.length > MAX_SUBJECT_UNITS) break;
    subject += segment;
  }
  subject = subject.trim();
  // Something to see (not only joiners), and never half a character.
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(subject)) {
    throw new EmailError("An email needs a subject.");
  }
  if (!email.html || !email.text) throw new EmailError("An email needs HTML and plain text.");
  if (!TAG.test(email.tag)) throw new EmailError(`Bad email tag: ${email.tag}`);
  const replyTo = email.replyTo?.trim();
  if (replyTo && (replyTo.length > MAX_ADDRESS || !ADDRESS.test(replyTo))) {
    throw new EmailError("Bad reply-to address.");
  }
  if (!IDEMPOTENCY_KEY.test(email.idempotencyKey)) {
    throw new EmailError(`Bad idempotency key for ${email.tag} (printable ASCII, up to 256).`);
  }
  const message = { ...email, to, subject, replyTo };
  if (previewing()) {
    if (production() && !previewAllowed()) {
      console.error(`[email] Not sent (${email.tag}): EMAIL_PREVIEW is on in production.`);
      throw new EmailError("Email isn't set up on the server.");
    }
    return preview(message);
  }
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
  headers["Idempotency-Key"] = email.idempotencyKey;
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
    // Only the error's kind and code: some fetch errors quote the request's headers.
    const e = err as { name?: string; cause?: { code?: string } };
    console.error(
      `[email] Could not reach Resend (${email.tag}): ${e?.name} ${e?.cause?.code ?? ""}`,
    );
    throw new EmailError("The email service couldn't be reached.", true);
  }
  // The time limit covers reading the answer too: a lost answer still means accepted.
  const parsed: unknown = await res.json().catch(() => ({}));
  const raw = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
  const body = {
    id: typeof raw.id === "string" ? raw.id : undefined,
    name: typeof raw.name === "string" ? raw.name : undefined,
    message: raw.message,
  };
  if (res.ok) {
    if (!body.id) console.warn(`[email] Resend accepted ${email.tag}, but its answer was lost.`);
    console.info(`[email] Sent ${email.tag} (${body.id ?? "id unknown"})`);
    return { id: body.id ?? "unknown" };
  }
  // Resend's message names the problem (a bad key, an unverified domain); any address
  // it quotes is left out of the log.
  let said = typeof body.message === "string" ? body.message : JSON.stringify(body.message ?? "");
  for (const known of [email.to, email.replyTo])
    if (known) said = said.split(known).join("<address>");
  said = said.replace(/[^\s@<>"]+@[^\s@<>"]+/g, "<address>");
  console.error(`[email] Resend refused (${email.tag}): ${res.status} ${body.name ?? ""} ${said}`);
  // 409 "concurrent_idempotent_requests": the same key is still being sent, after a timeout.
  const retryable =
    // A used-up daily or monthly quota (429 *_quota_exceeded) won't clear for hours.
    (res.status === 429 && !body.name?.endsWith("_quota_exceeded")) ||
    res.status >= 500 ||
    (res.status === 409 && body.name === "concurrent_idempotent_requests");
  const wait = Number(res.headers.get("retry-after"));
  const retryAfter = Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : undefined;
  throw new EmailError("The email couldn't be sent.", retryable, res.status, retryAfter);
}

/**
 * Writes the email to data/emails (resolved on each call, so tests can move it), or on
 * Vercel, whose app folder is read-only, to the instance's temporary folder (not
 * viewable there: a preview deployment that should show emails uses a second key).
 */
async function preview(email: Email): Promise<Sent> {
  try {
    return await writePreview(email);
  } catch (err) {
    console.error(`[email] Could not write the preview (${email.tag}):`, err);
    throw new EmailError("The email couldn't be written.");
  }
}

async function writePreview(email: Email): Promise<Sent> {
  const base = process.env.VERCEL ? os.tmpdir() : process.cwd();
  const dir = path.join(base, "data", "emails");
  await fs.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const name = `${stamp}-${email.tag}-${randomBytes(3).toString("hex")}`;
  const headers = [
    `From: ${process.env.EMAIL_FROM?.trim() || "(EMAIL_FROM not set)"}`,
    `To: ${email.to}`,
    ...(email.replyTo ? [`Reply-To: ${email.replyTo}`] : []),
    `Subject: ${email.subject}`,
    `Tag: ${email.tag}`,
    `Idempotency-Key: ${email.idempotencyKey}`,
  ];
  await fs.writeFile(path.join(dir, `${name}.txt`), `${headers.join("\n")}\n\n${email.text}\n`);
  // The headers as a comment, so the page itself shows only the email.
  const comment = headers.join("\n").replace(/-(?=-)/g, "- ");
  await fs.writeFile(path.join(dir, `${name}.html`), `<!--\n${comment}\n-->\n${email.html}`);
  const full = path.join(dir, `${name}.html`);
  const file = base === process.cwd() ? path.relative(base, full) : full;
  console.info(`[email] Not sent (preview): ${file}`);
  return { id: `preview:${name}`, preview: file };
}
