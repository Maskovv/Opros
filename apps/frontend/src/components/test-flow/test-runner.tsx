"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { testFlowApi } from "../../api/test-flow";
import { ApiError } from "../../api/client";
import { MOCK_CONSENT_VERSION, useAuthMocks } from "../../config/auth";
import { legalDocumentPath } from "../../config/legal-navigation";
import { MAX_GUEST_OPEN_ANSWER_LENGTH, MAX_WORD_CLOUD_WORD_LENGTH, MAX_WORD_CLOUD_WORDS } from "../../config/limits";
import { isTestRunId, PREVIOUS_TEST_RUN_PARAM, PUBLIC_TEST_PATH, TEST_RECEIPT_PATH, testEntryPath } from "../../config/test-flow";
import { legal } from "../../content/legal";
import { testFlowText as text } from "../../content/test-flow";
import { getEmoji } from "../../lib/emoji";
import {
  guestSubmissionSchema, hasRepeatedCloudWords, isValidTestAnswer, normalizeCloudWord, validateBlockAnswers, wordCloudWordSchema, wordCloudWordsSchema,
} from "../../schemas/test-flow";
import type { Question } from "../../types/questions";
import type { PublicTest, TestAnswer, TestFlowApi, TestRun, TestSubmission } from "../../types/test-flow";
import { common } from "../../content/common";
import { SessionFailure } from "../auth/protected-content";
import { authPagePath, roleHome, testReturnPath } from "../auth/route-access";
import { BackLink } from "../admin/back-link";
import { useSession } from "../auth/session";
import { createAttemptSubmission, currentTestTime, getRemainingSeconds, readClientClock } from "./attempt-state";
import { GuestTestEntry } from "./guest-test-entry";

export function TestRunner({ slug }: { slug: string }) {
  const pathname = usePathname();
  const params = useParams<{ slug?: string }>();
  const marker = useSearchParams().get(PREVIOUS_TEST_RUN_PARAM);
  if (!pathname.startsWith(`${PUBLIC_TEST_PATH}/`) || params.slug !== slug) return null;
  const after = marker && isTestRunId(marker) ? marker : undefined;
  return <TestEntry key={`${slug}:${after ?? ""}`} slug={slug} after={after} api={testFlowApi} />;
}

function TestEntry({ slug, api, after }: { slug: string; api: TestFlowApi; after?: string }) {
  const query = useQuery({ queryKey: ["public-test", slug, after], queryFn: () => api.getTest(slug, after),
    retry: false, refetchInterval: 1000 });
  if (query.isPending) return <section className="panel" role="status">{text.loading}</section>;
  if (query.isError && !query.data) return <section className="panel">
    <h1>{text.title}</h1><p role="alert">{text.loadFailure}</p>
    <button type="button" className="btn-primary" onClick={() => void query.refetch()}>{text.retry}</button>
  </section>;
  if (!query.data) return <section className="panel"><h1>{text.title}</h1><p>{text.unavailable}</p></section>;
  return query.data.participationMode === "guest"
    ? <div className="public-test-layout"><GuestTestEntry slug={slug} api={api} after={after}
      renderAttempt={(run, nickname) => <TestAttempt api={api} run={run} guestNickname={nickname} backHref="/" />} /></div>
    : <TestAccess test={query.data} api={api} after={after} />;
}

function TestAccess({ test, api, after }: { test: PublicTest; api: TestFlowApi; after?: string }) {
  const session = useSession(true);
  const next = testReturnPath(testEntryPath(test.slug, after));
  if (!next) return <section className="panel"><h1>{text.title}</h1><p>{text.unavailable}</p></section>;
  if (session.isPending) return <section className="panel" role="status">{common.loading}</section>;
  if (session.isError) return <SessionFailure retry={() => { void session.refetch(); }} />;
  if (!session.data) return <section className="panel">
    <BackLink href="/">{common.home}</BackLink>
    <h1>{text.title}</h1><p>{text.signInHint}</p>
    <Link className="btn-primary test-flow-sign-in" href={authPagePath("/login", next)}>{text.signIn}</Link>
  </section>;
  return <div className="public-test-layout">
    <TestStart key={session.data.user.id} test={test} api={api} after={after} backHref={roleHome(session.data.user.role)} />
  </div>;
}

function TestStart({ test, api, after, backHref }: { test: PublicTest; api: TestFlowApi; after?: string; backHref: string }) {
  const [consent, setConsent] = useState(false);
  const [ready, setReady] = useState(false);
  const [clientClock, setClientClock] = useState(readClientClock);
  const version = useAuthMocks ? MOCK_CONSENT_VERSION : legal.approvedVersion;
  const join = useMutation({
    mutationFn: (runId: string) => api.beginAttempt(runId, true, version),
    onSuccess: () => api.clearReceipt(),
  });
  const attempt = join.data;
  const run = useQuery({ queryKey: ["test-run", test.slug], queryFn: () => api.getRun(test.slug),
    retry: false, enabled: !attempt, refetchInterval: 1000 });
  const joinAfterStart = useEffectEvent((runId: string) => join.mutate(runId));
  const current = run.data?.id === after ? null : run.data;
  const deadline = current?.deadlineMs;
  const runId = current?.id;
  const closed = current?.finishRequestedAtMs !== undefined
    || (deadline !== undefined && currentTestTime(current?.clock, clientClock) >= deadline);

  useEffect(() => {
    if (attempt) return;
    const interval = window.setInterval(() => setClientClock(readClientClock()), 250);
    return () => window.clearInterval(interval);
  }, [attempt]);
  useEffect(() => {
    if (!ready || !consent || !runId || closed || !join.isIdle) return;
    const timeout = window.setTimeout(() => joinAfterStart(runId), 0);
    return () => window.clearTimeout(timeout);
  }, [ready, consent, runId, closed, join.isIdle]);

  if (attempt) return <TestAttempt api={api} run={attempt.run} account={{ attemptId: attempt.id, version }} backHref={backHref} />;
  if (join.error instanceof ApiError && join.error.code === "TEST_ALREADY_SUBMITTED") return <AlreadySubmitted />;
  if (ready && !closed && !join.isError) return <section className="panel test-flow-panel test-waiting-panel" role="status">
    <h1>{text.waitingTitle}</h1><p>{text.waitingWithConsent}</p>
  </section>;
  const displayed = current?.test ?? test;
  const entryPath = testEntryPath(test.slug, after);
  return <section className="panel test-flow-panel">
    <BackLink href={backHref}>{common.back}</BackLink>
    <h1>{displayed.title}</h1><p>{text.duration(displayed.durationMinutes)}</p>
    {closed && <p role="status">{text.closed}</p>}
    {!closed && run.isPending && <p role="status">{text.loading}</p>}
    {!closed && run.isError && <p role="alert" className="error">{text.loadFailure}</p>}
    {!closed && !run.isPending && !run.isError && <>
    {!runId && <p role="status">{text.waiting}</p>}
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
          <Link href={legalDocumentPath("/privacy", entryPath)}>{legal.privacyTitle}</Link>
          <Link href={legalDocumentPath("/consent", entryPath)}>{legal.consentTitle}</Link>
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

function AlreadySubmitted() {
  return <section className="panel test-flow-panel">
    <h1>{text.thanks}</h1><p role="status">{text.alreadySubmitted}</p>
  </section>;
}

function TestAttempt({ api, run: snapshot, account, guestNickname, backHref }: {
  api: TestFlowApi; run: TestRun; account?: { attemptId: string; version: string }; guestNickname?: string; backHref: string;
}) {
  const { test, id: runId, deadlineMs: deadline } = snapshot;
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<TestAnswer[]>([]);
  const [wordFields, setWordFields] = useState([""]);
  const [wordError, setWordError] = useState<"invalid" | "repeated" | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [remaining, setRemaining] = useState(() => getRemainingSeconds(deadline, currentTestTime(snapshot.clock)));
  const [status, setStatus] = useState<"idle" | "sending" | "error" | "already-submitted">("idle");
  const [send] = useState(() => createAttemptSubmission((input: Pick<TestSubmission, "reason" | "answers" | "words">) => account
    ? api.submit({ ...input, slug: test.slug, runId, attemptId: account.attemptId, consent: true, consentVersion: account.version })
    : api.submitGuest(runId, guestSubmissionSchema.parse({ reason: input.reason, answers: input.answers }))));
  const active = useRef(false);
  const hostSendAttempted = useRef(false);
  const progress = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const block = test.blocks[index];
  const wordQuestion = block ? undefined : test.wordCloud;
  const total = test.blocks.length + Number(Boolean(test.wordCloud));
  const last = index === total - 1;
  const run = useQuery({ queryKey: ["test-run", test.slug], queryFn: () => api.getRun(test.slug),
    retry: false, refetchInterval: 1000, refetchIntervalInBackground: true,
    refetchOnWindowFocus: "always", enabled: !!account && status !== "sending" && status !== "already-submitted" });
  const guestRun = useQuery({ queryKey: ["guest-active-run", test.slug, runId], queryFn: () => api.getGuestRun(test.slug),
    retry: false, refetchInterval: 1000, refetchIntervalInBackground: true,
    refetchOnWindowFocus: "always", enabled: !account && status !== "sending" && status !== "already-submitted" });
  const guestPhase = guestRun.data;
  const guestClosed = !account && (
    (guestRun.error instanceof ApiError && guestRun.error.code === "TEST_ACCESS_MODE_MISMATCH")
    || (guestPhase && "runId" in guestPhase && guestPhase.runId !== runId)
    || guestPhase?.status === "closed"
  );
  const guestFinishing = guestPhase?.status === "finishing" && guestPhase.runId === runId
    && guestPhase.deadlineMs <= deadline ? guestPhase : undefined;
  const polledClock = guestPhase && "runId" in guestPhase && guestPhase.runId === runId ? guestPhase.clock
    : run.data?.id === runId ? run.data.clock : undefined;
  const finishDeadline = guestFinishing?.deadlineMs ?? (run.data?.id === runId ? run.data.submissionClosesAtMs : undefined)
    ?? snapshot.submissionClosesAtMs;
  const finishing = finishDeadline !== undefined;

  function now() {
    const client = readClientClock();
    return Math.max(
      currentTestTime(snapshot.clock ?? polledClock, client),
      currentTestTime(polledClock ?? snapshot.clock, client),
    );
  }

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => { progress.current?.focus(); }, [index]);

  async function submit(reason: TestSubmission["reason"]) {
    if (reason === "host_finish") hostSendAttempted.current = true;
    setStatus("sending");
    const words = new Map<string, string>();
    if (test.wordCloud) for (const word of wordFields) {
      const parsed = wordCloudWordSchema.safeParse(word);
      if (parsed.success) {
        const key = normalizeCloudWord(parsed.data);
        if (!words.has(key)) words.set(key, parsed.data);
      }
    }
    try {
      await send({
        reason,
        ...(words.size ? { words: Array.from(words.values()) } : {}),
        answers: answers.filter((answer) => {
          const question = test.blocks.find(({ id }) => id === answer.blockId)
            ?.questions.find(({ id }) => id === answer.questionId);
          return question && isValidTestAnswer(question, answer);
        }),
      });
      if (active.current) router.replace(TEST_RECEIPT_PATH);
    } catch (error) {
      if (active.current) setStatus(error instanceof ApiError && error.code === "TEST_ALREADY_SUBMITTED" ? "already-submitted" : "error");
    }
  }

  const tick = useEffectEvent(() => {
    const seconds = getRemainingSeconds(finishDeadline ?? deadline, now());
    setRemaining(seconds);
    if (guestClosed || status === "sending" || status === "already-submitted") return;
    if (finishing && !hostSendAttempted.current && seconds > 0) void submit("host_finish");
    else if (!finishing && !seconds && status === "idle") void submit("expired");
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
  useEffect(() => {
    if (!finishing) return;
    const timeout = window.setTimeout(() => tick(), 0);
    return () => window.clearTimeout(timeout);
  }, [finishing]);

  function update(value: TestAnswer) {
    if (!block || finishing || now() >= deadline) return;
    setAnswers((current) => {
      const other = current.filter((item) => item.blockId !== value.blockId || item.questionId !== value.questionId);
      return value.type === "multiple_choice" && !value.value.length ? other : [...other, value];
    });
    if (block.questions.some((question) => question.id === value.questionId && isValidTestAnswer(question, value))) {
      setInvalid((current) => current.filter((id) => id !== value.questionId));
    }
  }

  function advance(event: FormEvent) {
    event.preventDefault();
    if (status !== "idle") return;
    if (finishing) {
      void submit("host_finish");
      return;
    }
    if (now() >= deadline) {
      setRemaining(0);
      void submit("expired");
      return;
    }
    if (wordQuestion) {
      const entered = wordFields.filter((word) => word.trim());
      const parsed = wordCloudWordsSchema.safeParse(entered);
      setWordError(parsed.success ? null : hasRepeatedCloudWords(entered) ? "repeated" : "invalid");
      if (parsed.success) void submit("manual");
      return;
    }
    if (!block) return;
    const errors = validateBlockAnswers(test, block.id, answers);
    setInvalid(errors);
    if (errors.length) {
      const field = form.current?.querySelector<HTMLElement>(`[data-question="${errors[0]}"]`);
      (field?.querySelector<HTMLElement>("[data-other]") ?? field?.querySelector<HTMLElement>("textarea, button, input:is([type=radio], [type=checkbox])"))?.focus();
    } else if (last) void submit("manual");
    else setIndex(index + 1);
  }

  if (status === "already-submitted") return <AlreadySubmitted />;
  if (guestClosed && status !== "sending") return <section className="panel test-flow-panel">
    <h1>{test.title}</h1><p role="status">{text.closed}</p>
  </section>;
  const clock = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  return <section className="panel test-flow-panel">
    <BackLink href={backHref}>{common.back}</BackLink>
    <h1>{test.title}</h1>
    {guestNickname && <p className="support">{guestNickname}</p>}
    <div className="test-flow-progress">
      <h2 ref={progress} tabIndex={-1}>{wordQuestion ? text.wordsTitle : text.block(index + 1, total)}</h2>
      <span role="timer" className={remaining < 60 ? "error" : "support"}>{text.remaining} {clock}</span>
    </div>
    <form ref={form} className="form" noValidate onSubmit={advance}>
      <fieldset className="test-flow-fields" disabled={status !== "idle" || remaining === 0 || finishing}>
        {block?.questions.map((question) => <QuestionField key={question.id} question={question} blockId={block.id}
          answer={answers.find((answer) => answer.blockId === block.id && answer.questionId === question.id)}
          invalid={invalid.includes(question.id)} guest={!account} change={update} />)}
        {wordQuestion && <fieldset className="field" aria-describedby="word-cloud-hint">
          <legend>{wordQuestion.prompt}</legend>
          <p className="support" id="word-cloud-hint">{text.wordHint(MAX_WORD_CLOUD_WORDS, MAX_WORD_CLOUD_WORD_LENGTH)} {text.wordVisibility}</p>
          {wordFields.map((word, position) => <label key={position} className="field">
            {text.wordLabel(position + 1)}
            <input type="text" maxLength={MAX_WORD_CLOUD_WORD_LENGTH} value={word} autoComplete="off"
              aria-invalid={wordError === "repeated"
                ? wordFields.filter((field) => normalizeCloudWord(field) === normalizeCloudWord(word)).length > 1
                : wordError === "invalid" && !wordCloudWordSchema.safeParse(word).success}
              onChange={(event) => {
                setWordFields((fields) => fields.map((value, index) => index === position ? event.target.value : value));
                setWordError(null);
              }} />
          </label>)}
          {wordFields.length < MAX_WORD_CLOUD_WORDS && <button type="button" className="btn-secondary"
            onClick={() => setWordFields((fields) => [...fields, ""])}>{text.addWord}</button>}
          {wordError && <p className="error" role="alert">{wordError === "repeated" ? text.repeatedWord : text.wordError}</p>}
        </fieldset>}
      </fieldset>
      {remaining === 0 && <p role="status">{text.expired}</p>}
      {status === "error" && <p role="alert" className="error">{text.sendFailure}</p>}
      <div className="test-flow-actions">
        {index > 0 && status === "idle" && remaining > 0 && !finishing && <button type="button" className="btn-secondary"
          onClick={() => { setInvalid([]); setIndex(index - 1); }}>{text.back}</button>}
        {status === "error" ? <button type="button" className="btn-primary"
          onClick={() => void submit(finishing ? "host_finish" : now() >= deadline ? "expired" : "manual")}>{text.retry}</button>
          : <button type="submit" className="btn-primary" disabled={status === "sending" || remaining === 0 || finishing}>
            {status === "sending" ? text.sending : last ? text.submit : text.next}
          </button>}
      </div>
    </form>
  </section>;
}

function QuestionField({ question, blockId, answer, invalid, guest, change }: {
  question: Question; blockId: string; answer?: TestAnswer; invalid: boolean; guest: boolean; change: (answer: TestAnswer) => void;
}) {
  const id = `${blockId}-${question.id}`;
  const base = { blockId, questionId: question.id };
  const error = invalid ? `${id}-error` : undefined;
  const choice = answer?.type === "yes_no" ? answer : undefined;
  const score = answer?.type === "rating" ? answer.value : 0;
  const missingOther = invalid && choice?.value === "other" && !choice.other?.trim();
  const openHint = guest && question.type === "open" ? `${id}-hint` : undefined;
  const multiple = question.type === "multiple_choice";
  const selected = answer?.type === "multiple_choice" ? answer.value : [];

  return <fieldset className="test-flow-question field" data-question={question.id} aria-describedby={error}>
    <legend>{question.text}</legend>
    {question.type === "open" && <>
      {openHint && <p id={openHint} className="support">{text.guestOpenHint(MAX_GUEST_OPEN_ANSWER_LENGTH)}</p>}
      <textarea aria-label={question.text} aria-invalid={invalid}
        aria-describedby={[openHint, error].filter(Boolean).join(" ") || undefined}
        maxLength={guest ? MAX_GUEST_OPEN_ANSWER_LENGTH : undefined}
        value={answer?.type === "open" ? answer.value : ""}
        onChange={(event) => change({ ...base, type: "open", value: event.target.value })} />
    </>}
    {(question.type === "single_choice" || multiple) && <div className="test-flow-options">
      {question.options.map(({ id: value, label }) => <label key={value} className="test-flow-option">
        <input type={multiple ? "checkbox" : "radio"} name={id} value={value}
          checked={multiple ? selected.includes(value) : answer?.type === "single_choice" && answer.value === value}
          onChange={(event) => {
            if (!multiple) { change({ ...base, type: "single_choice", value }); return; }
            change({ ...base, type: "multiple_choice",
              value: event.target.checked ? [...selected, value] : selected.filter((item) => item !== value) });
          }} />
        <span>{label}</span>
      </label>)}
    </div>}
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
            onClick={() => change({ ...base, type: "yes_no", value,
              ...(choice?.explanation ? { explanation: choice.explanation } : {}),
              ...(value === "other" && choice?.other ? { other: choice.other } : {}) })}>{text.choices[value]}</button>)}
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
    {invalid && <p id={error} className="error" role="alert">{missingOther ? text.missingOther : multiple ? text.missingChoice : text.missingAnswer}</p>}
  </fieldset>;
}
