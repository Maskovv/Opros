import { expect, it, vi } from "vitest";
import { submitRegistration } from "./register-submission";
const input = { email: "new@webtest.example", password: " a valid password ", consent: true };
it("does not send when the consent or approved version is absent", async () => {
  const register = vi.fn();
  await expect(submitRegistration({ ...input, consent: false }, "v1", register)).rejects.toThrow();
  await expect(submitRegistration(input, "", register)).rejects.toThrow();
  expect(register).not.toHaveBeenCalled();
});
it("sends the agreed version and unmodified password", async () => {
  const register = vi.fn().mockResolvedValue({ user: { role: "user" } });
  await submitRegistration(input, "v1", register);
  expect(register).toHaveBeenCalledWith({ ...input, consentVersion: "v1" });
});
