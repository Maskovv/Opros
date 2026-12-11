import type { z } from "zod";
import type { savedTestSchema, testDraftSchema } from "../schemas/test-builder";

export type TestDraft = z.input<typeof testDraftSchema>;
export type TestBlock = TestDraft["blocks"][number];
export type SavedTest = z.input<typeof savedTestSchema>;

export interface TestBuilderApi {
  list(): Promise<SavedTest[]>;
  get(id: string): Promise<SavedTest>;
  create(input: TestDraft): Promise<SavedTest>;
  update(id: string, input: TestDraft): Promise<SavedTest>;
}
