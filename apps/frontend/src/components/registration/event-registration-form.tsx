"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ApiError } from "../../api/client";
import { registrationsApi } from "../../api/registrations";
import { MOCK_CONSENT_VERSION, useAuthMocks } from "../../config/auth";
import { legal } from "../../content/legal";
import { registrationText as text } from "../../content/registration";
import { adminText } from "../../content/admin-events";
import { common } from "../../content/common";
import { legalDocumentPath } from "../../config/legal-navigation";
import type { RegistrationForm } from "../../types/registration";
import { BackLink } from "../admin/back-link";
import { submitEventRegistration } from "./validate-registration";

type FormValues = { fields: string[]; consent: boolean };

function unavailableMessage(error: unknown) {
  if (!(error instanceof ApiError)) return;
  if (error.code === "EVENT_NOT_FOUND") return text.notFound;
  if (error.code === "REGISTRATION_CLOSED") return text.closed;
}

export function EventRegistration({ slug, preview }: { slug: string; preview?: boolean }) {
  const query = useQuery({
    queryKey: ["event-registration-form", slug],
    queryFn: () => registrationsApi.getForm(slug),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  let content: ReactNode;
  if (query.isPending) content = <p role="status">{text.loading}</p>;
  if (query.isError) {
    const unavailable = unavailableMessage(query.error);
    content = <>
        <h1>{text.heading}</h1>
        <p role="alert">{unavailable ?? text.loadFailed}</p>
        {!unavailable && <button type="button" className="btn-primary" onClick={() => void query.refetch()}>{text.retry}</button>}
      </>;
  }
  if (query.isSuccess) content = <RegistrationFields slug={slug} form={query.data} preview={preview} />;
  return <section className="panel">
    <BackLink href={preview ? "/admin/events" : "/"}>{preview ? adminText.backToEvents : common.home}</BackLink>
    {content}
  </section>;
}

function RegistrationFields({ slug, form, preview }: { slug: string; form: RegistrationForm; preview?: boolean }) {
  const version = useAuthMocks ? MOCK_CONSENT_VERSION : legal.approvedVersion;
  const available = Boolean(version.trim());
  const inFlight = useRef(false);
  const [registered, setRegistered] = useState(false);
  const { control, register, handleSubmit, setError, clearErrors, reset, formState } = useForm<FormValues>({
    defaultValues: { fields: form.fields.map(() => ""), consent: false },
  });
  const consent = useWatch({ control, name: "consent" });
  const { errors, isSubmitting } = formState;

  function markFields(messages: ReadonlyMap<string, string>) {
    let first = true;
    form.fields.forEach(({ key }, index) => {
      const message = messages.get(key);
      if (!message) return;
      setError(`fields.${index}`, { message }, { shouldFocus: first });
      first = false;
    });
    return !first;
  }

  async function submit(input: FormValues) {
    if (!available || input.consent !== true || inFlight.current) return;
    inFlight.current = true;
    clearErrors();
    try {
      const entries = form.fields.map(({ key }, index) => [key, input.fields[index] ?? ""]);
      const result = await submitEventRegistration(
        form.fields, Object.fromEntries(entries), input.consent, version,
        (payload) => registrationsApi.register(slug, payload),
      );
      if (result.success) {
        reset();
        setRegistered(true);
        return;
      }
      const messages = new Map(Object.entries(result.errors).map(([key, code]) => [key, text.fieldErrors[code]]));
      if (!markFields(messages)) setError("root", { message: text.failure });
    } catch (error) {
      if (error instanceof ApiError && error.code === "VALIDATION_ERROR"
        && markFields(new Map(error.fields.map((key) => [key, text.invalid])))) return;
      const message = error instanceof ApiError && error.code === "CONSENT_VERSION_INVALID"
        ? text.consentVersion : unavailableMessage(error) ?? text.failure;
      setError("root", { message });
    } finally {
      inFlight.current = false;
    }
  }

  if (registered) {
    return <div role="status"><h1>{text.success}</h1><p>{form.title}</p></div>;
  }

  const currentPath = `/e/${encodeURIComponent(slug)}${preview ? "?preview=events" : ""}`;
  return (
    <>
      <h1>{text.heading}</h1>
      <p>{form.title}</p>
      <form method="post" noValidate className="form" onSubmit={(event) => { void handleSubmit(submit)(event); }}>
        {form.fields.map(({ key, label, type, required }, index) => {
          const id = `event-field-${index}`;
          const error = errors.fields?.[index];
          return (
            <div className="field" key={key}>
              <label htmlFor={id}>{label}{!required && <span className="support"> ({text.optional})</span>}</label>
              <input id={id} type={type} required={required} aria-invalid={Boolean(error)}
                aria-describedby={error ? `${id}-error` : undefined} {...register(`fields.${index}`)} />
              {error && <p id={`${id}-error`} className="error" role="alert">{error.message}</p>}
            </div>
          );
        })}
        <div className="legal-notice">
          <label className="consent">
            <input type="checkbox" {...register("consent")} />
            <span>{legal.checkbox}</span>
          </label>
          <p className="support">{legal.undertaking}</p>
          {version && <p className="support">{useAuthMocks ? legal.mockVersion(version) : legal.version(version)}</p>}
          <nav className="legal-links">
            <Link href={legalDocumentPath("/privacy", currentPath)}>{legal.privacyTitle}</Link>
            <Link href={legalDocumentPath("/consent", currentPath)}>{legal.consentTitle}</Link>
          </nav>
        </div>
        {!available && <p className="support">{text.unavailable}</p>}
        {errors.root && <p className="error" role="alert">{errors.root.message}</p>}
        <button type="submit" className="btn-primary" disabled={!available || !consent || isSubmitting}>
          {isSubmitting ? text.pending : text.submit}
        </button>
      </form>
    </>
  );
}
