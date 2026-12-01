import { Suspense } from "react";
import { TestBuilderDetails } from "../../../../components/admin/test-builder-pages";
import { adminText } from "../../../../content/admin-events";

export const instant = false;

async function TestRoute({ params }: Pick<PageProps<"/admin/tests/[id]">, "params">) {
  const { id } = await params;
  return <TestBuilderDetails key={id} id={id} />;
}

export default function TestPage({ params }: PageProps<"/admin/tests/[id]">) {
  return (
    <Suspense fallback={<p role="status">{adminText.loading}</p>}>
      <TestRoute params={params} />
    </Suspense>
  );
}
