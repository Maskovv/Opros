"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuthMocks } from "../../config/auth";
import { common } from "../../content/common";
import { accessFor, type ProtectedArea } from "./route-access";
import { useSession } from "./session";

export function ProtectedContent({ area, children }: { area: ProtectedArea; children: ReactNode }) {
  const router = useRouter();
  const session = useSession(useAuthMocks);
  const decision = session.isPending || session.isError
    ? null
    : accessFor(area, session.data?.user.role ?? null);

  useEffect(() => {
    if (useAuthMocks && decision && decision !== "allow") router.replace(decision);
  }, [decision, router]);

  if (!useAuthMocks || decision === "allow") return children;
  if (session.isError) return <SessionFailure retry={() => { void session.refetch(); }} />;
  return <section className="panel" role="status">{common.loading}</section>;
}

export function SessionFailure({ retry }: { retry?: () => void }) {
  return (
    <section className="panel">
      <p role="alert">{common.sessionError}</p>
      <button type="button" className="btn-primary" onClick={retry ?? (() => window.location.reload())}>
        {common.retry}
      </button>
    </section>
  );
}
