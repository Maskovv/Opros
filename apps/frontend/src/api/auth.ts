import { authPaths, useAuthMocks } from "../config/auth";
import { createMockAuth } from "../mocks/auth";
import { loginRequestSchema, registerRequestSchema, registerResponseSchema, registrationAcceptedSchema,
  registrationStartSchema, registrationStatusSchema, sessionResponseSchema } from "../schemas/auth";
import type { LoginRequest, RegisterRequest, RegisterResponse, RegistrationStart, RegistrationStatus, SessionResponse } from "../types/auth";
import { ApiError, readResponse, request } from "./client";

export interface AuthApi {
  login(input: LoginRequest): Promise<SessionResponse>;
  startRegistration(input: RegistrationStart): Promise<void>;
  getRegistration(): Promise<RegistrationStatus>;
  cancelRegistration(): Promise<void>;
  resendRegistration(): Promise<void>;
  register(input: RegisterRequest): Promise<RegisterResponse>;
  me(): Promise<SessionResponse>;
  logout(): Promise<void>;
}

export function createAuthApi(fetcher: typeof fetch = (...args) => fetch(...args)): AuthApi {
  function post(path: string, body?: LoginRequest | RegisterRequest | RegistrationStart) {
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
    async startRegistration(input) {
      await readResponse(await post(authPaths.registrationStart, registrationStartSchema.parse(input)), 202, registrationAcceptedSchema);
    },
    async getRegistration() {
      return readResponse(await request(fetcher, authPaths.registrationStatus, { method: "GET" }), 200, registrationStatusSchema);
    },
    async cancelRegistration() {
      const response = await request(fetcher, authPaths.registrationStatus, { method: "DELETE" });
      if (response.status !== 204) throw new ApiError("INVALID_RESPONSE");
    },
    async resendRegistration() {
      await readResponse(await post(authPaths.registrationResend), 202, registrationAcceptedSchema);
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
