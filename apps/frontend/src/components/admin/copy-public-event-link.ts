export async function copyPublicEventLink(
  href: string,
  origin: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined,
) {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(new URL(href, origin).href);
    return true;
  } catch {
    return false;
  }
}
