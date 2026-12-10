import { expect, it } from "vitest";
import { accessFor, authenticatedHome, authPagePath, roleHome, testReturnPath } from "./route-access";
it("routes each role and keeps denied content closed", () => {
  expect(roleHome("admin")).toBe("/admin/events");
  expect(roleHome("user")).toBe("/me");
  expect(accessFor("admin", "user")).toBe("/me");
  expect(accessFor("account", null)).toBe("/login");
  expect(accessFor("account", "admin")).toBe("allow");
  expect(accessFor("admin", "admin")).toBe("allow");
});

it("acceptsOnlyLocalTestReturnPath", () => {
  for (const path of ["/t/obratnaya-svyaz", "/t/bde1d162-1b7e-465a-8ff9-a85ef4848796"]) {
    expect(testReturnPath(path)).toBe(path);
  }
  for (const path of [undefined, ["/t/demo"], "/t/", "/t/demo/more", "/t/demo?x=1", "/admin/tests"]) {
    expect(testReturnPath(path)).toBeNull();
  }
});

it("usesRoleHomeWhenReturnPathIsInvalid", () => {
  expect(authenticatedHome("admin", undefined)).toBe("/admin/events");
  expect(authenticatedHome("user", "/me")).toBe("/me");
  expect(authenticatedHome("user", "/t/demo")).toBe("/t/demo");
});

it("keeps the previous run marker across sign-in and rejects other query parameters", () => {
  const join = "/t/demo?after=bde1d162-1b7e-465a-8ff9-a85ef4848796";
  expect(authenticatedHome("user", join)).toBe(join);
  expect(testReturnPath(`${join}&after=another`)).toBeNull();
  expect(testReturnPath("/t/demo?after=https://example.invalid")).toBeNull();
});

it("keeps the same safe QR target between sign-in and recovery", () => {
  const join = "/t/demo?after=bde1d162-1b7e-465a-8ff9-a85ef4848796";
  const recovery = new URL(authPagePath("/recover-password", join), "https://webtest.example");
  expect(testReturnPath(recovery.searchParams.get("next") ?? undefined)).toBe(join);
  expect(authPagePath("/login", testReturnPath("https://example.invalid") ?? undefined)).toBe("/login");
});
