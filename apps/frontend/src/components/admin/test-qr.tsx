"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import encodeQR from "qr";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { DEMO_TEST_SLUG, PUBLIC_TEST_PATH } from "../../config/test-flow";
import { useAuthMocks } from "../../config/auth";
import { testResultsQueryKey } from "../../config/results";
import { testFlowText as text } from "../../content/test-flow";
import type { TestFlowApi } from "../../types/test-flow";
import type { TestResults } from "../../types/results";
import { getRemainingSeconds } from "../test-flow/attempt-state";

const subscribe = () => () => {};
const currentOrigin = () => window.location.origin;
const serverOrigin = () => "";

export function TestQr({ slug, title, api }: { slug: string; title: string; api: TestFlowApi }) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const origin = useSyncExternalStore(subscribe, currentOrigin, serverOrigin);
  const demo = slug === DEMO_TEST_SLUG;
  const href = `${PUBLIC_TEST_PATH}/${slug}`;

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
      <div className="test-presentation-content" ref={content}>
        {open && origin && <Presentation api={api} slug={slug} title={title} headingId={headingId}
          url={new URL(href, origin).href} href={href} demo={demo} close={close} />}
      </div>
    </dialog>
  </>;
}

function Presentation({ api, slug, title, headingId, url, href, demo, close }: {
  api: TestFlowApi; slug: string; title: string; headingId: string; url: string; href: string; demo: boolean; close: () => void;
}) {
  const client = useQueryClient();
  const key = ["test-run", slug];
  const run = useQuery({ queryKey: key, queryFn: () => api.getRun(slug), retry: false });
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, []);
  const seconds = run.data ? getRemainingSeconds(run.data.deadlineMs, now) : 0;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return <div className="test-presentation-body">
    <button type="button" className="btn-secondary btn-quiet test-presentation-exit" autoFocus onClick={close}>{text.closePresentation}</button>
    <h2 id={headingId}>{seconds > 0 ? run.data?.test.title : title}</h2>
    <QrCanvas url={url} />
    {seconds > 0 && <p role="timer">{text.remaining} {clock}</p>}
    <div className="admin-actions test-qr-actions">
      {seconds === 0 && <button type="button" className="btn-primary" disabled={starting || run.isPending} onClick={async () => {
        setStarting(true);
        setFailed(false);
        try {
          const started = await api.startRun(slug);
          client.setQueryData(key, started);
          const resultsKey = testResultsQueryKey(slug);
          await client.cancelQueries({ queryKey: resultsKey });
          client.setQueryData(resultsKey, {
            id: slug, title: started.test.title, demo: false, status: "running", deadlineMs: started.deadlineMs,
          } satisfies TestResults);
          setNow(Date.now());
        } catch {
          setFailed(true);
        } finally {
          setStarting(false);
        }
      }}>{starting ? text.launching : text.launch}</button>}
      <Link className="btn-secondary test-presentation-public" href={href} onClick={close}>{demo ? text.openDemo : text.openTest}</Link>
    </div>
    {(failed || run.isError) && <p role="alert" className="error">{text.launchFailure}</p>}
    {useAuthMocks && <p className="support">{demo ? text.demoHint : text.savedHint}</p>}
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
