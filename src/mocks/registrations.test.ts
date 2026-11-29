import { expect, it } from "vitest";
import { MOCK_CONSENT_VERSION } from "../config/auth";
import { createMockRegistrations, demoEventSlugs } from "./registrations";

it("serves an open event and distinguishes unavailable events", async () => {
  const api = createMockRegistrations(0);
  await expect(api.getForm(demoEventSlugs.open)).resolves.toMatchObject({ fields: expect.any(Array) });
  await expect(api.getForm(demoEventSlugs.closed)).rejects.toMatchObject({ code: "REGISTRATION_CLOSED" });
  await expect(api.getForm("absent")).rejects.toMatchObject({ code: "EVENT_NOT_FOUND" });
});

it("accepts valid values and rejects wrong versions and unknown fields", async () => {
  const api = createMockRegistrations(0);
  const input = { values: { name: "Участник", email: "demo@webtest.example" }, consent: true as const, consentVersion: MOCK_CONSENT_VERSION };
  await expect(api.register(demoEventSlugs.open, input)).resolves.toEqual({ registered: true });
  await expect(api.register(demoEventSlugs.open, { ...input, consentVersion: "other" })).rejects.toMatchObject({ code: "CONSENT_VERSION_INVALID" });
  await expect(api.register(demoEventSlugs.open, { ...input, values: { ...input.values, unknown: "value" } })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  await expect(api.register(demoEventSlugs.open, { ...input, consent: false as true })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
});
