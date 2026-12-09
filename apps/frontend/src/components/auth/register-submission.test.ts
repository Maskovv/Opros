import { expect, it, vi } from "vitest";
import { submitRegistration } from "./register-submission";
const input = { email: "new@webtest.example", consent: true, next: "/t/demo" };
it("does not send when the consent or approved version is absent", async () => {
  const register = vi.fn();
  await expect(submitRegistration({ ...input, consent: false }, "v1", register)).rejects.toThrow();
  await expect(submitRegistration(input, "", register)).rejects.toThrow();
  expect(register).not.toHaveBeenCalled();
});
it("sends the agreed version and the test return path", async () => {
  const register = vi.fn().mockResolvedValue(undefined);
  await submitRegistration(input, "v1", register);
  expect(register).toHaveBeenCalledWith({ ...input, consentVersion: "v1" });
});
