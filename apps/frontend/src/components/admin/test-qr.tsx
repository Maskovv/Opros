"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import encodeQR from "qr";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { testBuilderApi } from "../../api/test-builder";
import { testFlowApi } from "../../api/test-flow";
import { DEMO_TEST_SLUG, testEntryPath } from "../../config/test-flow";
import { testLaunchPath } from "../../config/test-launch";
import { useAuthMocks } from "../../config/auth";
import { TEST_FINISH_GRACE_SECONDS } from "../../config/limits";
import { ADMIN_TESTS_PATH, testResultsQueryKey } from "../../config/results";
import { testFlowText as text } from "../../content/test-flow";
import { resultsText } from "../../content/results";
import type { TestFlowApi, TestRun } from "../../types/test-flow";
import type { TestResults } from "../../types/results";
import { currentTestTime, getRemainingSeconds, readClientClock } from "../test-flow/attempt-state";
import { WordCloud } from "../charts/word-cloud";

const subscribe = () => () => {};
const currentOrigin = () => window.location.origin;
const serverOrigin = () => "";

export function TestQr({ slug, title, api }: { slug: string; title: string; api: TestFlowApi }) {
  if (!useAuthMocks) return <Link className="btn-secondary test-launch-trigger" href={testLaunchPath(slug)}
    target="_blank" rel="noopener" aria-label={`${text.launchTest}, ${text.newTab}`}>{text.launchTest}</Link>;
  return <MockTestQr slug={slug} title={title} api={api} />;
}

export function TestQrPage({ slug }: { slug: string }) {
  const router = useRouter();
  const headingId = useId();
  const content = useRef<HTMLDivElement>(null);
  const origin = useSyncExternalStore(subscribe, currentOrigin, serverOrigin);
  const [fullscreen, setFullscreen] = useState(false);
  const test = useQuery({ queryKey: ["admin", "test", slug], queryFn: () => testBuilderApi.get(slug), retry: false });

  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement === content.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);

  function close() {
    if (document.fullscreenElement === content.current) void document.exitFullscreen().catch(() => {});
    window.close();
    router.replace(`${ADMIN_TESTS_PATH}/${encodeURIComponent(slug)}`);
  }

  return <section className="test-qr-page" aria-labelledby={test.data && origin ? headingId : undefined}>
    <div className="test-presentation-content test-qr-content" ref={content}>
      <PresentationToolbar close={close}>
        <button type="button" className="btn-secondary" onClick={() => {
          if (fullscreen) void document.exitFullscreen().catch(() => {});
          else void content.current?.requestFullscreen?.().catch(() => {});
        }}>{fullscreen ? text.leaveFullscreen : text.fullscreen}</button>
      </PresentationToolbar>
      {test.isError ? <div className="test-presentation-body">
        <p role="alert" className="error">{text.loadFailure}</p>
        <button type="button" className="btn-primary" onClick={() => void test.refetch()}>{text.retry}</button>
      </div> : test.data && origin ? <Presentation api={testFlowApi} slug={slug} title={test.data.title}
        headingId={headingId} origin={origin} demo={false} close={close} />
        : <p className="test-presentation-body" role="status">{text.loading}</p>}
    </div>
  </section>;
}

function PresentationToolbar({ children, close }: { children?: ReactNode; close: () => void }) {
  return <div className="test-qr-toolbar">
    {children}
    <button type="button" className="btn-secondary btn-quiet test-presentation-exit" onClick={close}>{text.closePresentation}</button>
  </div>;
}

function MockTestQr({ slug, title, api }: { slug: string; title: string; api: TestFlowApi }) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const origin = useSyncExternalStore(subscribe, currentOrigin, serverOrigin);
  const demo = slug === DEMO_TEST_SLUG;

  function close() {
    if (document.fullscreenElement === content.current) void document.exitFullscreen().catch(() => {});
    dialog.current?.close();
  }

  useEffect(() => {
    if (!open) return;
    const target = content.current;
    let wasFullscreen = document.fullscreenElement === target;
    const changed = () => {
      if (document.fullscreenElement === target) wasFullscreen = true;
      else if (wasFullscreen) dialog.current?.close();
    };
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, [open]);

  return <>
    <button ref={trigger} type="button" className="btn-secondary test-launch-trigger" onClick={() => {
      dialog.current?.showModal();
      setOpen(true);
      void content.current?.requestFullscreen?.().catch(() => {});
    }}>{demo ? text.launchDemo : text.launchTest}</button>
    <dialog ref={dialog} className="test-presentation test-qr-presentation" aria-labelledby={headingId} onClose={() => {
      if (document.fullscreenElement === content.current) void document.exitFullscreen().catch(() => {});
      setOpen(false);
      trigger.current?.focus();
    }} onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="test-presentation-content test-qr-content" ref={content}>
        <PresentationToolbar close={close} />
        {open && origin && <Presentation api={api} slug={slug} title={title} headingId={headingId}
          origin={origin} demo={demo} close={close} />}
      </div>
    </dialog>
  </>;
}

function Presentation({ api, slug, title, headingId, origin, demo, close }: {
  api: TestFlowApi; slug: string; title: string; headingId: string; origin: string; demo: boolean; close: () => void;
}) {
  const client = useQueryClient();
  const key = ["test-run", slug];
  const run = useQuery({ queryKey: key, queryFn: () => api.getRun(slug), retry: false, refetchInterval: useAuthMocks ? false : 1000 });
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishFailed, setFinishFailed] = useState(false);
  const [clientClock, setClientClock] = useState(readClientClock);
  const [presentedRunId, setPresentedRunId] = useState<string>();
  const confirm = useRef<HTMLDialogElement>(null);
  const finishTrigger = useRef<HTMLButtonElement>(null);
  const finishHeadingId = useId();
  const finishMessageId = useId();
  useEffect(() => {
    const interval = window.setInterval(() => setClientClock(readClientClock()), 250);
    return () => window.clearInterval(interval);
  }, []);
  const now = currentTestTime(run.data?.clock, clientClock);
  const guestGrace = !!run.data && run.data.test.participationMode === "guest" && now >= run.data.deadlineMs;
  const seconds = run.data ? getRemainingSeconds(run.data.submissionClosesAtMs
    ?? (run.data.deadlineMs + (guestGrace ? TEST_FINISH_GRACE_SECONDS * 1000 : 0)), now) : 0;
  const runId = run.data?.id;
  if (seconds > 0 && runId !== presentedRunId) setPresentedRunId(runId);
  const ended = seconds === 0 && runId !== undefined && runId === presentedRunId;
  const receiving = (run.data?.finishRequestedAtMs !== undefined || guestGrace) && seconds > 0;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const href = testEntryPath(slug, seconds === 0 ? runId : undefined);
  const canShowQr = !ended && !run.isPending && (!run.isError || Boolean(run.data));
  const showCloud = ended && run.data?.showWordCloud === true;
  const result = useQuery({ queryKey: testResultsQueryKey(slug), queryFn: () => api.getResults(slug),
    enabled: showCloud, retry: false,
    refetchInterval: showCloud ? 1500 : false });

  async function cacheRun(updated: TestRun) {
    await client.cancelQueries({ queryKey: key });
    client.setQueryData(key, updated);
    setClientClock(readClientClock());
  }

  async function finish() {
    if (!run.data || finishing) return;
    setFinishing(true);
    setFinishFailed(false);
    try {
      await cacheRun(await api.finishRun(slug, run.data.id));
      confirm.current?.close();
      void client.invalidateQueries({ queryKey: testResultsQueryKey(slug) });
    } catch {
      setFinishFailed(true);
    } finally {
      setFinishing(false);
    }
  }

  return <div className="test-presentation-body">
    <h1 id={headingId}>{seconds > 0 || ended ? run.data?.test.title : title}</h1>
    {showCloud ? <section className="test-qr-cloud" aria-label={resultsText.words}>
      <h2>{resultsText.words}</h2>
      {result.isError ? <><p role="alert">{resultsText.error}</p>
        <button type="button" className="btn-secondary" onClick={() => void result.refetch()}>{resultsText.retry}</button></>
        : result.data?.status === "finished" ? <>
          <p className="support">{resultsText.submissions(result.data.submitted)}</p>
          <WordCloud words={result.data.words} />
        </>
        : <p role="status">{resultsText.loading}</p>}
    </section> : ended ? <p role="status">{text.closed}</p>
      : canShowQr ? <QrCanvas url={new URL(href, origin).href} />
      : run.isPending && <p role="status">{text.loading}</p>}
    {receiving && <p role="status">{text.finishReceiving}</p>}
    {seconds > 0 && <p role="timer">{text.remaining} {clock}</p>}
    <div className="admin-actions test-qr-actions">
      {ended && <button type="button" className="btn-primary" onClick={() => setPresentedRunId(undefined)}>{text.prepareNext}</button>}
      {seconds === 0 && !ended && <button type="button" className="btn-primary" disabled={starting || run.isPending} onClick={async () => {
        setStarting(true);
        setFailed(false);
        try {
          const started = await api.startRun(slug);
          await cacheRun(started);
          const resultsKey = testResultsQueryKey(slug);
          await client.cancelQueries({ queryKey: resultsKey });
          client.setQueryData(resultsKey, {
            id: slug, title: started.test.title, demo: false, status: "running", deadlineMs: started.deadlineMs,
          } satisfies TestResults);
        } catch {
          setFailed(true);
        } finally {
          setStarting(false);
        }
      }}>{starting ? text.launching : text.launch}</button>}
      {seconds > 0 && !receiving && <button type="button" className="btn-secondary btn-danger" ref={finishTrigger}
        onClick={() => { setFinishFailed(false); confirm.current?.showModal(); }}>{text.finish}</button>}
      {canShowQr && <Link className="btn-secondary test-presentation-public" href={href}
        target={useAuthMocks ? undefined : "_blank"} rel={useAuthMocks ? undefined : "noopener"}
        aria-label={useAuthMocks ? undefined : `${text.openTest}, ${text.newTab}`}
        onClick={useAuthMocks ? close : undefined}>{demo ? text.openDemo : text.openTest}</Link>}
    </div>
    {(failed || run.isError) && <p role="alert" className="error">{text.launchFailure}</p>}
    {useAuthMocks && <p className="support">{demo ? text.demoHint : text.savedHint}</p>}
    <dialog ref={confirm} className="test-builder-dialog test-finish-dialog" aria-labelledby={finishHeadingId}
      aria-describedby={finishMessageId} onCancel={(event) => { if (finishing) event.preventDefault(); }}
      onClose={() => finishTrigger.current?.focus()}>
      <h2 id={finishHeadingId}>{text.finishTitle}</h2>
      <p>{run.data?.test.title ?? title}</p>
      <p id={finishMessageId}>{text.finishWarning(TEST_FINISH_GRACE_SECONDS)}</p>
      {finishFailed && <p role="alert" className="error">{text.finishFailure}</p>}
      <div className="admin-actions">
        <button type="button" className="btn-secondary" autoFocus disabled={finishing}
          onClick={() => confirm.current?.close()}>{text.finishCancel}</button>
        <button type="button" className="btn-secondary btn-danger" disabled={finishing}
          onClick={() => void finish()}>{finishing ? text.finishPending : text.finish}</button>
      </div>
    </dialog>
  </div>;
}

function QrCanvas({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    try {
      const target = canvas.current;
      const context = target?.getContext("2d");
      if (!target || !context) throw new Error();
      const modules = encodeQR(url, "raw", { border: 4 });
      const size = modules.length * 8;
      target.width = size;
      target.height = size;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, size, size);
      context.fillStyle = "#000";
      modules.forEach((row, y) => row.forEach((black, x) => {
        if (black) context.fillRect(x * 8, y * 8, 8, 8);
      }));
    } catch {
      queueMicrotask(() => setFailed(true));
    }
  }, [url]);

  return failed ? <p role="status">{text.qrFailure}</p>
    : <canvas ref={canvas} className="test-qr-canvas" role="img" aria-label={text.qrLabel} />;
}
