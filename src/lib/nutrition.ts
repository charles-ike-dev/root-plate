/**
 * UK food labels show salt in grams, not sodium: salt = sodium × 2.5. The AI still
 * answers in milligrams of sodium (the schema's `sodium`), and the page shows salt.
 */
export function saltGrams(sodiumMg: number): number {
  return (sodiumMg * 2.5) / 1000;
}

/** Salt as a label shows it: one decimal place, "<0.1 g" for a trace, "0 g" for none. */
export function formatSalt(sodiumMg: number): string {
  const grams = saltGrams(sodiumMg);
  if (grams <= 0) return "0 g";
  if (grams < 0.05) return "<0.1 g";
  return `${grams.toFixed(1)} g`;
}
