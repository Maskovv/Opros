import { z, type ZodType } from "zod";
import { useAuthMocks } from "../config/auth";
import { createMockAdminEvents } from "../mocks/admin-events";
import { adminEventFormSchema, adminEventListQuerySchema, adminEventListSchema, adminEventSchema, createAdminEventSchema, saveAdminEventFormSchema, updateAdminEventSchema } from "../schemas/admin-events";
import type { AdminEvent, AdminEventForm, AdminEventList, AdminEventListQuery, CreateAdminEvent, SaveAdminEventForm, UpdateAdminEvent } from "../types/admin-events";
import { ApiError, readResponse, request } from "./client";
import { adminQueryString, jsonRequest, parseBody } from "./admin-request";

export const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export interface AdminEventsApi {
  list(query: AdminEventListQuery): Promise<AdminEventList>;
  create(input: CreateAdminEvent): Promise<AdminEvent>;
  get(id: string): Promise<AdminEvent>;
  update(id: string, input: UpdateAdminEvent): Promise<AdminEvent>;
  getForm(id: string): Promise<AdminEventForm>;
  saveForm(id: string, input: SaveAdminEventForm): Promise<AdminEventForm>;
  deleteForm(id: string, version: string): Promise<AdminEventForm>;
  exportRegistrations(id: string): Promise<Blob>;
}

const base = "/api/admin/events";
const eventIdSchema = z.uuid();
const eventPath = (id: string) => `${base}/${parseBody(eventIdSchema, id)}`;

export function createAdminEventsApi(fetcher: typeof fetch = (...args) => fetch(...args)): AdminEventsApi {
  async function read<T>(path: string, options: RequestInit, status: number, schema: ZodType<T>) {
    return readResponse(await request(fetcher, path, options), status, schema);
  }
  return {
    list: (query) => read(base + adminQueryString(parseBody(adminEventListQuerySchema, query)), { method: "GET" }, 200, adminEventListSchema),
    create: (input) => read(base, jsonRequest("POST", parseBody(createAdminEventSchema, input)), 201, adminEventSchema),
    get: (id) => read(eventPath(id), { method: "GET" }, 200, adminEventSchema),
    update: (id, input) => read(eventPath(id), jsonRequest("PATCH", parseBody(updateAdminEventSchema, input)), 200, adminEventSchema),
    getForm: (id) => read(`${eventPath(id)}/form`, { method: "GET" }, 200, adminEventFormSchema),
    saveForm: (id, input) => read(`${eventPath(id)}/form`, jsonRequest("PUT", parseBody(saveAdminEventFormSchema, input)), 200, adminEventFormSchema),
    deleteForm: (id, version) => read(`${eventPath(id)}/form${adminQueryString({ version })}`, { method: "DELETE" }, 200, adminEventFormSchema),
    async exportRegistrations(id) {
      const response = await request(fetcher, `${eventPath(id)}/registrations/export`, { method: "GET" });
      if (response.status !== 200 || response.headers.get("content-type")?.split(";")[0].trim() !== XLSX_CONTENT_TYPE) {
        throw new ApiError("INVALID_RESPONSE");
      }
      return response.blob();
    },
  };
}

export const adminEventsApi = useAuthMocks ? createMockAdminEvents() : createAdminEventsApi();
