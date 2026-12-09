import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

/** /terms: the text is src/content/legal/terms.md (ROO-112). */
export const metadata = legalMetadata("terms");

export default function TermsPage() {
  return <LegalPage page="terms" />;
}
