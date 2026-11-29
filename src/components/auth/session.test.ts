import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { replaceSession, endSession, sessionKey } from "./session";
const session = { user: { id: "account", role: "user" as const } };
it("keeps a slow check from overwriting a newly established session", async () => {
  const client = new QueryClient();
  let finish!: (value: null) => void;
  const query = client.fetchQuery({ queryKey: sessionKey, queryFn: () => new Promise<null>((resolve) => { finish = resolve; }) });
  void query.catch(() => undefined);
  await replaceSession(client, session);
  finish(null);
  expect(client.getQueryData(sessionKey)).toEqual(session);
});
it("keeps a session on failed logout and clears it on success", async () => {
  const client = new QueryClient();
  await replaceSession(client, session);
  await expect(endSession(client, vi.fn().mockRejectedValue(new Error()))).rejects.toThrow();
  expect(client.getQueryData(sessionKey)).toEqual(session);
  await endSession(client, vi.fn().mockResolvedValue(undefined));
  expect(client.getQueryData(sessionKey)).toBeNull();
});
