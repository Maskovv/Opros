export const DEMO_RESULTS_ID = "demo-results";
export const ADMIN_TESTS_PATH = "/admin/tests";
export const CHART_KINDS = ["sunburst", "donut", "bars", "pills", "radar", "stacked"] as const;
export const DEFAULT_CHART = "bars";
export const RADAR_MIN_CATEGORIES = 3;

export function testResultsPath(id: string) {
  return `${ADMIN_TESTS_PATH}/${encodeURIComponent(id)}/results`;
}

export function testResultsQueryKey(id: string) {
  return ["admin", "test-results", id] as const;
}
