import { Module } from "@nestjs/common";
import {
  CreateEventHandler,
  DeleteRegistrationFormHandler,
  RegisterForEventHandler,
  SaveRegistrationFormHandler,
  UpdateEventHandler,
} from "./events-commands";
import {
  ExportRegistrationsHandler,
  GetAdminRegistrationFormHandler,
  GetEventHandler,
  GetPublicRegistrationFormHandler,
  ListEventsHandler,
} from "./events-queries";
import {
  AdminEventsController,
  PublicEventsController,
} from "./events.controller";

const commandHandlers = [
  CreateEventHandler,
  UpdateEventHandler,
  SaveRegistrationFormHandler,
  DeleteRegistrationFormHandler,
  RegisterForEventHandler,
];
const queryHandlers = [
  ListEventsHandler,
  GetEventHandler,
  GetAdminRegistrationFormHandler,
  GetPublicRegistrationFormHandler,
  ExportRegistrationsHandler,
];

@Module({
  controllers: [AdminEventsController, PublicEventsController],
  providers: [...commandHandlers, ...queryHandlers],
})
export class EventsModule {}
