"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useSyncExternalStore } from "react";
import { useForm, useWatch } from "react-hook-form";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import { MOCK_CONSENT_VERSION, useAuthMocks } from "../../config/auth";
import { legalDocumentPath } from "../../config/legal-navigation";
import { authText } from "../../content/auth";
import { common } from "../../content/common";
import { legal } from "../../content/legal";
import { loginRequestSchema, registerRequestSchema } from "../../schemas/auth";
import { BackLink } from "../admin/back-link";
import { submitRegistration } from "./register-submission";
import { authenticatedHome, authPagePath } from "./route-access";
import { replaceSession } from "./session";

type Fields = { email: string; password: string; consent: boolean };
type AuthFormProps = { mode: "login" | "register"; next?: string };
const subscribeToHydration = () => () => {};
const clientIsReady = () => true;
const serverIsReady = () => false;

export function AuthForm(props: AuthFormProps) {
  const pathname = usePathname();
  if (pathname !== (props.mode === "login" ? "/login" : "/register")) return null;
  return <AuthFields key={props.mode} {...props} />;
}

function AuthFields({ mode, next }: AuthFormProps) {
  const ready = useSyncExternalStore(subscribeToHydration, clientIsReady, serverIsReady);
  const registration = mode === "register";
  const consentVersion = useAuthMocks ? MOCK_CONSENT_VERSION : legal.approvedVersion;
  const available = !registration || Boolean(consentVersion.trim());
  const router = useRouter();
  const client = useQueryClient();
  const inFlight = useRef(false);
  const emailId = useId();
  const passwordId = useId();
  const { register, handleSubmit, control, setError, clearErrors, formState } = useForm<Fields>({
    defaultValues: { email: "", password: "", consent: false },
  });
  const { errors, isSubmitting } = formState;
  const consent = useWatch({ control, name: "consent" });
  const alternate = authPagePath(registration ? "/login" : "/register", next);
  const registrationPath = authPagePath("/register", next);

  async function submit(fields: Fields) {
    if (!available || inFlight.current || (registration && fields.consent !== true)) return;
    clearErrors();
    const credentials = { email: fields.email, password: fields.password };
    const parsed = registration
      ? registerRequestSchema.safeParse({ ...credentials, consent: fields.consent, consentVersion })
      : loginRequestSchema.safeParse(credentials);
    if (!parsed.success) {
      const invalid = parsed.error.issues.map(({ path }) => path[0]);
      if (invalid.includes("email")) setError("email", { message: authText.emailError }, { shouldFocus: true });
      if (invalid.includes("password")) setError("password", { message: authText.passwordError }, { shouldFocus: !invalid.includes("email") });
      return;
    }
    inFlight.current = true;
    try {
      const session = registration
        ? await submitRegistration(fields, consentVersion, authApi.register)
        : await authApi.login(credentials);
      await replaceSession(client, session);
      router.replace(authenticatedHome(session.user.role, next));
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      if (code === "EMAIL_ALREADY_EXISTS") {
        setError("email", { message: authText.duplicateEmail }, { shouldFocus: true });
      } else if (code === "VALIDATION_ERROR" && error instanceof ApiError) {
        const hasEmail = error.fields.includes("email");
        const hasPassword = error.fields.includes("password");
        if (hasEmail) setError("email", { message: authText.emailError }, { shouldFocus: true });
        if (hasPassword) setError("password", { message: authText.passwordError }, { shouldFocus: !hasEmail });
        if (!hasEmail && !hasPassword) setError("root", { message: authText.failure });
      } else {
        const message = code === "INVALID_CREDENTIALS" ? authText.invalidCredentials
          : code === "CONSENT_VERSION_INVALID" ? authText.consentVersion
          : authText.failure;
        setError("root", { message });
      }
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <section className="panel">
      {registration ? <BackLink href={alternate}>{common.back}</BackLink>
        : next && <BackLink href={next}>{common.back}</BackLink>}
      <h1>{registration ? authText.register : authText.login}</h1>
      <form method="post" noValidate className="form" onSubmit={(event) => {
        const values = new FormData(event.currentTarget);
        void handleSubmit(() => submit({
          email: String(values.get("email") ?? ""),
          password: String(values.get("password") ?? ""),
          consent: values.has("consent"),
        }))(event);
      }}>
        <div className="field">
          <label htmlFor={emailId}>{authText.email}</label>
          <input id={emailId} type="email" autoComplete="email" required disabled={!ready} aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? `${emailId}-error` : undefined} {...register("email")} />
          {errors.email && <p id={`${emailId}-error`} className="error" role="alert">{errors.email.message}</p>}
        </div>
        <div className="field">
          <label htmlFor={passwordId}>{authText.password}</label>
          <input id={passwordId} type="password" autoComplete={registration ? "new-password" : "current-password"}
            required disabled={!ready} aria-invalid={Boolean(errors.password)}
            aria-describedby={[registration && `${passwordId}-hint`, errors.password && `${passwordId}-error`].filter(Boolean).join(" ") || undefined}
            {...register("password")} />
          {registration && <p id={`${passwordId}-hint`} className="support">{authText.passwordHint}</p>}
          {errors.password && <p id={`${passwordId}-error`} className="error" role="alert">{errors.password.message}</p>}
        </div>
        {registration && (
          <div className="legal-notice">
            <label className="consent">
              <input type="checkbox" disabled={!ready} {...register("consent")} />
              <span>{legal.checkbox}</span>
            </label>
            <p className="support">{legal.undertaking}</p>
            {consentVersion && <p className="support">{useAuthMocks
              ? legal.mockVersion(consentVersion) : legal.version(consentVersion)}</p>}
            <nav className="legal-links">
              <Link href={legalDocumentPath("/privacy", registrationPath)}>{legal.privacyTitle}</Link>
              <Link href={legalDocumentPath("/consent", registrationPath)}>{legal.consentTitle}</Link>
            </nav>
          </div>
        )}
        {!available && <p className="support">{authText.unavailable}</p>}
        {errors.root && <p className="error" role="alert">{errors.root.message}</p>}
        <button className="btn-primary" type="submit" disabled={!ready || !available || isSubmitting || (registration && !consent)}>
          {isSubmitting ? authText.pending : registration ? authText.signUp : authText.signIn}
        </button>
      </form>
      <Link className="alternate" href={alternate} prefetch={false} onNavigate={(event) => {
        event.preventDefault();
        window.location.assign(alternate);
      }}>
        {registration ? authText.signIn : authText.signUp}
      </Link>
    </section>
  );
}
