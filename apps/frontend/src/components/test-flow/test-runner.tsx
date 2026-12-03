"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { testFlowApi } from "../../api/test-flow";
import { MOCK_CONSENT_VERSION, useAuthMocks } from "../../config/auth";
import { PUBLIC_TEST_PATH, TEST_RECEIPT_PATH } from "../../config/test-flow";
import { legal } from "../../content/legal";
import { testFlowText as text } from "../../content/test-flow";
import { getEmoji } from "../../lib/emoji";
import { isValidTestAnswer, validateBlockAnswers } from "../../schemas/test-flow";
import type { Question } from "../../types/questions";
import type { PublicTest, TestAnswer, TestAttempt as StartedAttempt, TestFlowApi, TestSubmission } from "../../types/test-flow";
import { common } from "../../content/common";
import { SessionFailure } from "../auth/protected-content";
import { authPagePath, testReturnPath } from "../auth/route-access";
import { useSession } from "../auth/session";
import { createAttemptSubmission, getRemainingSeconds } from "./attempt-state";

export function TestRunner({ slug }: { slug: string }) {
  const pathname = usePathname();
  const params = useParams<{ slug?: string }>();
  if (!pathname.startsWith(`${PUBLIC_TEST_PATH}/`) || params.slug !== slug) return null;
  return <TestAccess slug={slug} api={testFlowApi} />;
}

function TestAccess({ slug, api }: { slug: string; api: TestFlowApi }) {
  const session = useSession(true);
  const next = testReturnPath(`${PUBLIC_TEST_PATH}/${slug}`);
  if (!next) return <section className="panel"><h1>{text.title}</h1><p>{text.unavailable}</p></section>;
  if (session.isPending) return <section className="panel" role="status">{common.loading}</section>;
  if (session.isError) return <SessionFailure retry={() => { void session.refetch(); }} />;
  if (!session.data) return <section className="panel">
    <h1>{text.title}</h1><p>{text.signInHint}</p>
    <Link className="btn-primary test-flow-sign-in" href={authPagePath("/login", next)}>{text.signIn}</Link>
  </section>;
  return <TestLoader key={session.data.user.id} slug={slug} api={api} />;
}

function TestLoader({ slug, api }: { slug: string; api: TestFlowApi }) {
  const query = useQuery({ queryKey: ["public-test", slug], queryFn: () => api.getTest(slug),
    retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
  if (query.isPending) return <section className="panel" role="status">{text.loading}</section>;
  if (query.isError) return <section className="panel">
    <h1>{text.title}</h1><p role="alert">{text.loadFailure}</p>
    <button type="button" className="btn-primary" onClick={() => void query.refetch()}>{text.retry}</button>
  </section>;
  if (!query.data) return <section className="panel"><h1>{text.title}</h1><p>{text.unavailable}</p></section>;
  return <TestStart test={query.data} api={api} />;
}

function TestStart({ test, api }: { test: PublicTest; api: TestFlowApi }) {
  const [consent, setConsent] = useState(false);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(Date.now);
  const version = useAuthMocks ? MOCK_CONSENT_VERSION : legal.approvedVersion;
  const join = useMutation({
    mutationFn: (runId: string) => api.beginAttempt(runId, true, version),
    onSuccess: () => api.clearReceipt(),
  });
  const attempt = join.data;
  const run = useQuery({ queryKey: ["test-run", test.slug], queryFn: () => api.getRun(test.slug),
    retry: false, enabled: !attempt, refetchInterval: 1000 });
  const joinAfterStart = useEffectEvent((runId: string) => join.mutate(runId));
  const deadline = run.data?.deadlineMs;
  const runId = run.data?.id;
  const closed = deadline !== undefined && now >= deadline;

  useEffect(() => {
    if (attempt) return;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [attempt]);
  useEffect(() => {
    if (!ready || !consent || !runId || closed || !join.isIdle) return;
    const timeout = window.setTimeout(() => joinAfterStart(runId), 0);
    return () => window.clearTimeout(timeout);
  }, [ready, consent, runId, closed, join.isIdle]);

  if (attempt) return <TestAttempt api={api} attempt={attempt} version={version} />;
  const displayed = run.data?.test ?? test;
  return <section className="panel test-flow-panel">
    <h1>{displayed.title}</h1><p>{text.duration(displayed.durationMinutes)}</p>
    {closed && <p role="status">{text.closed}</p>}
    {!closed && run.isPending && <p role="status">{text.loading}</p>}
    {!closed && run.isError && <p role="alert" className="error">{text.loadFailure}</p>}
    {!closed && !run.isPending && !run.isError && <>
    {!runId && <p role="status">{ready && consent ? text.waitingWithConsent : text.waiting}</p>}
    <form className="form" onSubmit={(event) => {
      event.preventDefault();
      if (!consent || !version.trim() || join.isPending) return;
      if (runId) join.mutate(runId);
      else setReady(true);
    }}>
      <div className="legal-notice">
        <label className="consent">
          <input type="checkbox" checked={consent} onChange={(event) => {
            setConsent(event.target.checked);
            if (!event.target.checked) setReady(false);
          }} disabled={join.isPending} />
          <span>{legal.checkbox}</span>
        </label>
        <p className="support">{legal.undertaking}</p>
        {version && <p className="support">{useAuthMocks ? legal.mockVersion(version) : legal.version(version)}</p>}
        <nav className="legal-links">
          <Link href="/privacy">{legal.privacyTitle}</Link>
          <Link href="/consent">{legal.consentTitle}</Link>
        </nav>
      </div>
      {!version.trim() && <p className="support">{text.consentUnavailable}</p>}
      {join.isError && <p role="alert" className="error">{text.joinFailure}</p>}
      <button type="submit" className="btn-primary" disabled={!consent || !version.trim() || join.isPending || (ready && !runId)}>
        {runId ? text.join : text.confirmConsent}
      </button>
    </form>
    </>}
  </section>;
}

function TestAttempt({ api, attempt, version }: {
  api: TestFlowApi; attempt: StartedAttempt; version: string;
}) {
  const { test, id: runId, deadlineMs: deadline } = attempt.run;
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<TestAnswer[]>([]);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [remaining, setRemaining] = useState(() => getRemainingSeconds(deadline, Date.now()));
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const [send] = useState(() => createAttemptSubmission(api.submit));
  const active = useRef(false);
  const progress = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const block = test.blocks[index];
  const last = index === test.blocks.length - 1;

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => { progress.current?.focus(); }, [index]);

  async function submit(reason: TestSubmission["reason"]) {
    setStatus("sending");
    try {
      await send({
        slug: test.slug, runId, attemptId: attempt.id, consent: true, consentVersion: version, reason,
        answers: answers.filter((answer) => {
          const question = test.blocks.find(({ id }) => id === answer.blockId)
            ?.questions.find(({ id }) => id === answer.questionId);
          return question && isValidTestAnswer(question, answer);
        }),
      });
      if (active.current) router.replace(TEST_RECEIPT_PATH);
    } catch {
      if (active.current) setStatus("error");
    }
  }

  const tick = useEffectEvent(() => {
    const seconds = getRemainingSeconds(deadline, Date.now());
    setRemaining(seconds);
    if (!seconds && status === "idle") void submit("expired");
  });
  useEffect(() => {
    const updateClock = () => tick();
    const interval = window.setInterval(updateClock, 250);
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, []);

  function update(value: TestAnswer) {
    if (Date.now() >= deadline) return;
    setAnswers((current) => [
      ...current.filter((item) => item.blockId !== value.blockId || item.questionId !== value.questionId),
      value,
    ]);
    if (block.questions.some((question) => question.id === value.questionId && isValidTestAnswer(question, value))) {
      setInvalid((current) => current.filter((id) => id !== value.questionId));
    }
  }

  function advance(event: FormEvent) {
    event.preventDefault();
    if (status !== "idle") return;
    if (Date.now() >= deadline) {
      setRemaining(0);
      void submit("expired");
      return;
    }
    const errors = validateBlockAnswers(test, block.id, answers);
    setInvalid(errors);
    if (errors.length) {
      const field = form.current?.querySelector<HTMLElement>(`[data-question="${errors[0]}"]`);
      (field?.querySelector<HTMLElement>("[data-other]") ?? field?.querySelector<HTMLElement>("textarea, button"))?.focus();
    } else if (last) void submit("manual");
    else setIndex(index + 1);
  }

  const clock = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  return <section className="panel test-flow-panel">
    <h1>{test.title}</h1>
    <div className="test-flow-progress">
      <h2 ref={progress} tabIndex={-1}>{text.block(index + 1, test.blocks.length)}</h2>
      <span role="timer" className={remaining < 60 ? "error" : "support"}>{text.remaining} {clock}</span>
    </div>
    <form ref={form} className="form" noValidate onSubmit={advance}>
      <fieldset className="test-flow-fields" disabled={status !== "idle" || remaining === 0}>
        {block.questions.map((question) => <QuestionField key={question.id} question={question} blockId={block.id}
          answer={answers.find((answer) => answer.blockId === block.id && answer.questionId === question.id)}
          invalid={invalid.includes(question.id)} change={update} />)}
      </fieldset>
      {remaining === 0 && <p role="status">{text.expired}</p>}
      {status === "error" && <p role="alert" className="error">{text.sendFailure}</p>}
      <div className="test-flow-actions">
        {index > 0 && status === "idle" && remaining > 0 && <button type="button" className="btn-secondary"
          onClick={() => { setInvalid([]); setIndex(index - 1); }}>{text.back}</button>}
        {status === "error" ? <button type="button" className="btn-primary"
          onClick={() => void submit(Date.now() >= deadline ? "expired" : "manual")}>{text.retry}</button>
          : <button type="submit" className="btn-primary" disabled={status === "sending" || remaining === 0}>
            {status === "sending" ? text.sending : last ? text.submit : text.next}
          </button>}
      </div>
    </form>
  </section>;
}

function QuestionField({ question, blockId, answer, invalid, change }: {
  question: Question; blockId: string; answer?: TestAnswer; invalid: boolean; change: (answer: TestAnswer) => void;
}) {
  const id = `${blockId}-${question.id}`;
  const base = { blockId, questionId: question.id };
  const error = invalid ? `${id}-error` : undefined;
  const choice = answer?.type === "yes_no" ? answer : undefined;
  const score = answer?.type === "rating" ? answer.value : 0;
  const missingOther = invalid && choice?.value === "other" && !choice.other?.trim();

  return <fieldset className="test-flow-question field" data-question={question.id} aria-describedby={error}>
    <legend>{question.text}</legend>
    {question.type === "open" && <textarea aria-label={question.text} aria-invalid={invalid} aria-describedby={error}
      value={answer?.type === "open" ? answer.value : ""}
      onChange={(event) => change({ ...base, type: "open", value: event.target.value })} />}
    {question.type === "rating" && <div className="test-flow-scale">
      {Array.from({ length: question.scale }, (_, index) => index + 1).map((value) =>
        <button type="button" className="btn-secondary" aria-pressed={score === value} key={value}
          onClick={() => change({ ...base, type: "rating", value })}>{value}</button>)}
      {score > 0 && <span aria-hidden="true">{getEmoji(score, question.scale)}</span>}
    </div>}
    {question.type === "yes_no" && <>
      <div className="test-flow-scale">
        {(question.allowOther ? ["yes", "no", "other"] as const : ["yes", "no"] as const).map((value) =>
          <button type="button" className="btn-secondary" aria-pressed={choice?.value === value} key={value}
            onClick={() => change({ ...base, type: "yes_no", value, explanation: choice?.explanation,
              other: value === "other" ? choice?.other : undefined })}>{text.choices[value]}</button>)}
      </div>
      {choice?.value === "other" && <label className="field">{text.other}
        <textarea aria-invalid={missingOther} aria-describedby={missingOther ? error : undefined}
          data-other value={choice.other ?? ""}
          onChange={(event) => change({ ...choice, other: event.target.value })} />
      </label>}
      {choice && question.allowExplanation && <label className="field">{text.explanation}
        <textarea value={choice.explanation ?? ""} onChange={(event) => change({ ...choice,
          explanation: event.target.value.trim() ? event.target.value : undefined,
        })} />
      </label>}
    </>}
    {invalid && <p id={error} className="error" role="alert">{missingOther ? text.missingOther : text.missingAnswer}</p>}
  </fieldset>;
}
