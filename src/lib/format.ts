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

export function formatDate(date: Date | string): string {
  return dateFormat.format(typeof date === "string" ? new Date(date) : date);
}
