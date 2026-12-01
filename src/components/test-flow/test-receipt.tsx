"use client";

import { usePathname } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { testFlowApi } from "../../api/test-flow";
import { TEST_RECEIPT_PATH } from "../../config/test-flow";
import { testFlowText as text } from "../../content/test-flow";

const subscribe = () => () => {};
const getCode = () => testFlowApi?.getReceipt()?.code ?? null;
const getServerCode = () => null;

export function TestReceipt() {
  const pathname = usePathname();
  return pathname === TEST_RECEIPT_PATH ? <ReceiptContent /> : null;
}

function ReceiptContent() {
  const code = useSyncExternalStore(subscribe, getCode, getServerCode);
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      if (!code || !navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(code);
      setMessage(text.copied);
    } catch {
      input.current?.focus();
      input.current?.select();
      setMessage(text.manualCopy);
    }
  }

  return <section className="panel">
    <h1>{text.thanks}</h1>
    {code ? <>
      <label className="field test-flow-code">{text.codeLabel}
        <input type="text" ref={input} readOnly value={code} autoComplete="off" />
      </label>
      <button type="button" className="primary" onClick={() => void copy()}>{text.copy}</button>
      {message && <p role="status">{message}</p>}
    </> : <p>{text.codeAbsent}</p>}
  </section>;
}
