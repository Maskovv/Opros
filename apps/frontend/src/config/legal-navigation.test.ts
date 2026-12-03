import { expect, test } from "vitest";
import { legalDocumentPath, legalReturnPath } from "./legal-navigation";

test("returns to an event preview or approved test path", () => {
  const preview = "/e/vstrecha?preview=events";
  const { searchParams } = new URL(legalDocumentPath("/privacy", preview), "http://localhost");
  expect(legalReturnPath(searchParams.get("from") ?? undefined)).toBe(preview);
  const entry = "/t/demo?after=bde1d162-1b7e-465a-8ff9-a85ef4848796";
  const register = `/register?${new URLSearchParams({ next: entry })}`;
  expect(legalReturnPath(register)).toBe(register);
});

test("falls back to the home page for untrusted return destinations", () => {
  for (const value of ["//example.invalid", "/e/event?redirect=//example.invalid", "/register?next=//example.invalid", ["/e/demo"]]) {
    expect(legalReturnPath(value)).toBe("/");
  }
});
