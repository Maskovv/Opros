import { headers } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { useAuthMocks } from "../../config/auth";
import { common } from "../../content/common";
import { ProtectedContent, SessionFailure } from "./protected-content";
import { authDecisionHeader, type ProtectedArea } from "./route-access";

export function ProtectedGate({ area, children }: { area: ProtectedArea; children: ReactNode }) {
  return (
    <Suspense fallback={<section className="panel" role="status">{common.loading}</section>}>
      <CheckedPage area={area}>{children}</CheckedPage>
    </Suspense>
  );
}

async function CheckedPage({ area, children }: { area: ProtectedArea; children: ReactNode }) {
  if (!useAuthMocks && (await headers()).get(authDecisionHeader) !== "allow") {
    return <SessionFailure />;
  }
  return (
    <ProtectedContent area={area}>{children}</ProtectedContent>
  );
}
