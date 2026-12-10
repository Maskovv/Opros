import { Suspense } from "react";
import { PasswordRecoveryForm } from "../../components/auth/password-recovery-form";
import { testReturnPath } from "../../components/auth/route-access";
import { TEST_RETURN_PARAM } from "../../config/test-flow";
import { common } from "../../content/common";

export default function RecoveryPage({ searchParams }: PageProps<"/recover-password">) {
  return <Suspense fallback={<section className="panel" role="status">{common.loading}</section>}>
    <RecoveryRoute searchParams={searchParams} />
  </Suspense>;
}

async function RecoveryRoute({ searchParams }: Pick<PageProps<"/recover-password">, "searchParams">) {
  return <PasswordRecoveryForm next={testReturnPath((await searchParams)[TEST_RETURN_PARAM]) ?? undefined} />;
}
