"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import { MOCK_CONSENT_VERSION, REGISTRATION_RETRY_SECONDS, useAuthMocks } from "../../config/auth";
import { legalDocumentPath } from "../../config/legal-navigation";
import { MAX_REGISTRATION_PASSWORD_LENGTH, MIN_REGISTRATION_PASSWORD_LENGTH } from "../../config/limits";
import { authText } from "../../content/auth";
import { common } from "../../content/common";
import { legal } from "../../content/legal";
import { BackLink } from "../admin/back-link";
import { submitRegistration } from "./register-submission";
import { authenticatedHome, authPagePath } from "./route-access";
import { endSession, replaceSession } from "./session";

const queryKey = ["auth", "registration"] as const;

export function RegistrationForm({ next }: { next?: string }) {
  const pathname = usePathname();
  return pathname === "/register" ? <RegistrationSteps next={next} /> : null;
}

function RegistrationSteps({ next }: { next?: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const consentVersion = useAuthMocks ? MOCK_CONSENT_VERSION : legal.approvedVersion;
  const path = authPagePath("/register", next);
  const login = authPagePath("/login", next);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [sessionActive, setSessionActive] = useState(false);
  const [now, setNow] = useState(Date.now);
  const codeField = useRef<HTMLInputElement>(null);
  const passwordId = useId();

  const registration = useQuery({ queryKey, queryFn: authApi.getRegistration, retry: false });
  const pending = registration.data?.pending ?? false;
  const remaining = Math.max(0, Math.ceil(
    (registration.dataUpdatedAt + (registration.data?.retryAfterSeconds ?? 0) * 1000 - now) / 1000,
  ));
  useEffect(() => {
    if (!pending) return;
    codeField.current?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [pending]);

  function showPending(seconds = REGISTRATION_RETRY_SECONDS) {
    setNow(Date.now());
    client.setQueryData(queryKey, { pending: true, retryAfterSeconds: seconds });
  }

  function restart() {
    setConsent(false);
    client.setQueryData(queryKey, { pending: false, retryAfterSeconds: 0 });
  }

  function handleError(cause: unknown) {
    if (!(cause instanceof ApiError)) { setError(authText.failure); return; }
    if (cause.code === "CONSENT_VERSION_INVALID") {
      setError(authText.consentVersion);
      if (pending) cancel.mutate();
    }
    else if (cause.code === "REGISTRATION_CODE_INVALID") {
      setError(authText.codeInvalid);
      void registration.refetch();
    } else if (cause.code === "REGISTRATION_RATE_LIMITED") {
      const seconds = cause.retryAfterSeconds ?? REGISTRATION_RETRY_SECONDS;
      if (pending) showPending(seconds);
      setError(authText.resendAfter(seconds));
    } else if (cause.code === "REGISTRATION_SESSION_ACTIVE") {
      setSessionActive(true);
      setError(authText.registrationSessionActive);
    } else if (cause.code === "REGISTRATION_UNAVAILABLE") setError(authText.unavailable);
    else setError(authText.failure);
  }

  const start = useMutation({
    mutationFn: (email: string) => submitRegistration({ email, consent, next }, consentVersion, authApi.startRegistration),
    onSuccess: () => showPending(),
    onError: handleError,
  });
  const resend = useMutation({
    mutationFn: authApi.resendRegistration,
    onSuccess: () => showPending(),
    onError: handleError,
  });
  const cancel = useMutation({
    mutationFn: authApi.cancelRegistration,
    async onSuccess() {
      await client.cancelQueries({ queryKey, exact: true });
      restart();
    },
    onError: () => setError(authText.failure),
  });
  const complete = useMutation({
    mutationFn: authApi.register,
    async onSuccess({ user, next: confirmedNext }) {
      await replaceSession(client, { user });
      client.removeQueries({ queryKey, exact: true });
      router.replace(authenticatedHome(user.role, confirmedNext ?? undefined));
    },
    onError: handleError,
  });
  const logout = useMutation({
    mutationFn: () => endSession(client, authApi.logout),
    onSuccess() {
      setSessionActive(false);
      setError("");
      restart();
      void registration.refetch();
    },
    onError: handleError,
  });
  const busy = start.isPending || resend.isPending || cancel.isPending || complete.isPending || logout.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || sessionActive) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    if (pending) {
      const code = String(fields.get("code") ?? "");
      if (!/^[0-9]{6}$/u.test(code)) { setError(authText.codeFormat); return; }
      complete.mutate({ code, password: String(fields.get("password") ?? "") });
    } else if (consent && consentVersion) {
      start.mutate(String(fields.get("email") ?? ""));
    }
  }

  return <section className="panel">
    <BackLink href={login}>{common.back}</BackLink>
    <h1>{authText.register}</h1>
    {registration.isPending ? <p role="status">{common.loading}</p>
      : registration.isError ? <button type="button" className="btn-secondary" onClick={() => void registration.refetch()}>{common.retry}</button>
      : <form key={pending ? "code" : "email"} className="form" method="post" onSubmit={submit}>
        {pending ? <>
          <p role="status">{authText.codeSent}</p>
          <label className="field">{authText.code}
            <input ref={codeField} name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
              maxLength={6} required pattern="[0-9]{6}" disabled={busy || sessionActive} />
          </label>
          <div className="field">
            <label htmlFor={passwordId}>{authText.password}</label>
            <input id={passwordId} name="password" type="password" autoComplete="new-password" required aria-describedby={`${passwordId}-hint`}
              minLength={MIN_REGISTRATION_PASSWORD_LENGTH} maxLength={MAX_REGISTRATION_PASSWORD_LENGTH} disabled={busy || sessionActive} />
            <span id={`${passwordId}-hint`} className="support">{authText.passwordHint}</span>
          </div>
        </> : <>
          <label className="field">{authText.email}
            <input name="email" type="email" autoComplete="email" required disabled={busy || sessionActive} />
          </label>
          <div className="legal-notice">
            <label className="consent"><input type="checkbox" checked={consent} disabled={busy || sessionActive}
              onChange={(event) => setConsent(event.target.checked)} /><span>{legal.checkbox}</span></label>
            <p className="support">{legal.undertaking}</p>
            {consentVersion && <p className="support">{useAuthMocks ? legal.mockVersion(consentVersion) : legal.version(consentVersion)}</p>}
            <nav className="legal-links">
              <Link href={legalDocumentPath("/privacy", path)}>{legal.privacyTitle}</Link>
              <Link href={legalDocumentPath("/consent", path)}>{legal.consentTitle}</Link>
            </nav>
          </div>
          {!consentVersion && <p className="support">{authText.unavailable}</p>}
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="btn-primary" disabled={busy || sessionActive || (!pending && (!consent || !consentVersion))}>
          {start.isPending || complete.isPending ? authText.pending : pending ? authText.signUp : authText.sendCode}
        </button>
        {pending && <>
          <button type="button" className="btn-secondary" disabled={busy || sessionActive || remaining > 0}
            onClick={() => { setError(""); resend.mutate(); }}>
            {remaining ? authText.resendAfter(remaining) : authText.resendCode}
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setError(""); cancel.mutate(); }}>{authText.changeEmail}</button>
        </>}
        {sessionActive && <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => logout.mutate()}>{authText.signOut}</button>}
      </form>}
    <Link className="alternate" href={login} prefetch={false}>{authText.signIn}</Link>
  </section>;
}
