import { useAuthMocks } from "../config/auth";
import { createMockTestFlow } from "../mocks/test-flow";
import type { TestFlowApi } from "../types/test-flow";
import { testBuilderApi } from "./test-builder";

export const testFlowApi: TestFlowApi | null = useAuthMocks ? createMockTestFlow(testBuilderApi) : null;
