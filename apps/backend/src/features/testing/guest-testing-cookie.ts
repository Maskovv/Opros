export function guestToken(header?: string) {
  const entries = header
    ?.split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("webtest_guest="));
  if (entries?.length !== 1) return undefined;
  const token = entries[0].slice("webtest_guest=".length);
  return /^[\w-]{43}$/u.test(token) ? token : undefined;
}

export function guestCookie(
  runId: string,
  token: string,
  expiresAt: number,
  secure: boolean,
) {
  return `webtest_guest=${token}; Path=/api/tests/guest/runs/${runId}; Expires=${new Date(expiresAt).toUTCString()}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
