import { expect, it, vi } from "vitest";
import { createAdminEventsApi } from "./admin-events";
const id = "bde1d162-1b7e-465a-8ff9-a85ef4848796";
it("encodes filters and validates the versioned form response", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ items: [], total: 0, page: 1, pageSize: 20 }))
    .mockResolvedValueOnce(Response.json({ version: "v2", fields: [] }));
  const api = createAdminEventsApi(fetcher);
  await api.list({ search: "a & b", registrationStatus: "open" });
  await expect(api.saveForm(id, { version: "v1", fields: [] })).resolves.toEqual({ version: "v2", fields: [] });
  expect(fetcher.mock.calls[0][0]).toBe("/api/admin/events?search=a+%26+b&registrationStatus=open");
  expect(fetcher.mock.calls[1]).toMatchObject([`/api/admin/events/${id}/form`, { method: "PUT", credentials: "include" }]);
});

it("downloads only the contracted XLSX response type", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("unexpected"));
  await expect(createAdminEventsApi(fetcher).exportRegistrations(id)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

it("deletes a form using its current version in the query without a body", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ version: "v2", fields: [] }));
  await expect(createAdminEventsApi(fetcher).deleteForm(id, "version & old")).resolves.toEqual({ version: "v2", fields: [] });
  expect(fetcher.mock.calls[0]).toMatchObject([
    `/api/admin/events/${id}/form?version=version+%26+old`, { method: "DELETE", credentials: "include" },
  ]);
  expect(fetcher.mock.calls[0][1]?.body).toBeUndefined();
});
