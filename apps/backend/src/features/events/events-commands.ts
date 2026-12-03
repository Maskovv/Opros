import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";
import { Prisma } from "@prisma/client";
import { apiError, validate } from "../../common/api-error";
import { config } from "../../config/app.config";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import {
  eventResponse,
  formResponse,
  registrationRespondentCode,
  requireEvent,
  requireOpenRegistration,
  slugConflict,
  type EventRecord,
} from "./events-data";
import {
  createEventInput,
  deleteFormInput,
  eventId,
  eventSlug,
  registrationInput,
  registrationValues,
  saveFormInput,
  updateEventInput,
} from "./events-input";

export class CreateEvent {
  constructor(readonly body: unknown) {}
}

export class UpdateEvent {
  constructor(
    readonly id: string,
    readonly body: unknown,
  ) {}
}

export class SaveRegistrationForm {
  constructor(
    readonly id: string,
    readonly body: unknown,
  ) {}
}

export class DeleteRegistrationForm {
  constructor(
    readonly id: string,
    readonly query: unknown,
  ) {}
}

export class RegisterForEvent {
  constructor(
    readonly slug: string,
    readonly body: unknown,
    readonly accountId?: string,
  ) {}
}

@CommandHandler(CreateEvent)
export class CreateEventHandler implements ICommandHandler<CreateEvent> {
  constructor(private readonly db: PrismaService) {}

  async execute({ body }: CreateEvent) {
    const { title, slug } = validate(createEventInput, body);
    const [event] = await this.db.$queryRaw<EventRecord[]>`
      INSERT INTO events (title, slug) VALUES (${title}, ${slug})
      ON CONFLICT (slug) DO NOTHING RETURNING *
    `;
    if (!event) throw slugConflict();
    return eventResponse(event);
  }
}

@CommandHandler(UpdateEvent)
export class UpdateEventHandler implements ICommandHandler<UpdateEvent> {
  constructor(private readonly db: PrismaService) {}

  async execute({ id, body }: UpdateEvent) {
    validate(eventId, id);
    const changes = validate(updateEventInput, body);
    try {
      return await this.db.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<EventRecord[]>`
          SELECT * FROM events WHERE id = ${id}::uuid FOR UPDATE
        `;
        const current = requireEvent(row);
        const registrationStatus =
          changes.registrationStatus ?? current.registration_status;
        if (registrationStatus === "open" && current.form_fields.length === 0) {
          throw apiError(409, "FORM_REQUIRED");
        }
        const [event] = await tx.$queryRaw<EventRecord[]>`
          UPDATE events SET
            title = ${changes.title ?? current.title},
            slug = ${changes.slug ?? current.slug},
            registration_status = ${registrationStatus}
          WHERE id = ${id}::uuid RETURNING *
        `;
        return eventResponse(event);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        const adapter = error.meta?.driverAdapterError as
          { cause?: { kind?: string } } | undefined;
        if (
          error.code === "P2002" ||
          (error.code === "P2010" &&
            adapter?.cause?.kind === "UniqueConstraintViolation")
        ) {
          throw slugConflict();
        }
      }
      throw error;
    }
  }
}

@CommandHandler(SaveRegistrationForm)
export class SaveRegistrationFormHandler implements ICommandHandler<SaveRegistrationForm> {
  constructor(private readonly db: PrismaService) {}

  async execute({ id, body }: SaveRegistrationForm) {
    validate(eventId, id);
    const { version, fields } = validate(saveFormInput, body);
    return this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<EventRecord[]>`
        SELECT * FROM events WHERE id = ${id}::uuid FOR UPDATE
      `;
      const current = requireEvent(row);
      if (current.form_version !== version)
        throw apiError(409, "FORM_VERSION_CONFLICT");
      const columns = new Map(
        current.export_columns.map(({ key, label }) => [key, label]),
      );
      for (const { key, label } of fields) columns.set(key, label);
      const updatedColumns = Array.from(columns, ([key, label]) => ({
        key,
        label,
      }));
      const [event] = await tx.$queryRaw<EventRecord[]>`
        UPDATE events SET
          form_version = gen_random_uuid(),
          form_fields = ${JSON.stringify(fields)}::jsonb,
          export_columns = ${JSON.stringify(updatedColumns)}::jsonb,
          registration_status = ${fields.length ? current.registration_status : "closed"}
        WHERE id = ${id}::uuid RETURNING *
      `;
      return formResponse(event);
    });
  }
}

@CommandHandler(DeleteRegistrationForm)
export class DeleteRegistrationFormHandler implements ICommandHandler<DeleteRegistrationForm> {
  constructor(private readonly db: PrismaService) {}

  async execute({ id, query }: DeleteRegistrationForm) {
    validate(eventId, id);
    const { version } = validate(deleteFormInput, query);
    return this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<EventRecord[]>`
        SELECT * FROM events WHERE id = ${id}::uuid FOR UPDATE
      `;
      const current = requireEvent(row);
      if (current.form_version !== version)
        throw apiError(409, "FORM_VERSION_CONFLICT");
      const [event] = await tx.$queryRaw<EventRecord[]>`
        UPDATE events SET form_fields = '[]', registration_status = 'closed', form_version = gen_random_uuid()
        WHERE id = ${id}::uuid RETURNING *
      `;
      return formResponse(event);
    });
  }
}

@CommandHandler(RegisterForEvent)
export class RegisterForEventHandler implements ICommandHandler<RegisterForEvent> {
  constructor(private readonly db: PrismaService) {}

  async execute({ slug, body, accountId }: RegisterForEvent) {
    if (!eventSlug.safeParse(slug).success)
      throw apiError(404, "EVENT_NOT_FOUND");
    return this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<EventRecord[]>`
        SELECT * FROM events WHERE slug = ${slug} FOR SHARE
      `;
      const event = requireOpenRegistration(row);
      const { values, consentVersion } = validate(registrationInput, body);
      if (
        !config.consent.version ||
        consentVersion !== config.consent.version
      ) {
        throw apiError(400, "CONSENT_VERSION_INVALID", {
          consentVersion: "INVALID",
        });
      }
      const result = registrationValues(event.form_fields, values);
      if ("fields" in result)
        throw apiError(400, "VALIDATION_ERROR", result.fields);
      const code = await registrationRespondentCode(tx, accountId);
      await tx.$executeRaw`
        INSERT INTO event_registrations (event_id, account_id, respondent_code, "values", form_fields, consent_version)
        VALUES (
          ${event.id}::uuid, ${accountId ?? null}::uuid, ${code}, ${JSON.stringify(result.values)}::jsonb,
          ${JSON.stringify(event.form_fields)}::jsonb, ${consentVersion}
        )
      `;
      return { registered: true as const };
    });
  }
}
