export const DEMO_TEST_SLUG = "obratnaya-svyaz";
export const PUBLIC_TEST_PATH = "/t";
export const TEST_RETURN_PARAM = "next";
export const PREVIOUS_TEST_RUN_PARAM = "after";
export const RESPONDENT_SEARCH_PATH = "/admin/respondents";
export const TEST_RECEIPT_PATH = "/thanks";
export const RESPONDENT_CODE_PREFIX = "R-";
export const RESPONDENT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const RESPONDENT_CODE_LENGTH = 6;
export const RATING_EMOJI_THRESHOLDS = { 5: [2, 3], 10: [4, 7] } as const;

export function isTestRunId(value: string) {
  return /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/u.test(value);
}

export function testEntryPath(slug: string, previousRunId?: string) {
  const path = `${PUBLIC_TEST_PATH}/${encodeURIComponent(slug)}`;
  return previousRunId && isTestRunId(previousRunId) ? `${path}?${PREVIOUS_TEST_RUN_PARAM}=${previousRunId}` : path;
}
