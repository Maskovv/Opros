import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { apiError } from "../../common/api-error";
import type { FormField, RegistrationStatus } from "./events-input";

type ExportColumn = Pick<FormField, "key" | "label">;

export type EventRecord = {
  id: string;
  title: string;
  slug: string;
  registration_status: RegistrationStatus;
  form_version: string;
  form_fields: FormField[];
  export_columns: ExportColumn[];
};

export type EventSummary = Pick<
  EventRecord,
  "id" | "title" | "slug" | "registration_status"
>;

export function eventResponse({
  id,
  title,
  slug,
  registration_status,
}: EventSummary) {
  return { id, title, slug, registrationStatus: registration_status };
}

export function formResponse({ form_version, form_fields }: EventRecord) {
  return { version: form_version, fields: form_fields };
}

export function requireEvent(event: EventRecord | undefined): EventRecord {
  if (!event) throw apiError(404, "EVENT_NOT_FOUND");
  return event;
}

export function requireOpenRegistration(
  event: EventRecord | undefined,
): EventRecord {
  const found = requireEvent(event);
  if (found.registration_status !== "open")
    throw apiError(409, "REGISTRATION_CLOSED");
  return found;
}

export function slugConflict() {
  return apiError(409, "SLUG_ALREADY_EXISTS", { slug: "ALREADY_EXISTS" });
}

const codeAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export async function registrationRespondentCode(
  db: Prisma.TransactionClient,
  accountId?: string,
) {
  if (accountId) {
    const [existing] = await db.$queryRaw<{ code: string }[]>`
      SELECT code FROM respondent_identity WHERE account_id = ${accountId}::uuid
    `;
    if (existing) return existing.code;
  }

  for (;;) {
    const code =
      "R-" +
      Array.from(
        { length: 6 },
        () => codeAlphabet[randomInt(codeAlphabet.length)],
      ).join("");
    const [created] = await db.$queryRaw<{ code: string }[]>`
      INSERT INTO respondent_identity (code, account_id) VALUES (${code}, ${accountId ?? null}::uuid)
      ON CONFLICT DO NOTHING RETURNING code
    `;
    if (created) return created.code;

    if (accountId) {
      const [existing] = await db.$queryRaw<{ code: string }[]>`
        SELECT code FROM respondent_identity WHERE account_id = ${accountId}::uuid
      `;
      if (existing) return existing.code;
    }
  }
}
