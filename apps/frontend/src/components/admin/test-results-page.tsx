"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { testFlowApi } from "../../api/test-flow";
import { ADMIN_TESTS_PATH, CHARTS_BY_QUESTION_TYPE, testResultsQueryKey } from "../../config/results";
import { RESPONDENT_SEARCH_PATH } from "../../config/test-flow";
import { resultsText as text } from "../../content/results";
import type { ChartKind, FinishedResults } from "../../types/results";
import type { GuestOpenAnswersQuery, TestFlowApi } from "../../types/test-flow";
import { ResultChart } from "../charts/result-chart";
import { ResultsPresentation } from "../charts/results-presentation";
import { BackLink } from "./back-link";

export function TestResultsPage({ id }: { id: string }) {
  const pathname = usePathname();
  const params = useParams<{ id?: string }>();
  if (params.id !== id || !pathname.endsWith("/results")) return null;
  return <ResultsLoader id={id} api={testFlowApi} />;
}

function ResultsShell({ title = text.results, children }: { title?: string; children: React.ReactNode }) {
  return <section className="admin-surface admin-results">
    <header className="admin-heading"><h1>{title}</h1><BackLink href={ADMIN_TESTS_PATH}>{text.back}</BackLink></header>
    {children}
  </section>;
}

function ResultsLoader({ id, api }: { id: string; api: TestFlowApi }) {
  const query = useQuery({ queryKey: testResultsQueryKey(id), queryFn: () => api.getResults(id), retry: false,
    refetchInterval: ({ state }) => state.data?.status === "running" || state.data?.status === "finishing" ? 1000 : false });
  const result = query.data;
  const deadline = result?.status === "running" || result?.status === "finishing" ? result.deadlineMs : null;
  const refetch = query.refetch;
  useEffect(() => {
    if (deadline === null) return;
    const timeout = window.setTimeout(() => { void refetch(); }, Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [deadline, refetch]);

  return <ResultsShell title={result?.title}>
    {query.isPending ? <p role="status">{text.loading}</p>
      : query.isError ? <div className="admin-actions">
        <p role="alert" className="error">{text.error}</p>
        <button type="button" className="btn-secondary" onClick={() => void refetch()}>{text.retry}</button>
      </div>
      : !result ? <p>{text.missing}</p>
      : result.status === "not_started" ? <p>{text.notStarted}</p>
      : result.status === "running" ? <p role="status">{text.waiting}</p>
      : result.status === "finishing" ? <p role="status">{text.finishing}</p>
      : <ResultsContent api={api} data={result} refreshing={query.isFetching} refresh={() => void refetch()} />}
  </ResultsShell>;
}

type Selection = { questionId: string; kind?: ChartKind };

function ResultsContent({ api, data, refreshing, refresh }: {
  api: TestFlowApi; data: FinishedResults; refreshing: boolean; refresh: () => void;
}) {
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const slides = data.blocks.map(({ id, questions }, index) => {
    const selection = selections[id];
    const question = questions.find((item) => item.id === selection?.questionId)
      ?? (data.submitted === 0 ? questions.find((item) => item.type === "multiple_choice") : undefined)
      ?? questions.find((item) => item.type !== "open") ?? questions[0];
    const charts = CHARTS_BY_QUESTION_TYPE[question.type];
    const kind = charts.find((choice) => choice === selection?.kind) ?? charts[0];
    return { id, question, label: text.block(index + 1), kind, questions, charts };
  });
  const visibleSlides = data.submitted === 0
    ? slides.filter(({ questions }) => questions.some(({ type }) => type === "multiple_choice"))
    : slides;

  function select(id: string, value: Selection) {
    setSelections((current) => ({ ...current, [id]: value }));
  }

  const { codes } = data;
  return <>
    {data.demo && <p className="support">{text.demoNotice}</p>}
    <div className="results-summary">
      <p>{text.submissions(data.submitted)}</p>
      <div className="admin-actions results-actions">
        <ResultsPresentation title={data.title} words={data.showWordCloud ? data.words : undefined}
          slides={slides.map(({ id, label, question, kind }) => ({ id, label, question, kind }))} />
        {!data.demo && <button type="button" className="btn-secondary" onClick={refresh} disabled={refreshing}>{text.refresh}</button>}
      </div>
    </div>
    {data.submitted === 0 && <p>{text.empty}</p>}
    {visibleSlides.map(({ id, label, question, kind, questions, charts }) =>
      <section className="result-block" key={id} aria-label={label}>
        <h2>{label}</h2>
        {(questions.length > 1 || charts.length > 1) && <div className="result-filters admin-filters">
          {questions.length > 1 && <label>{text.question}
            <select value={question.id} onChange={(event) => select(id, { questionId: event.target.value })}>
              {questions.map((item) => <option value={item.id} key={item.id}>{item.text}</option>)}
            </select>
          </label>}
          {charts.length > 1 && <label>{text.chart}
            <select value={kind}
              onChange={(event) => {
                const next = charts.find((choice) => choice === event.target.value);
                if (next) select(id, { questionId: question.id, kind: next });
              }}>
              {charts.map((choice) => <option value={choice} key={choice}>
                {text.charts[choice]}
              </option>)}
            </select>
          </label>}
        </div>}
        <ResultChart key={question.id} question={question} kind={kind} />
        {data.participationMode === "guest" && data.runId && question.type === "open" &&
          <GuestOpenAnswersPanel key={`${data.runId}/${id}/${question.id}`} api={api}
            target={{ id: data.id, runId: data.runId, blockId: id, questionId: question.id }} />}
      </section>)}
    {data.participationMode !== "guest" && codes.length > 0 && <section className="result-block" aria-label={text.respondents}>
      <h2>{text.respondents}</h2>
      <div className="admin-actions"><Link href={`${RESPONDENT_SEARCH_PATH}?${new URLSearchParams({ fromTest: data.id })}`}
        className="btn-secondary btn-quiet">{text.find}</Link></div>
      <div className="results-table-scroll">
        <table className="results-table">
          <thead><tr><th scope="col">{text.code}</th></tr></thead>
          <tbody>{codes.map((code) => <tr key={code}><td>{code}</td></tr>)}</tbody>
        </table>
      </div>
    </section>}
  </>;
}

function GuestOpenAnswersPanel({ api, target }: {
  api: TestFlowApi; target: Omit<GuestOpenAnswersQuery, "page">;
}) {
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const panelId = useId();
  const query = useQuery({
    queryKey: ["guest-open-answers", target, page],
    queryFn: () => api.getGuestOpenAnswers({ ...target, page }),
    enabled: expanded, retry: false, gcTime: 0,
  });
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize)) : 1;
  return <div className="guest-open-answers">
    <button type="button" className="btn-secondary" aria-expanded={expanded} aria-controls={panelId}
      onClick={() => setExpanded(!expanded)}>{expanded ? text.hideOpenAnswers : text.showOpenAnswers}</button>
    <section id={panelId} aria-label={text.openAnswers} hidden={!expanded}>
      {expanded && (query.isPending ? <p role="status">{text.openAnswersLoading}</p>
        : query.isError ? <div className="admin-actions">
          <p role="alert" className="error">{text.openAnswersError}</p>
          <button type="button" className="btn-secondary" onClick={() => void query.refetch()}>{text.retry}</button>
        </div> : query.data.items.length === 0 ? <p>{text.empty}</p> : <>
          <ul className="guest-open-answers-list">
            {query.data.items.map(({ text: answer }, index) => <li key={index}>{answer}</li>)}
          </ul>
          {pages > 1 && <div className="admin-actions">
            <button type="button" className="btn-secondary" disabled={page <= 1}
              onClick={() => setPage(page - 1)}>{text.previous}</button>
            <span>{text.openAnswersPage(page, pages)}</span>
            <button type="button" className="btn-secondary" disabled={page >= pages}
              onClick={() => setPage(page + 1)}>{text.next}</button>
          </div>}
        </>)}
    </section>
  </div>;
}
