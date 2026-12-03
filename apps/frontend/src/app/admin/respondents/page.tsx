import { Suspense } from "react";
import { RespondentSearch } from "../../../components/admin/respondent-search";
import { isTestRunId } from "../../../config/test-flow";

export const instant = false;

export default function RespondentsPage({ searchParams }: PageProps<"/admin/respondents">) {
  return <Suspense><RespondentRoute searchParams={searchParams} /></Suspense>;
}

async function RespondentRoute({ searchParams }: Pick<PageProps<"/admin/respondents">, "searchParams">) {
  const { fromTest } = await searchParams;
  return <RespondentSearch fromTest={typeof fromTest === "string" && isTestRunId(fromTest) ? fromTest : undefined} />;
}
