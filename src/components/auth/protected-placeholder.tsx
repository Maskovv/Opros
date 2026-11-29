"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { authApi } from "../../api/auth";
import { authText } from "../../content/auth";
import { endSession } from "./session";

export function ProtectedPlaceholder({ heading, status }: { heading: string; status: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const [state, setState] = useState<"idle" | "pending" | "error">("idle");

  async function logout() {
    setState("pending");
    try {
      await endSession(client, authApi.logout);
      router.replace("/login");
      router.refresh();
    } catch {
      setState("error");
    }
  }

  return (
    <section className="panel">
      <h1>{heading}</h1>
      <p className="support">{status}</p>
      {state === "error" && <p role="alert" className="error">{authText.failure}</p>}
      <button type="button" className="primary" disabled={state === "pending"} onClick={logout}>
        {state === "pending" ? authText.signingOut : authText.signOut}
      </button>
    </section>
  );
}
