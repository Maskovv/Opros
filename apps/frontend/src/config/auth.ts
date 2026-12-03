export const useAuthMocks = process.env.NEXT_PUBLIC_USE_MOCKS === "true";
export const MOCK_CONSENT_VERSION = "mock-v1";

export const authPaths = {
  login: "/api/auth/login",
  register: "/api/auth/register",
  me: "/api/auth/me",
  logout: "/api/auth/logout",
} as const;
