"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useId, useSyncExternalStore, type FormEvent } from "react";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import { authText } from "../../content/auth";
import { common } from "../../content/common";
import { BackLink } from "../admin/back-link";
import { authenticatedHome, authPagePath } from "./route-access";
import { replaceSession } from "./session";

const subscribeToHydration = () => () => {};
const clientIsReady = () => true;
const serverIsReady = () => false;

export function AuthForm({ next }: { next?: string }) {
  const pathname = usePathname();
  return pathname === "/login" ? <LoginFields next={next} /> : null;
}

function LoginFields({ next }: { next?: string }) {
  const ready = useSyncExternalStore(subscribeToHydration, clientIsReady, serverIsReady);
  const emailId = useId();
  const passwordId = useId();
  const router = useRouter();
  const client = useQueryClient();
  const alternate = authPagePath("/register", next);
  const login = useMutation({
    mutationFn: authApi.login,
    async onSuccess(session) {
      await replaceSession(client, session);
      router.replace(authenticatedHome(session.user.role, next));
    },
  });
  const error = login.error instanceof ApiError && login.error.code === "INVALID_CREDENTIALS"
    ? authText.invalidCredentials : authText.failure;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || login.isPending) return;
    const data = new FormData(event.currentTarget);
    login.mutate({ email: String(data.get("email") ?? ""), password: String(data.get("password") ?? "") });
  }

  return <section className="panel">
    {next && <BackLink href={next}>{common.back}</BackLink>}
    <h1>{authText.login}</h1>
    <form method="post" className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor={emailId}>{authText.email}</label>
        <input id={emailId} name="email" type="email" autoComplete="email" required disabled={!ready || login.isPending} />
      </div>
      <div className="field">
        <label htmlFor={passwordId}>{authText.password}</label>
        <input id={passwordId} name="password" type="password" autoComplete="current-password" required disabled={!ready || login.isPending} />
      </div>
      {login.isError && <p className="error" role="alert">{error}</p>}
      <button className="btn-primary" type="submit" disabled={!ready || login.isPending}>
        {login.isPending ? authText.pending : authText.signIn}
      </button>
    </form>
    <Link className="alternate" href={alternate} prefetch={false} onNavigate={(event) => {
      event.preventDefault();
      window.location.assign(alternate);
    }}>{authText.signUp}</Link>
    <Link className="alternate" href={authPagePath("/recover-password", next)} prefetch={false}>{authText.forgotPassword}</Link>
  </section>;
}
