import { Suspense } from "react";
import { TestQrPage } from "../../../../../components/admin/test-qr";
import { testFlowText } from "../../../../../content/test-flow";

export const instant = false;

async function LaunchRoute({ params }: Pick<PageProps<"/admin/tests/[id]/launch">, "params">) {
  const { id } = await params;
  return <TestQrPage key={id} slug={id} />;
}

export default function LaunchPage({ params }: PageProps<"/admin/tests/[id]/launch">) {
  return <Suspense fallback={<p role="status">{testFlowText.loading}</p>}><LaunchRoute params={params} /></Suspense>;
}
