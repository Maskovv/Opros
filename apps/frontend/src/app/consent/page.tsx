import { Suspense } from "react";
import { LegalDocument } from "../../components/legal-document";
import { consentDocument } from "../../content/legal";
export default function ConsentPage({ searchParams }: PageProps<"/consent">) {
  return <Suspense><LegalDocument document={consentDocument} searchParams={searchParams} /></Suspense>;
}
