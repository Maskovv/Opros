import { Suspense } from "react";
import { RegistrationForm } from "../../components/auth/registration-form";
import { testReturnPath } from "../../components/auth/route-access";
import { TEST_RETURN_PARAM } from "../../config/test-flow";
import { common } from "../../content/common";

export default function RegisterPage({ searchParams }: PageProps<"/register">) {
  return <Suspense fallback={<section className="panel" role="status">{common.loading}</section>}>
    <RegisterRoute searchParams={searchParams} />
  </Suspense>;
}

async function RegisterRoute({ searchParams }: Pick<PageProps<"/register">, "searchParams">) {
  return <RegistrationForm next={testReturnPath((await searchParams)[TEST_RETURN_PARAM]) ?? undefined} />;
}
