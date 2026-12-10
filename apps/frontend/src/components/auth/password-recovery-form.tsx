"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import { MOCK_CONSENT_VERSION, REGISTRATION_RETRY_SECONDS, useAuthMocks } from "../../config/auth";
import { legalDocumentPath } from "../../config/legal-navigation";
import { MIN_REGISTRATION_PASSWORD_LENGTH, MAX_REGISTRATION_PASSWORD_LENGTH } from "../../config/limits";
import { authText } from "../../content/auth";
import { common } from "../../content/common";
import { legal } from "../../content/legal";
import { registerRequestSchema } from "../../schemas/auth";
import { BackLink } from "../admin/back-link";
import { authPagePath } from "./route-access";
import { endSession, replaceSession } from "./session";

const queryKey = ["auth", "password-recovery"] as const;
const empty = { pending: false, retryAfterSeconds: 0 };

export function PasswordRecoveryForm({ next }: { next?: string }) {
  const client = useQueryClient();
  const status = useQuery({ queryKey, queryFn: authApi.getPasswordRecovery, retry: false });
  const pending = status.data?.pending ?? false;
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [activeSession, setActiveSession] = useState(false);
  const [now, setNow] = useState(Date.now);
  const codeInput = useRef<HTMLInputElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const consentVersion = useAuthMocks ? MOCK_CONSENT_VERSION : legal.approvedVersion;
  const login = authPagePath("/login", next);
  const recovery = authPagePath("/recover-password", next);
  const remaining = Math.max(0, Math.ceil(
    (status.dataUpdatedAt + (status.data?.retryAfterSeconds ?? 0) * 1000 - now) / 1000,
  ));

  useEffect(() => {
    if (!pending) return;
    codeInput.current?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [pending]);
  useEffect(() => { if (done) resultHeading.current?.focus(); }, [done]);

  function showPending(seconds = REGISTRATION_RETRY_SECONDS) {
    setNow(Date.now());
    client.setQueryData(queryKey, { pending: true, retryAfterSeconds: seconds });
  }

  function handleError(cause: unknown) {
    if (!(cause instanceof ApiError)) { setError(authText.failure); return; }
    if (cause.code === "PASSWORD_RECOVERY_CODE_INVALID") {
      setError(authText.codeInvalid);
      void status.refetch();
    } else if (cause.code === "REGISTRATION_RATE_LIMITED") {
      const seconds = cause.retryAfterSeconds ?? REGISTRATION_RETRY_SECONDS;
      if (pending) showPending(seconds);
      setError(authText.resendAfter(seconds));
    } else if (cause.code === "CONSENT_VERSION_INVALID") {
      setError(authText.consentVersion);
      setConsent(false);
      if (pending) cancel.mutate();
    } else if (cause.code === "PASSWORD_RECOVERY_SESSION_ACTIVE") {
      setActiveSession(true);
      setError(authText.recoverySessionActive);
    } else if (cause.code === "PASSWORD_RECOVERY_UNAVAILABLE") setError(authText.recoveryUnavailable);
    else setError(authText.failure);
  }

  const start = useMutation({
    mutationFn: (email: string) => authApi.startPasswordRecovery({ email, consent: true, consentVersion }),
    onSuccess: () => showPending(),
    onError: handleError,
  });
  const resend = useMutation({ mutationFn: authApi.resendPasswordRecovery, onSuccess: () => showPending(), onError: handleError });
  const cancel = useMutation({
    mutationFn: authApi.cancelPasswordRecovery,
    async onSuccess() {
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, empty);
      setConsent(false);
    },
    onError: () => setError(authText.failure),
  });
  const complete = useMutation({
    mutationFn: authApi.completePasswordRecovery,
    async onSuccess() {
      await replaceSession(client, null);
      client.setQueryData(queryKey, empty);
      setDone(true);
    },
    onError: handleError,
  });
  const logout = useMutation({
    mutationFn: () => endSession(client, authApi.logout),
    onSuccess() {
      setActiveSession(false);
      setError("");
      void status.refetch();
    },
    onError: handleError,
  });
  const busy = start.isPending || resend.isPending || cancel.isPending || complete.isPending || logout.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || activeSession) return;
    setError("");
    const data = new FormData(event.currentTarget);
    if (!pending) {
      if (consent && consentVersion) start.mutate(String(data.get("email") ?? ""));
      return;
    }
    const password = String(data.get("password") ?? "");
    if (password !== data.get("repeatPassword")) { setError(authText.passwordsMismatch); return; }
    const parsed = registerRequestSchema.safeParse({ code: data.get("code"), password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.path[0] === "code" ? authText.codeFormat : authText.passwordError);
      return;
    }
    complete.mutate(parsed.data);
  }

  if (done) return <section className="panel">
    <h1 ref={resultHeading} tabIndex={-1}>{authText.passwordChanged}</h1>
    <Link className="btn-primary" href={login}>{authText.signIn}</Link>
  </section>;

  return <section className="panel">
    <BackLink href={login}>{common.back}</BackLink>
    <h1>{authText.recovery}</h1>
    {status.isPending ? <p role="status">{common.loading}</p>
      : status.isError ? <button type="button" className="btn-secondary" onClick={() => void status.refetch()}>{common.retry}</button>
      : <form key={pending ? "code" : "email"} className="form" method="post" onSubmit={submit}>
        {pending ? <>
          <p role="status">{authText.recoverySent}</p>
          <label className="field">{authText.code}
            <input ref={codeInput} name="code" inputMode="numeric" autoComplete="one-time-code"
              maxLength={6} pattern="[0-9]{6}" required disabled={busy || activeSession} />
          </label>
          <label className="field">{authText.newPassword}
            <input name="password" type="password" autoComplete="new-password" required
              minLength={MIN_REGISTRATION_PASSWORD_LENGTH} maxLength={MAX_REGISTRATION_PASSWORD_LENGTH} disabled={busy || activeSession} />
          </label>
          <p className="support">{authText.passwordHint}</p>
          <label className="field">{authText.repeatPassword}
            <input name="repeatPassword" type="password" autoComplete="new-password" required disabled={busy || activeSession} />
          </label>
        </> : <>
          <label className="field">{authText.email}
            <input name="email" type="email" autoComplete="email" required disabled={busy || activeSession} />
          </label>
          <div className="legal-notice">
            <label className="consent">
              <input type="checkbox" checked={consent} disabled={busy || activeSession} onChange={(event) => setConsent(event.target.checked)} />
              <span>{legal.checkbox}</span>
            </label>
            <p className="support">{legal.undertaking}</p>
            <nav className="legal-links">
              <Link href={legalDocumentPath("/privacy", recovery)}>{legal.privacyTitle}</Link>
              <Link href={legalDocumentPath("/consent", recovery)}>{legal.consentTitle}</Link>
            </nav>
          </div>
          {!consentVersion && <p className="support">{authText.recoveryUnavailable}</p>}
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="btn-primary" disabled={busy || activeSession || (!pending && (!consent || !consentVersion))}>
          {start.isPending || complete.isPending ? authText.pending : pending ? authText.changePassword : authText.sendCode}
        </button>
        {pending && <>
          <button type="button" className="btn-secondary" disabled={busy || activeSession || remaining > 0}
            onClick={() => { setError(""); resend.mutate(); }}>
            {remaining ? authText.resendAfter(remaining) : authText.resendCode}
          </button>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => { setError(""); cancel.mutate(); }}>{authText.changeEmail}</button>
        </>}
        {activeSession && <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => logout.mutate()}>{authText.signOut}</button>}
      </form>}
  </section>;
}
