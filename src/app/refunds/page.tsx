import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

/** /refunds: the text is src/content/legal/refunds.md (ROO-112). */
export const metadata = legalMetadata("refunds");

export default function RefundsPage() {
  return <LegalPage page="refunds" />;
}
