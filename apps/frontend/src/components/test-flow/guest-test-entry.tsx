"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { ApiError } from "../../api/client";
import { testFlowText as text } from "../../content/test-flow";
import type { TestFlowApi, TestRun } from "../../types/test-flow";

export function GuestTestEntry({ slug, after, api, renderAttempt }: {
  slug: string; after?: string; api: TestFlowApi;
  renderAttempt(run: TestRun, nickname: string): ReactNode;
}) {
  const [nickname, setNickname] = useState("");
  const join = useMutation({ mutationFn: (id: string) => api.beginGuestAttempt(id) });
  const run = useQuery({ queryKey: ["guest-run", slug, after], queryFn: () => api.getGuestRun(slug, after),
    refetchInterval: 1000, refetchOnWindowFocus: "always", enabled: !join.data, retry: false });
  const activeRunId = run.data?.status === "active" ? run.data.runId : undefined;
  const joinActive = useEffectEvent((id: string) => join.mutate(id));
  useEffect(() => {
    if (!activeRunId || !join.isIdle) return;
    const timer = window.setTimeout(() => joinActive(activeRunId), 0);
    return () => window.clearTimeout(timer);
  }, [activeRunId, join.isIdle]);

  if (join.data?.status === "ready") return renderAttempt(join.data.run, nickname);
  if (join.data?.status === "submitted") return <section className="panel test-flow-panel">
    <h1>{text.thanks}</h1>
  </section>;
  if (run.data?.status === "closed" || run.data?.status === "finishing"
    || (join.error instanceof ApiError && join.error.code === "TEST_CLOSED")) {
    return <section className="panel test-flow-panel"><h1>{text.title}</h1><p role="status">{text.closed}</p></section>;
  }
  return <section className="panel test-flow-panel test-waiting-panel">
    <h1>{text.waitingTitle}</h1>
    <p role="status">{text.guestWaiting}</p>
    <label className="field">{text.guestNickname}
      <select value={nickname} onChange={(event) => setNickname(event.target.value)}>
        <option value="">{text.guestNoNickname}</option>
        {text.guestNicknames.map((name) => <option key={name}>{name}</option>)}
      </select>
    </label>
    {(run.isError || join.isError) && <>
      <p className="error" role="alert">{text.joinFailure}</p>
      <button type="button" className="btn-secondary" onClick={() => {
        join.reset();
        void run.refetch();
      }}>{text.retry}</button>
    </>}
  </section>;
}
