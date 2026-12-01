"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useState, type FormEvent } from "react";
import { testFlowApi } from "../../api/test-flow";
import { RESPONDENT_SEARCH_PATH } from "../../config/test-flow";
import { testFlowText as text } from "../../content/test-flow";
import { isRespondentCode } from "../../lib/respondent-code";
import type { RespondentResult, TestAnswer, TestFlowApi } from "../../types/test-flow";

export function RespondentSearch() {
  const pathname = usePathname();
  if (pathname !== RESPONDENT_SEARCH_PATH) return null;
  return <section className="admin-surface">
    <h1>{text.respondents}</h1>
    {testFlowApi ? <SearchForm api={testFlowApi} /> : <p>{text.searchUnavailable}</p>}
  </section>;
}

function SearchForm({ api }: { api: TestFlowApi }) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<RespondentResult | null>(null);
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
    <form className="form respondent-form" method="post" onSubmit={(event) => void search(event)}>
      <label className="field">{text.codeLabel}
        <input type="text" value={input} onChange={(event) => selectCode(event.target.value)}
        disabled={status === "pending"} autoComplete="off" spellCheck={false}
        aria-invalid={status === "invalid"} aria-describedby={status === "invalid" ? "respondent-code-error" : undefined} />
      </label>
      <button type="submit" className="primary" disabled={status === "pending"}>
        {status === "pending" ? text.searching : text.search}
      </button>
    </form>
    {status === "invalid" && <p id="respondent-code-error" className="error" role="alert">{text.invalidCode}</p>}
    {status === "error" && <p className="error" role="alert">{text.searchFailure}</p>}
    {status === "empty" && <p role="status">{text.notFound}</p>}
    {result && <RespondentAnswers result={result} />}
    <section className="admin-editor" aria-labelledby="recent-respondents">
      <h2 id="recent-respondents">{text.showAnswers}</h2>
      {recent.isFetching && <p role="status">{text.searching}</p>}
      {recent.isError && <p role="alert" className="error">{text.searchFailure}</p>}
      {!recent.isFetching && !recent.isError && recent.data && (recent.data.length ? <ul className="respondent-codes">
        {recent.data.map(({ code, testTitle }) => <li key={code}>
          <span>{testTitle}</span>
          <button type="button" className="secondary" disabled={status === "pending"}
            onClick={() => selectCode(code)}>{code}</button>
        </li>)}
      </ul> : <p>{text.noResponses}</p>)}
    </section>
  </>;
}

function RespondentAnswers({ result }: { result: RespondentResult }) {
  return <section className="admin-editor" aria-labelledby="respondent-test">
    <h2 id="respondent-test">{result.test.title}</h2>
    {result.test.blocks.map((block, index) => <section key={block.id} className="respondent-block">
      <h3>{text.block(index + 1, result.test.blocks.length)}</h3>
      <dl>{block.questions.map((question) => {
        const answer = result.answers.find((item) => item.blockId === block.id && item.questionId === question.id);
        return <div key={question.id}><dt>{question.text}</dt><dd>{answer ? formatAnswer(answer) : text.noAnswer}</dd></div>;
      })}</dl>
    </section>)}
  </section>;
}

function formatAnswer(answer: TestAnswer) {
  if (answer.type !== "yes_no") return answer.value;
  return [text.choices[answer.value], answer.other, answer.explanation].filter(Boolean).join(" · ");
}
