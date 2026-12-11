import type { ZodType } from "zod";
import { apiPaths } from "../config/api-paths";
import { useAuthMocks } from "../config/auth";
import { createMockTestFlow } from "../mocks/test-flow";
import { testResultsSchema } from "../schemas/results";
import {
  consentRequestSchema, guestAttemptSchema, guestRunSchema, guestSubmissionSchema, publicTestSchema, recentRespondentsSchema, respondentCodeSchema, respondentResultSchema,
  testAttemptSchema, testRunSchema, testSubmissionSchema,
} from "../schemas/test-flow";
import type { TestFlowApi } from "../types/test-flow";
import { jsonRequest, parseBody } from "./admin-request";
import { authApi } from "./auth";
import { ApiError, readResponse, request } from "./client";
import { testBuilderApi } from "./test-builder";

export function createTestFlowApi(fetcher: typeof fetch = (...args) => fetch(...args)): TestFlowApi {
  let receipt: "account" | "guest" | null = null;
  const get = { method: "GET" };
  async function read<T>(path: string, options: RequestInit, status: number, schema: ZodType<T>) {
    return readResponse(await request(fetcher, path, options), status, schema);
  }
  async function find<T>(path: string, options: RequestInit, schema: ZodType<T>) {
    try {
      return await read(path, options, 200, schema.nullable());
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }
  return {
    getTest: (slug, after) => find(apiPaths.publicTest(slug, after), get, publicTestSchema),
    getGuestRun: (slug, after) => read(apiPaths.guestRun(slug, after), get, 200, guestRunSchema),
    async beginGuestAttempt(id) {
      const attempt = await read(apiPaths.guestAttempt(id), jsonRequest("POST", {}), 201, guestAttemptSchema);
      receipt = attempt.status === "submitted" ? "guest" : null;
      return attempt;
    },
    async submitGuest(id, input) {
      const response = await request(fetcher, apiPaths.guestSubmission(id), jsonRequest("POST", parseBody(guestSubmissionSchema, input)));
      if (response.status !== 204) throw new ApiError("INVALID_RESPONSE");
      receipt = "guest";
    },
    getRun: (slug) => find(apiPaths.publicRun(slug), get, testRunSchema),
    getResults: (id) => find(apiPaths.results(id), get, testResultsSchema),
    startRun: (slug) => read(apiPaths.startRun(slug), { method: "POST" }, 201, testRunSchema),
    finishRun: (slug, id) => read(apiPaths.finishRun(slug, id), { method: "POST" }, 200, testRunSchema),
    beginAttempt: (id, consent, consentVersion) => read(apiPaths.attempts(id),
      jsonRequest("POST", parseBody(consentRequestSchema, { consent, consentVersion })), 201, testAttemptSchema),
    async submit(input) {
      const response = await request(fetcher, apiPaths.submissions, jsonRequest("POST", parseBody(testSubmissionSchema, input)));
      if (response.status !== 204) throw new ApiError("INVALID_RESPONSE");
      receipt = "account";
    },
    hasReceipt: () => receipt !== null,
    hasGuestReceipt: () => receipt === "guest",
    clearReceipt() { receipt = null; },
    findRespondent: (code) => find(apiPaths.respondentSearch,
      jsonRequest("POST", { code: parseBody(respondentCodeSchema, code) }), respondentResultSchema),
    listRecentRespondentCodes: () => read(apiPaths.adminRespondents, get, 200, recentRespondentsSchema),
  };
}

export const testFlowApi = useAuthMocks ? createMockTestFlow(testBuilderApi, authApi.me) : createTestFlowApi();
