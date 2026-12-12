"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useState, type FormEvent } from "react";
import { testFlowApi } from "../../api/test-flow";
import { RESPONDENT_SEARCH_PATH } from "../../config/test-flow";
import { testResultsPath } from "../../config/results";
import { testFlowText as text } from "../../content/test-flow";
import { resultsText } from "../../content/results";
import { isRespondentCode } from "../../lib/respondent-code";
import type { Question } from "../../types/questions";
import type { RespondentProfile, RespondentResult, TestAnswer, TestFlowApi } from "../../types/test-flow";
import { BackLink } from "./back-link";

export function RespondentSearch({ fromTest }: { fromTest?: string }) {
  const pathname = usePathname();
  if (pathname !== RESPONDENT_SEARCH_PATH) return null;
  return <section className="admin-surface">
    {fromTest && <BackLink href={testResultsPath(fromTest)}>{resultsText.backToResults}</BackLink>}
    <h1>{text.respondents}</h1>
    <SearchForm api={testFlowApi} />
  </section>;
}

function SearchForm({ api }: { api: TestFlowApi }) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<RespondentResult | RespondentProfile | null>(null);
  const [status, setStatus] = useState<"idle" | "pending" | "invalid" | "empty" | "error">("idle");
  const recent = useQuery({
    queryKey: ["admin", "recent-respondents"],
    queryFn: () => api.listRecentRespondentCodes(),
    retry: false,
    refetchOnMount: "always",
  });

  function selectCode(code: string) {
    setInput(code);
    setResult(null);
    setStatus("idle");
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (status === "pending") return;
    setResult(null);
    const code = input.trim().toUpperCase();
    if (!isRespondentCode(code)) {
      setStatus("invalid");
      return;
    }
    setStatus("pending");
    try {
      const found = await api.findRespondent(code);
      setResult(found);
      setStatus(found ? "idle" : "empty");
    } catch {
      setStatus("error");
    }
  }

  return <>
    <form className="form respondent-form" method="post" aria-label={text.respondents} onSubmit={(event) => void search(event)}>
      <label className="field">{text.codeLabel}
        <input type="text" value={input} onChange={(event) => selectCode(event.target.value)}
        disabled={status === "pending"} autoComplete="off" spellCheck={false}
        aria-invalid={status === "invalid"} aria-describedby={status === "invalid" ? "respondent-code-error" : undefined} />
      </label>
      <button type="submit" className="btn-primary" disabled={status === "pending"}>
        {status === "pending" ? text.searching : text.search}
      </button>
    </form>
    {status === "invalid" && <p id="respondent-code-error" className="error" role="alert">{text.invalidCode}</p>}
    {status === "error" && <p className="error" role="alert">{text.searchFailure}</p>}
    {status === "empty" && <p role="status">{text.notFound}</p>}
    {result && ("registrations" in result ? <RespondentDetails key={result.code} result={result} />
      : <RespondentAnswers result={result} />)}
    <section className="admin-editor" aria-labelledby="recent-respondents">
      <h2 id="recent-respondents">{text.showAnswers}</h2>
      {recent.isFetching && <p role="status">{text.searching}</p>}
      {recent.isError && <p role="alert" className="error">{text.searchFailure}</p>}
      {!recent.isFetching && !recent.isError && recent.data && (recent.data.length ? <ul className="respondent-codes">
        {recent.data.map(({ code, testTitle, runId }, index) => <li key={`${code}-${runId ?? index}`}>
          <span>{testTitle}</span>
          <button type="button" className="btn-secondary" disabled={status === "pending"}
            onClick={() => selectCode(code)}>{code}</button>
        </li>)}
      </ul> : <p>{text.noResponses}</p>)}
    </section>
  </>;
}

function RespondentDetails({ result }: { result: RespondentProfile }) {
  return <div className="respondent-profile">
    {result.registrations.length > 0 && <section className="respondent-profile-section">
      <h2>{text.registrationDetails}</h2>
      {result.registrations.map(({ eventTitle, fields }, index) => <section key={index} className="respondent-block">
        <h3>{eventTitle}</h3>
        <dl>{fields.map(({ label, value, visibility }, fieldIndex) => <div key={fieldIndex}>
          <dt>{label}</dt>
          <dd>{visibility && value ? <MaskedField label={label} value={value} /> : value}</dd>
        </div>)}</dl>
      </section>)}
    </section>}
    {result.tests.length > 0 && <section className="respondent-profile-section">
      <h2>{text.completedTests}</h2>
      {result.tests.map((test, index) => <RespondentAnswers key={index} result={test} />)}
    </section>}
  </div>;
}

function MaskedField({ label, value }: { label: string; value: string }) {
  const [shown, setShown] = useState(false);
  return <div className="admin-actions respondent-contact">
    <span>{shown ? value : "••••••"}</span>
    <button type="button" className="btn-secondary btn-quiet" aria-label={`${shown ? text.hide : text.reveal} — ${label}`}
      aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? text.hide : text.reveal}</button>
  </div>;
}

function RespondentAnswers({ result }: { result: Omit<RespondentResult, "code"> }) {
  return <section className="respondent-answers">
    <h3>{result.test.title}</h3>
    {result.test.blocks.map((block, index) => <section key={block.id} className="respondent-block">
      <h4>{text.block(index + 1, result.test.blocks.length)}</h4>
      <dl>{block.questions.map((question) => {
        const answer = result.answers.find((item) => item.blockId === block.id && item.questionId === question.id);
        return <div key={question.id}><dt>{question.text}</dt><dd>{answer ? formatAnswer(answer, question) : text.noAnswer}</dd></div>;
      })}</dl>
    </section>)}
  </section>;
}

function formatAnswer(answer: TestAnswer, question: Question) {
  if (answer.type === "single_choice") {
    return (question.type === "single_choice" && question.options.find(({ id }) => id === answer.value)?.label) || text.noAnswer;
  }
  if (answer.type === "multiple_choice") {
    return (question.type === "multiple_choice" && question.options.filter(({ id }) => answer.value.includes(id))
      .map(({ label }) => label).join(" · ")) || text.noAnswer;
  }
  if (answer.type !== "yes_no") return answer.value;
  return [text.choices[answer.value], answer.other, answer.explanation].filter(Boolean).join(" · ");
}
