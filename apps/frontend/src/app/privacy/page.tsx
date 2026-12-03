import { Suspense } from "react";
import { LegalDocument } from "../../components/legal-document";
import { privacyDocument } from "../../content/legal";
export default function PrivacyPage({ searchParams }: PageProps<"/privacy">) {
  return <Suspense><LegalDocument document={privacyDocument} searchParams={searchParams} /></Suspense>;
}
