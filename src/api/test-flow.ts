import { useAuthMocks } from "../config/auth";
import { createMockTestFlow } from "../mocks/test-flow";
import type { TestFlowApi } from "../types/test-flow";
import { authApi } from "./auth";
import { testBuilderApi } from "./test-builder";

export const testFlowApi: TestFlowApi | null = useAuthMocks ? createMockTestFlow(testBuilderApi, authApi.me) : null;
