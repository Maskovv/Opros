import { RESPONDENT_CODE_ALPHABET, RESPONDENT_CODE_LENGTH, RESPONDENT_CODE_PREFIX } from "../config/test-flow";

const codePattern = new RegExp(`^${RESPONDENT_CODE_PREFIX}[${RESPONDENT_CODE_ALPHABET}]{${RESPONDENT_CODE_LENGTH}}$`, "u");

export function isRespondentCode(value: string) {
  return codePattern.test(value);
}

export function createRespondentCode(): string {
  const samples = crypto.getRandomValues(new Uint32Array(RESPONDENT_CODE_LENGTH));
  return RESPONDENT_CODE_PREFIX + Array.from(samples, (sample) =>
    RESPONDENT_CODE_ALPHABET[sample % RESPONDENT_CODE_ALPHABET.length],
  ).join("");
}
