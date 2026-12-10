export const useAuthMocks = process.env.NEXT_PUBLIC_USE_MOCKS === "true";
export const MOCK_CONSENT_VERSION = "mock-v1";
export const MOCK_REGISTRATION_CODE = "004219";
export const MOCK_RECOVERY_CODE = "004231";
export const REGISTRATION_RETRY_SECONDS = 60;

export const authPaths = {
  login: "/api/auth/login",
  register: "/api/auth/register",
  registrationStart: "/api/auth/registration/start",
  registrationStatus: "/api/auth/registration",
  registrationResend: "/api/auth/registration/resend",
  recovery: "/api/auth/password-recovery",
  recoveryStart: "/api/auth/password-recovery/start",
  recoveryResend: "/api/auth/password-recovery/resend",
  recoveryComplete: "/api/auth/password-recovery/complete",
  me: "/api/auth/me",
  logout: "/api/auth/logout",
} as const;
