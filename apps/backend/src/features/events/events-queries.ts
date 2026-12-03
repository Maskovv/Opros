import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import { Prisma } from "@prisma/client";
import { apiError, validate } from "../../common/api-error";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import {
  eventResponse,
  formResponse,
  requireEvent,
  requireOpenRegistration,
  type EventRecord,
  type EventSummary,
} from "./events-data";
import { eventId, eventListInput, eventSlug } from "./events-input";
import { registrationWorkbook } from "./registration-workbook";

export class ListEvents {
  constructor(readonly query: unknown) {}
}

export class GetEvent {
  constructor(readonly id: string) {}
}

export class GetAdminRegistrationForm {
  constructor(readonly id: string) {}
}

export class GetPublicRegistrationForm {
  constructor(readonly slug: string) {}
}

export class ExportRegistrations {
  constructor(readonly id: string) {}
}

@QueryHandler(ListEvents)
export class ListEventsHandler implements IQueryHandler<ListEvents> {
  constructor(private readonly db: PrismaService) {}

  async execute({ query }: ListEvents) {
    const { page, pageSize, search, registrationStatus, sort } = validate(
      eventListInput,
      query,
    );
    const direction = sort === "titleDesc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    const filter = registrationStatus
      ? Prisma.sql`AND registration_status = ${registrationStatus}`
      : Prisma.empty;
    const offset = BigInt(page - 1) * BigInt(pageSize);
    const [result] = await this.db.$queryRaw<
      { items: EventSummary[]; total: bigint }[]
    >`
      WITH filtered AS (
        SELECT id, title COLLATE "und-x-icu" AS title, slug, registration_status FROM events
        WHERE (strpos(lower(title COLLATE "und-x-icu"), lower(${search}::text COLLATE "und-x-icu")) > 0
          OR strpos(slug, lower(${search}::text COLLATE "und-x-icu")) > 0)
        ${filter}
      ),
      page_items AS (
        SELECT * FROM filtered ORDER BY title ${direction}, id ASC LIMIT ${pageSize} OFFSET ${offset}
      )
      SELECT COALESCE(
        (SELECT jsonb_agg(page_items ORDER BY title ${direction}, id ASC) FROM page_items), '[]'::jsonb
      ) AS items, (SELECT count(*) FROM filtered) AS total
    `;

    return {
      items: result.items.map(eventResponse),
      total: Number(result.total),
      page,
      pageSize,
    };
  }
}

async function lookupEvent(db: PrismaService, id: string) {
  if (!eventId.safeParse(id).success) throw apiError(404, "EVENT_NOT_FOUND");
  const [event] = await db.$queryRaw<
    EventRecord[]
  >`SELECT * FROM events WHERE id = ${id}::uuid`;
  return requireEvent(event);
}

@QueryHandler(GetEvent)
export class GetEventHandler implements IQueryHandler<GetEvent> {
  constructor(private readonly db: PrismaService) {}

  async execute({ id }: GetEvent) {
    return eventResponse(await lookupEvent(this.db, id));
  }
}

@QueryHandler(GetAdminRegistrationForm)
export class GetAdminRegistrationFormHandler implements IQueryHandler<GetAdminRegistrationForm> {
  constructor(private readonly db: PrismaService) {}

  async execute({ id }: GetAdminRegistrationForm) {
    return formResponse(await lookupEvent(this.db, id));
  }
}

@QueryHandler(GetPublicRegistrationForm)
export class GetPublicRegistrationFormHandler implements IQueryHandler<GetPublicRegistrationForm> {
  constructor(private readonly db: PrismaService) {}

  async execute({ slug }: GetPublicRegistrationForm) {
    if (!eventSlug.safeParse(slug).success)
      throw apiError(404, "EVENT_NOT_FOUND");
    const [row] = await this.db.$queryRaw<
      EventRecord[]
    >`SELECT * FROM events WHERE slug = ${slug}`;
    const { title, form_fields } = requireOpenRegistration(row);
    return { title, fields: form_fields };
  }
}

@QueryHandler(ExportRegistrations)
export class ExportRegistrationsHandler implements IQueryHandler<ExportRegistrations> {
  constructor(private readonly db: PrismaService) {}

  async execute({ id }: ExportRegistrations) {
    if (!eventId.safeParse(id).success) throw apiError(404, "EVENT_NOT_FOUND");
    const { event, registrations } = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<EventRecord[]>`
        SELECT * FROM events WHERE id = ${id}::uuid FOR SHARE
      `;
      const event = requireEvent(row);
      const registrations = await tx.$queryRaw<
        { respondent_code: string; values: Record<string, string> }[]
      >`
        SELECT respondent_code, "values" FROM event_registrations WHERE event_id = ${id}::uuid
        ORDER BY created_at ASC, id ASC
      `;
      return { event, registrations };
    });

    const columns = new Map([
      ["_respondentCode", "Код респондента"],
      ...event.export_columns.map(({ key, label }): [string, string] => [
        key,
        label,
      ]),
    ]);
    return registrationWorkbook(
      columns,
      registrations.map(({ respondent_code, values }) => ({
        ...values,
        _respondentCode: respondent_code,
      })),
    );
  }
}
