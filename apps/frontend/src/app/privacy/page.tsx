import { Suspense } from "react";
import { LegalDocument } from "../../components/legal-document";
import { legal } from "../../content/legal";
export default function PrivacyPage({ searchParams }: PageProps<"/privacy">) {
  return <Suspense><LegalDocument title={legal.privacyTitle} searchParams={searchParams} /></Suspense>;
}
