import { expect, it, vi } from "vitest";
import { copyPublicEventLink } from "./copy-public-event-link";

const origin = "https://events.example";
const href = "/e/city-workshop";

it("copies the public link as an absolute URL", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);

  await expect(copyPublicEventLink(href, origin, { writeText })).resolves.toBe(true);
  expect(writeText).toHaveBeenCalledExactlyOnceWith("https://events.example/e/city-workshop");
});

it("reports failure when the browser declines the clipboard write", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>()
    .mockRejectedValue(new DOMException("Clipboard blocked", "NotAllowedError"));

  await expect(copyPublicEventLink(href, origin, { writeText })).resolves.toBe(false);
  expect(writeText).toHaveBeenCalledOnce();
});

it("reports failure when the Clipboard API is unavailable", async () => {
  await expect(copyPublicEventLink(href, origin, undefined)).resolves.toBe(false);
});
