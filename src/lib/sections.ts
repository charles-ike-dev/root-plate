/**
 * The section of the page with this name that is on screen: an element marked
 * data-section (the disclaimer is inside the content on phones and in the footer on
 * desktop, so two are marked and one is hidden) or one with that id.
 */
export function findSection(name: string): HTMLElement | null {
  const marked = document.querySelectorAll<HTMLElement>(`[data-section="${CSS.escape(name)}"]`);
  const candidates = [...marked, document.getElementById(name)];
  return candidates.find((el): el is HTMLElement => !!el && el.getClientRects().length > 0) ?? null;
}
