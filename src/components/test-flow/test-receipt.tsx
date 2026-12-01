"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { testFlowApi } from "../../api/test-flow";
import { TEST_RECEIPT_PATH } from "../../config/test-flow";
import { testFlowText as text } from "../../content/test-flow";

const subscribe = () => () => {};
const hasReceipt = () => testFlowApi?.hasReceipt() ?? false;
const getServerReceipt = () => false;

export function TestReceipt() {
  const pathname = usePathname();
  return pathname === TEST_RECEIPT_PATH ? <ReceiptContent /> : null;
}

function ReceiptContent() {
  const received = useSyncExternalStore(subscribe, hasReceipt, getServerReceipt);
  return <section className="panel">
    <h1>{received ? text.thanks : text.receiptMissing}</h1>
  </section>;
}
