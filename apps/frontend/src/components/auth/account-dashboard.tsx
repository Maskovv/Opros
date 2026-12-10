"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authApi } from "../../api/auth";
import { getDashboard } from "../../api/dashboard";
import { PUBLIC_TEST_PATH } from "../../config/test-flow";
import { authText } from "../../content/auth";
import { common } from "../../content/common";
import { endSession } from "./session";

export function AccountDashboard() {
  const router = useRouter();
  const client = useQueryClient();
  const dashboard = useQuery({ queryKey: ["account", "dashboard"], queryFn: getDashboard, retry: false });
  const [logoutState, setLogoutState] = useState<"idle" | "pending" | "error">("idle");

  async function logout() {
    setLogoutState("pending");
    try {
      await endSession(client, authApi.logout);
      setLogoutState("idle");
      router.replace("/login");
      router.refresh();
    } catch {
      setLogoutState("error");
    }
  }

  return <section className="panel account-panel">
    <header className="admin-heading">
      <h1>{authText.account}</h1>
      <button type="button" className="btn-secondary" disabled={logoutState === "pending"} onClick={logout}>
        {logoutState === "pending" ? authText.signingOut : authText.signOut}
      </button>
    </header>
    {logoutState === "error" && <p role="alert" className="error">{authText.failure}</p>}
    {dashboard.isPending && <p role="status">{common.loading}</p>}
    {dashboard.isError && <div>
      <p role="alert" className="error">{authText.dashboardFailure}</p>
      <button type="button" className="btn-secondary" onClick={() => void dashboard.refetch()}>{common.retry}</button>
    </div>}
    {dashboard.data && <>
      <DashboardList heading={authText.myEvents} empty={authText.noEvents} path="/e" items={dashboard.data.events} />
      <DashboardList heading={authText.myTests} empty={authText.noTests} path={PUBLIC_TEST_PATH} items={dashboard.data.tests} />
    </>}
  </section>;
}

function DashboardList({ heading, empty, path, items }: {
  heading: string; empty: string; path: string; items: { slug: string; title: string }[];
}) {
  return <section className="account-list">
    <h2>{heading}</h2>
    {items.length > 0 ? <ul>
      {items.map(({ slug, title }) => <li key={slug}><Link href={`${path}/${slug}`}>{title}</Link></li>)}
    </ul> : <p className="support">{empty}</p>}
  </section>;
}
