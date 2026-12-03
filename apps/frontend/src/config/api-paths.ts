const adminTests = "/api/admin/tests";
const publicTests = "/api/tests";
const adminRespondents = "/api/admin/respondents";
const segment = encodeURIComponent;

export const apiPaths = {
  adminTests,
  adminTest: (id: string) => `${adminTests}/${segment(id)}`,
  results: (id: string) => `${adminTests}/${segment(id)}/results`,
  startRun: (slug: string) => `${adminTests}/${segment(slug)}/runs`,
  publicTest: (slug: string) => `${publicTests}/${segment(slug)}`,
  publicRun: (slug: string) => `${publicTests}/${segment(slug)}/run`,
  attempts: (id: string) => `${publicTests}/runs/${segment(id)}/attempts`,
  submissions: `${publicTests}/submissions`,
  adminRespondents,
  respondentSearch: `${adminRespondents}/search`,
  dashboard: "/api/me/dashboard",
};
