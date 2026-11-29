import { expect, it, vi } from "vitest";
import { createRegistrationsApi } from "./registrations";
const input = { values: { name: "Тест" }, consent: true as const, consentVersion: "v1" };
const form = { title: "Лекция", fields: [] };

it("encodes the slug as one path segment and uses the agreed JSON contracts", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(form))
    .mockResolvedValueOnce(Response.json({ registered: true }, { status: 201 }));
  const api = createRegistrationsApi(fetcher);
  await expect(api.getForm("a/b")).resolves.toEqual(form);
  await expect(api.register("a/b", input)).resolves.toEqual({ registered: true });
  expect(fetcher.mock.calls[0][0]).toBe("/api/events/a%2Fb/registration-form");
  expect(fetcher.mock.calls[1][0]).toBe("/api/events/a%2Fb/registrations");
  expect(fetcher.mock.calls[1][1]).toMatchObject({ method: "POST", body: JSON.stringify(input) });
});

it("distinguishes invalid responses from safe API errors", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ fields: [] }))
    .mockResolvedValueOnce(Response.json({ error: { code: "VALIDATION_ERROR", message: "ignored", fields: { name: "ignored" } } }, { status: 400 }));
  const api = createRegistrationsApi(fetcher);
  await expect(api.getForm("test")).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  await expect(api.register("test", input)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["name"] });
});

it("does not send invalid inputs or a path consisting of dot segments", async () => {
  const fetcher = vi.fn<typeof fetch>();
  const api = createRegistrationsApi(fetcher);
  await expect(api.getForm("..")).rejects.toMatchObject({ code: "EVENT_NOT_FOUND" });
  await expect(api.register("test", { ...input, consentVersion: " " })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  expect(fetcher).not.toHaveBeenCalled();
});
