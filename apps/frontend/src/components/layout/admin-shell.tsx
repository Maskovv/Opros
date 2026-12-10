"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { authApi } from "../../api/auth";
import { ADMIN_TESTS_PATH } from "../../config/results";
import { RESPONDENT_SEARCH_PATH } from "../../config/test-flow";
import { isTestLaunchPath } from "../../config/test-launch";
import { adminText } from "../../content/admin-events";
import { authText } from "../../content/auth";
import { testBuilderText } from "../../content/test-builder";
import { testFlowText } from "../../content/test-flow";
import { endSession } from "../auth/session";

const sections = [
  { path: "/admin/events", title: adminText.events },
  { path: "/admin/questions", title: adminText.questions },
  { path: ADMIN_TESTS_PATH, title: testBuilderText.section },
  { path: RESPONDENT_SEARCH_PATH, title: testFlowText.respondents },
];

function Navigation({ pathname, className }: { pathname: string; className?: string }) {
  return <nav className={className} aria-label={adminText.navigation}>
    {sections.map(({ path, title }) => <Link key={path} href={path}
      aria-current={pathname === path || pathname.startsWith(`${path}/`) ? "page" : undefined}>{title}</Link>)}
  </nav>;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const [state, setState] = useState<"idle" | "pending" | "error">("idle");

  async function logout() {
    setState("pending");
    try {
      await endSession(client, authApi.logout);
      setState("idle");
      router.replace("/login");
      router.refresh();
    } catch {
      setState("error");
    }
  }

  if (isTestLaunchPath(pathname)) return children;

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <details className="admin-menu">
          <summary>{adminText.navigation}</summary>
          <Navigation pathname={pathname} />
        </details>
        <Navigation pathname={pathname} className="admin-desktop-nav" />
        {state === "error" && <p className="error" role="alert">{authText.failure}</p>}
        <button type="button" className="btn-secondary btn-quiet" onClick={logout} disabled={state === "pending"}>
          {state === "pending" ? authText.signingOut : authText.signOut}
        </button>
      </aside>
      <div className="admin-main">{children}</div>
    </div>
  );
}
