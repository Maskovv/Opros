import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { protectRequest } from "./proxy";
const input = new NextRequest("https://webtest.example/admin/events", {
  headers: { "x-webtest-auth": "allow", cookie: "session=test" },
});
it("strips a supplied decision and bypasses the backend only in mock mode", async () => {
  const check = vi.fn();
  const response = await protectRequest(input, true, check);
  expect(check).not.toHaveBeenCalled();
  expect(response.headers.get("x-middleware-request-x-webtest-auth")).toBeNull();
});
it("redirects the wrong role and fails closed on API errors", async () => {
  const check = vi.fn().mockResolvedValueOnce({ user: { role: "user" } }).mockRejectedValueOnce(new Error());
  expect((await protectRequest(input, false, check)).headers.get("location")).toBe("https://webtest.example/me");
  expect(check).toHaveBeenCalledWith("session=test");
  expect((await protectRequest(input, false, check)).headers.get("x-middleware-request-x-webtest-auth")).toBeNull();
});
