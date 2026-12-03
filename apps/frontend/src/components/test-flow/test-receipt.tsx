"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { testFlowApi } from "../../api/test-flow";
import { TEST_RECEIPT_PATH } from "../../config/test-flow";
import { testFlowText as text } from "../../content/test-flow";
import { common } from "../../content/common";
import { BackLink } from "../admin/back-link";

const subscribe = () => () => {};
const hasReceipt = () => testFlowApi.hasReceipt();
const getServerReceipt = () => false;

export function TestReceipt() {
  const pathname = usePathname();
  return pathname === TEST_RECEIPT_PATH ? <ReceiptContent /> : null;
}

function ReceiptContent() {
  const received = useSyncExternalStore(subscribe, hasReceipt, getServerReceipt);
  return <section className="panel">
    <BackLink href="/me">{common.account}</BackLink>
    <h1>{received ? text.thanks : text.receiptMissing}</h1>
  </section>;
}
