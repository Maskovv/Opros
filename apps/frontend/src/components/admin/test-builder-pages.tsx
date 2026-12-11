"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "../../api/client";
import { testBuilderApi } from "../../api/test-builder";
import { testFlowApi } from "../../api/test-flow";
import { useAuthMocks } from "../../config/auth";
import { DEFAULT_TEST_DURATION_MINUTES } from "../../config/limits";
import { DEMO_TEST_SLUG } from "../../config/test-flow";
import { ADMIN_TESTS_PATH, DEMO_RESULTS_ID, testResultsPath } from "../../config/results";
import { adminText as common } from "../../content/admin-events";
import { testBuilderText as text } from "../../content/test-builder";
import { testFlowText } from "../../content/test-flow";
import { resultsText } from "../../content/results";
import type { TestBuilderApi, TestDraft } from "../../types/test-builder";
import { AdminIcon } from "./admin-icon";
import { BackLink } from "./back-link";
import { ExpandableText } from "./expandable-text";
import { TestBuilderEditor } from "./test-builder-editor";
import { TestQr } from "./test-qr";

const path = ADMIN_TESTS_PATH;
const listKey = ["admin", "tests"] as const;
const detailKey = (id: string) => ["admin", "test", id] as const;
const emptyDraft: TestDraft = { title: "", durationMinutes: DEFAULT_TEST_DURATION_MINUTES, showWordCloud: false, blocks: [] };

export function TestBuilderList() {
  return <TestList api={testBuilderApi} />;
}

function TestList({ api }: { api: TestBuilderApi }) {
  const router = useRouter();
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const tests = useQuery({ queryKey: listKey, queryFn: () => api.list(), retry: false });

  async function create(draft: TestDraft) {
    const saved = await api.create(draft);
    client.setQueryData(detailKey(saved.id), saved);
    void client.invalidateQueries({ queryKey: listKey });
    setCreating(false);
    router.replace(`${path}/${saved.id}`);
    return saved;
  }

  return <section className="admin-surface">
    <header className="admin-heading">
      <h1>{creating ? text.create : text.section}</h1>
      {creating ? <button type="button" className="btn-secondary admin-back-link" onClick={() => setCreating(false)}>
        <AdminIcon name="back" />{text.back}
      </button>
        : <button type="button" className="btn-primary" onClick={() => setCreating(true)}>{text.create}</button>}
    </header>
    {creating ? <TestBuilderEditor initial={emptyDraft} save={create} /> : <>
      {useAuthMocks && <div className="admin-actions test-list-demo">
        <TestQr slug={DEMO_TEST_SLUG} title={testFlowText.demoTitle} api={testFlowApi} />
        <Link className="btn-secondary btn-quiet" href={testResultsPath(DEMO_RESULTS_ID)}>{resultsText.demoLink}</Link>
      </div>}
      {tests.isPending && <p role="status">{common.loading}</p>}
      {tests.isError && <div className="admin-actions">
        <p className="error" role="alert">{common.failure}</p>
        <button type="button" className="btn-secondary" onClick={() => void tests.refetch()}>{common.retry}</button>
      </div>}
      {tests.data && (tests.data.length ? <ul className="test-builder-list" role="list" aria-label={text.section}>
        {tests.data.map((test) => <li key={test.id} className="test-list-result-row" role="listitem">
          <div className="test-list-result-details">
            <ExpandableText text={test.title} />
            <p className="support">{text.minutes(test.durationMinutes)}</p>
          </div>
          <div className="admin-actions">
            <Link className="btn-secondary" href={`${path}/${test.id}`} aria-label={text.openTest(test.title)}>
              {text.openEditor}<AdminIcon name="forward" />
            </Link>
            <Link className="btn-secondary btn-quiet" href={testResultsPath(test.id)}>{resultsText.results}</Link>
          </div>
        </li>)}
      </ul> : <p>{text.empty}</p>)}
    </>}
  </section>;
}

export function TestBuilderDetails({ id }: { id: string }) {
  const pathname = usePathname();
  const params = useParams<{ id?: string }>();
  // Next can retain hidden routes. Unmount the draft when leaving this editor.
  if (params.id !== id || !pathname.startsWith(`${path}/`) || pathname.slice(path.length + 1).includes("/")) return null;

  return <TestDetails id={id} api={testBuilderApi} />;
}

function TestDetails({ id, api }: { id: string; api: TestBuilderApi }) {
  const client = useQueryClient();
  const test = useQuery({ queryKey: detailKey(id), queryFn: () => api.get(id), retry: false, refetchOnWindowFocus: false });
  const missing = test.error instanceof ApiError && test.error.status === 404;
  const saved = test.data;

  async function update(draft: TestDraft) {
    const updated = await api.update(id, draft);
    client.setQueryData(detailKey(id), updated);
    void client.invalidateQueries({ queryKey: listKey });
    return updated;
  }

  return <section className="admin-surface">
    <header className="admin-heading"><h1>{text.edit}</h1><BackLink href={path}>{text.back}</BackLink></header>
    {test.isPending && <p role="status">{common.loading}</p>}
    {test.isError && <div className="admin-actions">
      <p className="error" role="alert">{missing ? text.notFound : common.failure}</p>
      {!missing && <button type="button" className="btn-secondary" onClick={() => void test.refetch()}>{common.retry}</button>}
    </div>}
    {saved && <><div className="admin-actions test-builder-launch-actions">
      <TestQr slug={saved.id} title={saved.title} api={testFlowApi} />
      <Link className="btn-secondary admin-back-link" href={testResultsPath(saved.id)}>{resultsText.results}</Link>
    </div><TestBuilderEditor initial={{
      title: saved.title, durationMinutes: saved.durationMinutes, showWordCloud: saved.showWordCloud, blocks: saved.blocks,
      wordCloud: saved.wordCloud, participationMode: saved.participationMode,
    }} save={update} /></>}
  </section>;
}
