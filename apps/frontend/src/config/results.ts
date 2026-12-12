export const DEMO_RESULTS_ID = "demo-results";
export const ADMIN_TESTS_PATH = "/admin/tests";
export const CHARTS_BY_QUESTION_TYPE = {
  rating: ["bars", "pills", "sunburst"],
  yes_no: ["donut", "bars", "stacked"],
  open: ["bars"],
  single_choice: ["bars"],
  multiple_choice: ["bars"],
} as const;

export function testResultsPath(id: string) {
  return `${ADMIN_TESTS_PATH}/${encodeURIComponent(id)}/results`;
}

export function testResultsQueryKey(id: string) {
  return ["admin", "test-results", id] as const;
}
