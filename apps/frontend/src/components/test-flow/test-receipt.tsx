"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { authApi } from "../../api/auth";
import { testFlowApi } from "../../api/test-flow";
import { TEST_RECEIPT_PATH } from "../../config/test-flow";
import { authText } from "../../content/auth";
import { testFlowText as text } from "../../content/test-flow";
import { endSession, useSession } from "../auth/session";

const subscribe = () => () => {};
const hasReceipt = () => testFlowApi.hasReceipt();
const getServerReceipt = () => false;

export function TestReceipt() {
  const pathname = usePathname();
  return pathname === TEST_RECEIPT_PATH ? <ReceiptContent /> : null;
}

function ReceiptContent() {
  const received = useSyncExternalStore(subscribe, hasReceipt, getServerReceipt);
  if (received && testFlowApi.hasGuestReceipt()) return <section className="panel"><h1>{text.thanks}</h1></section>;
  return received ? <TestCompletion /> : <section className="panel"><h1>{text.receiptMissing}</h1></section>;
}

function TestCompletion() {
  const client = useQueryClient();
  const session = useSession(true);
  const logout = useMutation({ mutationFn: () => endSession(client, authApi.logout) });

  return <section className="panel">
    <h1>{text.thanks}</h1>
    {logout.isSuccess && <p role="status">{text.signedOut}</p>}
    {logout.isError && <p className="error" role="alert">{authText.failure}</p>}
    {session.data && <button type="button" className="btn-secondary test-receipt-exit"
      disabled={logout.isPending} onClick={() => logout.mutate()}>
      {logout.isPending ? authText.signingOut : text.signOut}
    </button>}
  </section>;
}
