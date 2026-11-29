"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import type { SessionResponse } from "../../types/auth";

export const sessionKey = ["auth", "session"] as const;

export function useSession(enabled: boolean) {
  return useQuery({
    queryKey: sessionKey,
    enabled,
    retry: false,
    async queryFn() {
      try {
        return await authApi.me();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
  });
}

export async function replaceSession(client: QueryClient, session: SessionResponse | null) {
  await client.cancelQueries({ queryKey: sessionKey });
  client.setQueryData(sessionKey, session);
}

export async function endSession(client: QueryClient, logout: () => Promise<void>) {
  await logout();
  await replaceSession(client, null);
}
