import { Suspense } from "react";
import { TestRunner } from "../../../components/test-flow/test-runner";
import { testFlowText } from "../../../content/test-flow";

export default function PublicTestPage({ params }: PageProps<"/t/[slug]">) {
  return <Suspense fallback={<section className="panel" role="status">{testFlowText.loading}</section>}>
    <PublicTestRoute params={params} />
  </Suspense>;
}

async function PublicTestRoute({ params }: Pick<PageProps<"/t/[slug]">, "params">) {
  const { slug } = await params;
  return <TestRunner key={slug} slug={slug} />;
}
