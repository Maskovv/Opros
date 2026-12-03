import { expect, test, vi } from "vitest";
import { createTestBuilderApi } from "./test-builder";
import { createTestFlowApi } from "./test-flow";

test("sends respondent codes in the request body and preserves access errors", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(
    { error: { code: "FORBIDDEN", message: "Forbidden" } }, { status: 403 },
  ));
  await expect(createTestFlowApi(fetcher).findRespondent("R-AAAAAA")).rejects.toMatchObject({ status: 403 });
  expect(fetcher).toHaveBeenCalledWith("/api/admin/respondents/search", expect.objectContaining({
    method: "POST", body: '{"code":"R-AAAAAA"}', credentials: "include",
  }));
});

test("maps an absent run to waiting state and preserves server deadline", async () => {
  const run = {
    id: "run", slug: "demo", startedAtMs: 1000, deadlineMs: 301000, showWordCloud: false,
    test: { title: "Вопрос о встрече", slug: "demo", durationMinutes: 5, blocks: [{
      id: "block", questions: [{ id: "79111cc3-8fb1-4371-b2ec-494680364e67", type: "open", text: "Что запомнилось?" }],
    }] },
  };
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ error: { code: "NOT_FOUND", message: "Missing" } }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ id: "attempt", run }, { status: 201 }));
  const api = createTestFlowApi(fetcher);
  await expect(api.getRun("demo")).resolves.toBeNull();
  await expect(api.beginAttempt("run", true, "local-v1")).resolves.toEqual({ id: "attempt", run });
  expect(fetcher).toHaveBeenLastCalledWith("/api/tests/runs/run/attempts", expect.objectContaining({
    method: "POST", body: '{"consent":true,"consentVersion":"local-v1"}',
  }));
});

test("updates a test by id and rejects a malformed response", async () => {
  const id = "79111cc3-8fb1-4371-b2ec-494680364e67";
  const draft = { title: "Вопрос о встрече", durationMinutes: 5, showWordCloud: false, blocks: [{
    id, questions: [{ id, type: "open" as const, text: "Что запомнилось?" }],
  }] };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ...draft, id: "bad" }));
  await expect(createTestBuilderApi(fetcher).update(id, draft)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  expect(fetcher).toHaveBeenCalledWith(`/api/admin/tests/${id}`, expect.objectContaining({
    method: "PUT",
  }));
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual(draft);
});
