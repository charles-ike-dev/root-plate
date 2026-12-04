/**
 * Dates the UK way, the same on the server and in every browser (a page rendered on the
 * server must match the browser's, so never the visitor's own locale): "19 November 2026".
 */
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/London",
});

/** A date, or "" for a missing or unreadable one (a hand-edited file mustn't crash a page). */
export function formatDate(date: unknown): string {
  const d =
    date instanceof Date
      ? date
      : typeof date === "string" || typeof date === "number"
        ? new Date(date)
        : null;
  return d && !Number.isNaN(d.getTime()) ? dateFormat.format(d) : "";
}
