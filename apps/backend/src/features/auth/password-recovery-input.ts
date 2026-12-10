import type { z } from "zod";
import { registrationInput } from "./auth-input";
import { emailCodeCookie, emailCodeKey } from "./registration-code";
import { registrationCompleteInput } from "./registration-input";

export const recoveryStartInput = registrationInput.omit({ password: true });
export const recoveryCompleteInput = registrationCompleteInput;
export type RecoveryStart = z.infer<typeof recoveryStartInput>;
export type RecoveryComplete = z.infer<typeof recoveryCompleteInput>;

const cookie = "webtest_password_recovery";
export const recoveryKey = (header?: string) => emailCodeKey(header, cookie);
export const recoveryCookie = (key: string, secure: boolean) =>
  emailCodeCookie(cookie, key, "/api/auth/password-recovery", secure);
