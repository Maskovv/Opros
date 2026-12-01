"use client";

import Link from "next/link";
import encodeQR from "qr";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DEMO_TEST_SLUG, PUBLIC_TEST_PATH } from "../../config/test-flow";
import { testFlowText as text } from "../../content/test-flow";

const subscribe = () => () => {};
const currentOrigin = () => window.location.origin;
const serverOrigin = () => "";

export function TestQr({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const origin = useSyncExternalStore(subscribe, currentOrigin, serverOrigin);
  const demo = slug === DEMO_TEST_SLUG;
  const href = `${PUBLIC_TEST_PATH}/${slug}`;

  return <details className="test-qr" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{demo ? text.showDemoQr : text.showQr}</summary>
    {open && origin && <div className="test-qr-content">
      <QrCanvas url={new URL(href, origin).href} />
      <Link className="secondary admin-back-link" href={href}>{demo ? text.openDemo : text.openTest}</Link>
      <p className="support">{demo ? text.demoHint : text.savedHint}</p>
    </div>}
  </details>;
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
