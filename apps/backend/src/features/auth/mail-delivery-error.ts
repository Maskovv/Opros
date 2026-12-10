const smtpErrorCodes = new Set([
  "EAUTH",
  "ECONNECTION",
  "ECONNREFUSED",
  "ECONNRESET",
  "EDNS",
  "EENVELOPE",
  "EMESSAGE",
  "ESOCKET",
  "ETIMEDOUT",
  "ETLS",
]);

export function mailDeliveryError(error: unknown) {
  if (typeof error !== "object" || error === null) return "code=UNKNOWN";
  const { code, responseCode } = error as Record<string, unknown>;
  const safeCode =
    typeof code === "string" && smtpErrorCodes.has(code) ? code : "UNKNOWN";
  const smtpStatus =
    typeof responseCode === "number" &&
    Number.isInteger(responseCode) &&
    responseCode >= 400 &&
    responseCode <= 599
      ? ` smtpStatus=${responseCode}`
      : "";
  return `code=${safeCode}${smtpStatus}`;
}
