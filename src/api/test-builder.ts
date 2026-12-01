import { useAuthMocks } from "../config/auth";
import { createMockTestBuilder } from "../mocks/test-builder";
import type { TestBuilderApi } from "../types/test-builder";

export const testBuilderApi: TestBuilderApi | null = useAuthMocks ? createMockTestBuilder() : null;
