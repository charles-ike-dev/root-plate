import { LegalPage, legalMetadata } from "@/components/legal/LegalPage";

/** /privacy: the text is src/content/legal/privacy.md (ROO-112). */
export const metadata = legalMetadata("privacy");

export default function PrivacyPage() {
  return <LegalPage page="privacy" />;
}
