"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { authApi } from "../../api/auth";
import { useAuthMocks } from "../../config/auth";
import { RESPONDENT_SEARCH_PATH } from "../../config/test-flow";
import { adminText } from "../../content/admin-events";
import { authText } from "../../content/auth";
import { testBuilderText } from "../../content/test-builder";
import { testFlowText } from "../../content/test-flow";
import { endSession } from "../auth/session";

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const [state, setState] = useState<"idle" | "pending" | "error">("idle");

  async function logout() {
    setState("pending");
    try {
      await endSession(client, authApi.logout);
      client.removeQueries({ queryKey: ["admin"] });
      router.replace("/login");
      router.refresh();
    } catch {
      setState("error");
    }
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <details className="admin-menu">
          <summary>{adminText.navigation}</summary>
          <nav aria-label={adminText.navigation}>
            <Link href="/admin/events" aria-current={pathname.startsWith("/admin/events") ? "page" : undefined}>{adminText.events}</Link>
            <Link href="/admin/questions" aria-current={pathname.startsWith("/admin/questions") ? "page" : undefined}>{adminText.questions}</Link>
            {useAuthMocks && <Link href="/admin/tests" aria-current={pathname.startsWith("/admin/tests") ? "page" : undefined}>{testBuilderText.section}</Link>}
            {useAuthMocks && <Link href={RESPONDENT_SEARCH_PATH} aria-current={pathname === RESPONDENT_SEARCH_PATH ? "page" : undefined}>{testFlowText.respondents}</Link>}
          </nav>
        </details>
        <nav className="admin-desktop-nav" aria-label={adminText.navigation}>
          <Link href="/admin/events" aria-current={pathname.startsWith("/admin/events") ? "page" : undefined}>{adminText.events}</Link>
          <Link href="/admin/questions" aria-current={pathname.startsWith("/admin/questions") ? "page" : undefined}>{adminText.questions}</Link>
          {useAuthMocks && <Link href="/admin/tests" aria-current={pathname.startsWith("/admin/tests") ? "page" : undefined}>{testBuilderText.section}</Link>}
          {useAuthMocks && <Link href={RESPONDENT_SEARCH_PATH} aria-current={pathname === RESPONDENT_SEARCH_PATH ? "page" : undefined}>{testFlowText.respondents}</Link>}
        </nav>
        {state === "error" && <p className="error" role="alert">{authText.failure}</p>}
        <button type="button" className="secondary" onClick={logout} disabled={state === "pending"}>
          {state === "pending" ? authText.signingOut : authText.signOut}
        </button>
      </aside>
      <div className="admin-main">{children}</div>
    </div>
  );
}
