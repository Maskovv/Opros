import { expect, it, vi } from "vitest";
import { createQuestionsApi } from "./questions";
it("sends preview as multipart and confirmation as a separate JSON request", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ items: [] }))
    .mockResolvedValueOnce(Response.json({ items: [{ id: "bde1d162-1b7e-465a-8ff9-a85ef4848796", type: "open", text: "Вопрос" }] }, { status: 201 }));
  const api = createQuestionsApi(fetcher);
  const file = new File(["example"], "survey.docx");
  await api.preview(file);
  expect(fetcher.mock.calls[0][1]?.body).toBeInstanceOf(FormData);
  expect((fetcher.mock.calls[0][1]?.body as FormData).get("file")).toEqual(file);
  await api.confirm({ questions: [{ type: "open", text: "Вопрос" }] });
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual(["/api/admin/questions/import/preview", "/api/admin/questions/import/confirm"]);
});
