import { expect, it } from "vitest";
import { accessFor, roleHome } from "./route-access";
it("routes each role and keeps denied content closed", () => {
  expect(roleHome("admin")).toBe("/admin/events");
  expect(roleHome("user")).toBe("/me");
  expect(accessFor("admin", "user")).toBe("/me");
  expect(accessFor("account", null)).toBe("/login");
  expect(accessFor("account", "admin")).toBe("allow");
  expect(accessFor("admin", "admin")).toBe("allow");
});
