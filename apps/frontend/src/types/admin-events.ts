import type { z } from "zod";
import type {
  adminEventFormSchema, adminEventListQuerySchema, adminEventListSchema, adminEventSchema,
  createAdminEventSchema, saveAdminEventFormSchema, updateAdminEventSchema,
} from "../schemas/admin-events";

export type AdminEvent = z.infer<typeof adminEventSchema>;
export type AdminEventForm = z.infer<typeof adminEventFormSchema>;
export type AdminEventList = z.infer<typeof adminEventListSchema>;
export type AdminEventListQuery = z.infer<typeof adminEventListQuerySchema>;
export type CreateAdminEvent = z.infer<typeof createAdminEventSchema>;
export type SaveAdminEventForm = z.infer<typeof saveAdminEventFormSchema>;
export type UpdateAdminEvent = z.infer<typeof updateAdminEventSchema>;
