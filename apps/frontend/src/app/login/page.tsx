import { Suspense } from "react";
import { AuthForm } from "../../components/auth/auth-form";
import { testReturnPath } from "../../components/auth/route-access";
import { TEST_RETURN_PARAM } from "../../config/test-flow";
import { common } from "../../content/common";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return <Suspense fallback={<section className="panel" role="status">{common.loading}</section>}>
    <LoginRoute searchParams={searchParams} />
  </Suspense>;
}

async function LoginRoute({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  return <AuthForm mode="login" next={testReturnPath((await searchParams)[TEST_RETURN_PARAM]) ?? undefined} />;
}
