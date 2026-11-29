import { headers } from "next/headers";
import { Suspense } from "react";
import { useAuthMocks } from "../../config/auth";
import { common } from "../../content/common";
import { ProtectedContent, SessionFailure } from "./protected-content";
import { ProtectedPlaceholder } from "./protected-placeholder";
import { authDecisionHeader, type ProtectedArea } from "./route-access";

type ProtectedPageProps = {
  area: ProtectedArea; heading: string; status: string;
};

export function ProtectedPage(props: ProtectedPageProps) {
  return (
    <Suspense fallback={<section className="panel" role="status">{common.loading}</section>}>
      <CheckedPage {...props} />
    </Suspense>
  );
}

async function CheckedPage({ area, heading, status }: ProtectedPageProps) {
  if (!useAuthMocks && (await headers()).get(authDecisionHeader) !== "allow") {
    return <SessionFailure />;
  }
  return (
    <ProtectedContent area={area}>
      <ProtectedPlaceholder heading={heading} status={status} />
    </ProtectedContent>
  );
}
