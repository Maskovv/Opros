import { expect, test } from "vitest";
import { isTestLaunchPath, testLaunchPath } from "./test-launch";

test("uses a dedicated launch route without hiding other admin screens", () => {
  expect(testLaunchPath("test-id")).toBe("/admin/tests/test-id/launch");
  expect(testLaunchPath("A/B")).toBe("/admin/tests/A%2FB/launch");
  expect(isTestLaunchPath("/admin/tests/test-id/launch")).toBe(true);
  expect(isTestLaunchPath("/admin/tests/test-id/launch/unexpected")).toBe(false);
  expect(isTestLaunchPath("/admin/tests/test-id/results")).toBe(false);
  expect(isTestLaunchPath("/admin/tests/test-id")).toBe(false);
});
