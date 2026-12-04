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
export function formatDate(date: Date | string | null | undefined): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d && !Number.isNaN(d.getTime()) ? dateFormat.format(d) : "";
}
