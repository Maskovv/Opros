import { authPaths, useAuthMocks } from "../config/auth";
import { createMockAuth } from "../mocks/auth";
import { loginRequestSchema, registerRequestSchema, registerResponseSchema, sessionResponseSchema } from "../schemas/auth";
import type { LoginRequest, RegisterRequest, RegisterResponse, SessionResponse } from "../types/auth";
import { ApiError, readResponse, request } from "./client";

export interface AuthApi {
  login(input: LoginRequest): Promise<SessionResponse>;
  register(input: RegisterRequest): Promise<RegisterResponse>;
  me(): Promise<SessionResponse>;
  logout(): Promise<void>;
}

export function createAuthApi(fetcher: typeof fetch = (...args) => fetch(...args)): AuthApi {
  function post(path: string, body?: LoginRequest | RegisterRequest) {
    return request(fetcher, path, {
      method: "POST",
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  }
  return {
    async login(input) {
      const response = await post(authPaths.login, loginRequestSchema.parse(input));
      return readResponse(response, 200, sessionResponseSchema);
    },
    async register(input) {
      const response = await post(authPaths.register, registerRequestSchema.parse(input));
      return readResponse(response, 201, registerResponseSchema);
    },
    async me() {
      const response = await request(fetcher, authPaths.me, { method: "GET" });
      return readResponse(response, 200, sessionResponseSchema);
    },
    async logout() {
      const response = await post(authPaths.logout);
      if (response.status !== 204) throw new ApiError("INVALID_RESPONSE");
    },
  };
}

export const authApi = useAuthMocks ? createMockAuth() : createAuthApi();
