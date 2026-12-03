"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { adminEventsApi } from "../../api/admin-events";
import { ApiError } from "../../api/client";
import { adminText as text } from "../../content/admin-events";
import { saveAdminEventFormSchema } from "../../schemas/admin-events";
import type { AdminEventForm } from "../../types/admin-events";
import { AdminIcon } from "./admin-icon";
import { BackLink } from "./back-link";
import { moveField, nextField } from "./form-fields";

type Field = AdminEventForm["fields"][number];

export function EventFormEditor({ id }: { id: string }) {
  const event = useQuery({ queryKey: ["admin", "event", id], queryFn: () => adminEventsApi.get(id), retry: false });
  const form = useQuery({ queryKey: ["admin", "event-form", id], queryFn: () => adminEventsApi.getForm(id), retry: false, refetchOnWindowFocus: false });

  return (
    <section className="admin-surface">
      <BackLink href="/admin/events">{text.backToEvents}</BackLink>
      <h1>{text.form}</h1>
      {event.data && <p>{event.data.title}</p>}
      {(event.isPending || form.isPending) && <p role="status">{text.loading}</p>}
      {(event.isError || form.isError) && <>
        <p role="alert">{[event.error, form.error].some((error) => error instanceof ApiError && error.code === "EVENT_NOT_FOUND") ? text.notFound : text.failure}</p>
        <button className="btn-secondary" type="button" onClick={() => { void event.refetch(); void form.refetch(); }}>{text.retry}</button>
      </>}
      {event.data && form.data && <FormDraft id={id} eventTitle={event.data.title} initial={form.data} />}
    </section>
  );
}

function FormDraft({ id, eventTitle, initial }: { id: string; eventTitle: string; initial: AdminEventForm }) {
  const client = useQueryClient();
  const formId = useId();
  const deletePromptId = `${formId}-delete`;
  const [draft, setDraft] = useState(initial);
  const [removing, setRemoving] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [hasSavedForm, setHasSavedForm] = useState(Boolean(initial.fields.length));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<"saved" | "deleted" | "conflict" | "invalid" | "error" | null>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const cancelDeleteButton = useRef<HTMLButtonElement>(null);
  const restoreDeleteFocus = useRef(false);

  useEffect(() => {
    if (confirmDelete) {
      cancelDeleteButton.current?.focus();
    } else if (restoreDeleteFocus.current) {
      restoreDeleteFocus.current = false;
      deleteTrigger.current?.focus();
    }
  }, [confirmDelete]);

  function updateFields(update: (fields: Field[]) => Field[]) {
    setDraft((current) => ({ ...current, fields: update(current.fields) }));
    if (feedback !== "conflict") setFeedback(null);
  }

  function updateField(key: string, change: Partial<Field>) {
    updateFields((fields) => fields.map((item) => item.key === key ? { ...item, ...change } : item));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const parsed = saveAdminEventFormSchema.safeParse({
      ...draft,
      fields: draft.fields.map((field) => ({ ...field, label: field.label.trim() })),
    });
    if (!parsed.success) { setFeedback("invalid"); return; }
    setPending(true);
    setFeedback(null);
    try {
      const saved = await adminEventsApi.saveForm(id, parsed.data);
      setDraft(saved);
      setHasSavedForm(Boolean(saved.fields.length));
      client.setQueryData(["admin", "event-form", id], saved);
      await client.invalidateQueries({ queryKey: ["event-registration-form"] });
      setFeedback("saved");
    } catch (error) {
      setFeedback(error instanceof ApiError && error.code === "FORM_VERSION_CONFLICT" ? "conflict" : "error");
    } finally {
      setPending(false);
    }
  }

  async function deleteForm() {
    if (pending) return;
    setPending(true);
    setConfirmDelete(false);
    setFeedback(null);
    try {
      const deleted = await adminEventsApi.deleteForm(id, draft.version);
      setDraft(deleted);
      setHasSavedForm(false);
      setRemoving(null);
      client.setQueryData(["admin", "event-form", id], deleted);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin", "event", id] }),
        client.invalidateQueries({ queryKey: ["admin", "events"] }),
        client.invalidateQueries({ queryKey: ["event-registration-form"] }),
      ]);
      setFeedback("deleted");
    } catch (error) {
      setFeedback(error instanceof ApiError && error.code === "FORM_VERSION_CONFLICT" ? "conflict" : "error");
    } finally {
      setPending(false);
    }
  }

  async function loadLatest() {
    setPending(true);
    try {
      const current = await adminEventsApi.getForm(id);
      setDraft(current);
      setHasSavedForm(Boolean(current.fields.length));
      client.setQueryData(["admin", "event-form", id], current);
      setFeedback(null);
    } catch {
      setFeedback("error");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="admin-editor admin-event-form" method="post" noValidate onSubmit={(event) => void save(event)}>
      <fieldset disabled={pending} className="admin-fieldset">
        {!draft.fields.length && <p>{text.noFields}</p>}
        {draft.fields.map((field, index) => {
          const invalidLabel = feedback === "invalid" && !field.label.trim();
          const fieldErrorId = `${formId}-field-${field.key}-error`;
          return (
            <div className="admin-field-row admin-event-field-card" key={field.key}
              onDragOver={(event) => { if (dragged) event.preventDefault(); }}
              onDrop={(event) => {
                if (!dragged || pending) return;
                event.preventDefault();
                updateFields((fields) => moveField(fields, fields.findIndex(({ key }) => key === dragged), index));
                setDragged(null);
              }}>
              <label>{text.fieldLabel}<input required value={field.label} aria-invalid={invalidLabel}
                aria-describedby={invalidLabel ? fieldErrorId : undefined}
                onChange={(event) => updateField(field.key, { label: event.target.value })} /></label>
              {invalidLabel && <p id={fieldErrorId} className="error">{text.fieldLabelRequired}</p>}
              <label>{text.fieldType}<select value={field.type}
                onChange={(event) => updateField(field.key, { type: event.target.value as Field["type"] })}>
                {Object.entries(text.fieldTypes).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
              </select></label>
              <label className="admin-check"><input type="checkbox" checked={field.required}
                onChange={(event) => updateField(field.key, { required: event.target.checked })} />{text.required}</label>
              <div className="admin-actions">
                <span className="admin-drag" draggable={!pending} onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", field.key);
                  setDragged(field.key);
                }} onDragEnd={() => setDragged(null)}><AdminIcon name="grip" />{text.drag}</span>
                <button type="button" className="btn-secondary" disabled={index === 0}
                  onClick={() => updateFields((fields) => moveField(fields, index, index - 1))}>{text.up}</button>
                <button type="button" className="btn-secondary" disabled={index === draft.fields.length - 1}
                  onClick={() => updateFields((fields) => moveField(fields, index, index + 1))}>{text.down}</button>
                <button type="button" className="btn-secondary btn-danger" onClick={() => setRemoving(field.key)}>{text.remove}</button>
              </div>
              {removing === field.key && <div className="admin-confirm">
                <p>{text.deleteField(field.label || text.unnamed)}</p>
                <div className="admin-actions">
                  <button type="button" className="btn-secondary btn-danger" onClick={() => {
                    updateFields((fields) => fields.filter(({ key }) => key !== field.key));
                    setRemoving(null);
                  }}>{text.remove}</button>
                  <button type="button" className="btn-secondary" onClick={() => setRemoving(null)}>{text.cancel}</button>
                </div>
              </div>}
            </div>
          );
        })}
        <div className="admin-actions admin-event-form-save">
          <button className="btn-primary" disabled={feedback === "conflict"}>{pending ? text.saving : text.save}</button>
          <button className="btn-secondary" type="button" onClick={() => updateFields((fields) => [...fields, nextField()])}>{text.addField}</button>
        </div>
        {hasSavedForm && <div className="admin-event-form-danger">
          {confirmDelete
            ? <div className="admin-confirm" role="group" aria-labelledby={deletePromptId}>
              <p id={deletePromptId}>{text.deleteFormPrompt(eventTitle)}</p>
              <div className="admin-actions">
                <button type="button" className="btn-secondary btn-danger" onClick={() => void deleteForm()}>{text.deleteForm}</button>
                <button ref={cancelDeleteButton} type="button" className="btn-secondary" onClick={() => {
                  restoreDeleteFocus.current = true;
                  setConfirmDelete(false);
                }}>{text.cancel}</button>
              </div>
            </div>
            : <button ref={deleteTrigger} className="btn-secondary btn-danger" type="button" disabled={feedback === "conflict"}
              onClick={() => setConfirmDelete(true)}>{text.deleteForm}</button>}
        </div>}
      </fieldset>
      {feedback === "saved" && <p role="status">{text.saved}</p>}
      {feedback === "deleted" && <p role="status">{text.formDeleted}</p>}
      {feedback === "invalid" && <p role="alert" className="error">{text.formInvalid}</p>}
      {feedback === "error" && <p role="alert" className="error">{text.failure}</p>}
      {feedback === "conflict" && <>
        <p role="alert" className="error">{text.conflict}</p>
        <button className="btn-secondary" type="button" disabled={pending} onClick={() => void loadLatest()}>{text.loadLatest}</button>
      </>}
    </form>
  );
}
