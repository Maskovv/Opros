import { Suspense } from "react";
import { LegalDocument } from "../../components/legal-document";
import { legal } from "../../content/legal";
export default function ConsentPage({ searchParams }: PageProps<"/consent">) {
  return <Suspense><LegalDocument title={legal.consentTitle} searchParams={searchParams} /></Suspense>;
}
