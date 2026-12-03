import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { ApiTags } from "@nestjs/swagger";
import {
  AdminGuard,
  OptionalSessionGuard,
  type SessionRequest,
} from "../../common/guards/session.guard";
import {
  CreateEvent,
  DeleteRegistrationForm,
  RegisterForEvent,
  SaveRegistrationForm,
  UpdateEvent,
} from "./events-commands";
import {
  ExportRegistrations,
  GetAdminRegistrationForm,
  GetEvent,
  GetPublicRegistrationForm,
  ListEvents,
} from "./events-queries";
import { REGISTRATION_WORKBOOK_MIME } from "./registration-workbook";

@ApiTags("events")
@Controller("events")
export class PublicEventsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":slug/registration-form")
  @Header("Cache-Control", "no-store")
  getRegistrationForm(@Param("slug") slug: string) {
    return this.queries.execute(new GetPublicRegistrationForm(slug));
  }

  @Post(":slug/registrations")
  @Header("Cache-Control", "no-store")
  @UseGuards(OptionalSessionGuard)
  register(
    @Param("slug") slug: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    return this.commands.execute(
      new RegisterForEvent(slug, body, request.user?.id),
    );
  }
}

@ApiTags("admin-events")
@Controller("admin/events")
@UseGuards(AdminGuard)
export class AdminEventsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: unknown) {
    return this.queries.execute(new ListEvents(query));
  }

  @Post()
  @Header("Cache-Control", "no-store")
  create(@Body() body: unknown) {
    return this.commands.execute(new CreateEvent(body));
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  get(@Param("id") id: string) {
    return this.queries.execute(new GetEvent(id));
  }

  @Patch(":id")
  @Header("Cache-Control", "no-store")
  update(@Param("id") id: string, @Body() body: unknown) {
    return this.commands.execute(new UpdateEvent(id, body));
  }

  @Get(":id/form")
  @Header("Cache-Control", "no-store")
  getForm(@Param("id") id: string) {
    return this.queries.execute(new GetAdminRegistrationForm(id));
  }

  @Put(":id/form")
  @Header("Cache-Control", "no-store")
  saveForm(@Param("id") id: string, @Body() body: unknown) {
    return this.commands.execute(new SaveRegistrationForm(id, body));
  }

  @Delete(":id/form")
  @Header("Cache-Control", "no-store")
  deleteForm(@Param("id") id: string, @Query() query: unknown) {
    return this.commands.execute(new DeleteRegistrationForm(id, query));
  }

  @Get(":id/registrations/export")
  @Header("Cache-Control", "no-store")
  async export(@Param("id") id: string) {
    const data = await this.queries.execute<ExportRegistrations, Buffer>(
      new ExportRegistrations(id),
    );
    return new StreamableFile(data, {
      type: REGISTRATION_WORKBOOK_MIME,
      disposition: 'attachment; filename="registrations.xlsx"',
    });
  }
}
