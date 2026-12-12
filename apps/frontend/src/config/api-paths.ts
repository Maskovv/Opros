const adminTests = "/api/admin/tests";
const publicTests = "/api/tests";
const adminRespondents = "/api/admin/respondents";
const segment = encodeURIComponent;

export const apiPaths = {
  adminTests,
  adminTest: (id: string) => `${adminTests}/${segment(id)}`,
  results: (id: string) => `${adminTests}/${segment(id)}/results`,
  guestOpenAnswers: ({ id, runId, blockId, questionId, page }: {
    id: string; runId: string; blockId: string; questionId: string; page: number;
  }) => `${adminTests}/${segment(id)}/runs/${segment(runId)}/blocks/${segment(blockId)}/questions/${segment(questionId)}/open-answers?page=${page}`,
  startRun: (slug: string) => `${adminTests}/${segment(slug)}/runs`,
  finishRun: (slug: string, id: string) => `${adminTests}/${segment(slug)}/runs/${segment(id)}/finish`,
  publicTest: (slug: string, after?: string) => `${publicTests}/${segment(slug)}${after ? `?after=${segment(after)}` : ""}`,
  guestRun: (slug: string, after?: string) => `${publicTests}/${segment(slug)}/guest/run${after ? `?after=${segment(after)}` : ""}`,
  guestAttempt: (id: string) => `${publicTests}/guest/runs/${segment(id)}/attempt`,
  guestSubmission: (id: string) => `${publicTests}/guest/runs/${segment(id)}/submission`,
  publicRun: (slug: string) => `${publicTests}/${segment(slug)}/run`,
  attempts: (id: string) => `${publicTests}/runs/${segment(id)}/attempts`,
  submissions: `${publicTests}/submissions`,
  adminRespondents,
  respondentSearch: `${adminRespondents}/search`,
  dashboard: "/api/me/dashboard",
};
