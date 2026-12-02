import { Suspense } from "react";
import { TestResultsPage } from "../../../../../components/admin/test-results-page";
import { resultsText } from "../../../../../content/results";

export const instant = false;

export default function ResultsPage({ params }: PageProps<"/admin/tests/[id]/results">) {
  return <Suspense fallback={<p role="status">{resultsText.loading}</p>}><ResultsRoute params={params} /></Suspense>;
}

async function ResultsRoute({ params }: Pick<PageProps<"/admin/tests/[id]/results">, "params">) {
  const { id } = await params;
  return <TestResultsPage key={id} id={id} />;
}
