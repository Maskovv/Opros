"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { adminEventsApi } from "../../api/admin-events";
import { ApiError } from "../../api/client";
import { adminText as text } from "../../content/admin-events";
import { createAdminEventSchema } from "../../schemas/admin-events";
import type { AdminEvent, AdminEventListQuery } from "../../types/admin-events";
import { copyPublicEventLink } from "./copy-public-event-link";
import { ExpandableText } from "./expandable-text";
import { Pagination } from "./list-controls";

const listKey = ["admin", "events"] as const;

export function EventList() {
  const client = useQueryClient();
  const [filters, setFilters] = useState<AdminEventListQuery>({ page: 1 });
  const [editing, setEditing] = useState<AdminEvent | "new" | null>(null);
  const [pending, setPending] = useState<{ id: string; action: "status" | "export" } | null>(null);
  const [error, setError] = useState("");
  const query = useQuery({ queryKey: [...listKey, filters], queryFn: () => adminEventsApi.list(filters), retry: false });

  function filter(patch: Partial<AdminEventListQuery>) {
    setFilters((current) => ({ ...current, ...patch, page: 1 }));
  }

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: listKey }),
      client.invalidateQueries({ queryKey: ["event-registration-form"] }),
    ]);
  }

  async function act(event: AdminEvent, action: "status" | "export") {
    setError("");
    setPending({ id: event.id, action });
    try {
      if (action === "status") {
        await adminEventsApi.update(event.id, { registrationStatus: event.registrationStatus === "open" ? "closed" : "open" });
        await refresh();
      } else {
        const blob = await adminEventsApi.exportRegistrations(event.id);
        const url = URL.createObjectURL(blob);
        try {
          const link = document.createElement("a");
          link.href = url;
          link.download = text.exportName;
          document.body.append(link);
          link.click();
          link.remove();
        } finally {
          window.setTimeout(() => URL.revokeObjectURL(url), 0);
        }
      }
    } catch (failure) {
      setError(failure instanceof ApiError && failure.code === "FORM_REQUIRED" ? text.formRequired : text.failure);
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="admin-surface">
      <header className="admin-heading"><h1>{text.events}</h1>
        <button type="button" className="btn-primary" onClick={() => setEditing("new")} disabled={Boolean(editing || pending)}>{text.addEvent}</button>
      </header>
      {editing && <EventEditor key={editing === "new" ? editing : editing.id} event={editing === "new" ? undefined : editing}
        onCancel={() => setEditing(null)} onSaved={async () => { await refresh(); setEditing(null); }} />}
      <div className="admin-filters">
        <label>{text.search}<input type="search" value={filters.search ?? ""} onChange={(event) => filter({ search: event.target.value })} /></label>
        <label>{text.registrationStatus}<select value={filters.registrationStatus ?? ""} onChange={(event) => {
          const value = event.target.value;
          filter({ registrationStatus: value === "open" || value === "closed" ? value : undefined });
        }}><option value="">{text.allStates}</option><option value="open">{text.open}</option><option value="closed">{text.closed}</option></select></label>
        <label>{text.sort}<select value={filters.sort ?? "titleAsc"} onChange={(event) => filter({ sort: event.target.value === "titleDesc" ? "titleDesc" : "titleAsc" })}>
          <option value="titleAsc">{text.titleAsc}</option><option value="titleDesc">{text.titleDesc}</option>
        </select></label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {query.isPending && <p role="status">{text.loading}</p>}
      {query.isError && <div><p role="alert">{text.failure}</p><button className="btn-secondary" onClick={() => void query.refetch()}>{text.retry}</button></div>}
      {query.data && <>
        {!query.data.items.length ? <p>{text.empty}</p> : (
          <div className="admin-event-table-container"><table className="admin-table admin-responsive-table admin-event-table" role="table" aria-label={text.events}>
            <thead role="rowgroup"><tr role="row">
              <th role="columnheader" scope="col">{text.eventTitle}</th>
              <th role="columnheader" scope="col">{text.registrationStatus}</th>
              <th role="columnheader" scope="col">{text.actions}</th>
            </tr></thead>
            <tbody role="rowgroup">{query.data.items.map((event) => <tr role="row" key={event.id}>
              <th role="rowheader" scope="row">
                <ExpandableText text={event.title} />
                <EventPublicLink href={`/e/${event.slug}`} />
              </th>
              <td role="cell">
                <span className="admin-responsive-cell-label" aria-hidden="true">{text.registrationStatus}</span>
                <div className="admin-event-meta">
                <span className={`admin-event-status admin-event-status-${event.registrationStatus}`}>{text[event.registrationStatus]}</span>
              </div></td>
              <td role="cell">
                <span className="admin-responsive-cell-label" aria-hidden="true">{text.actions}</span>
                <div className="admin-actions admin-event-actions">
                <Link className="btn-secondary" href={`/admin/events/${event.id}/form`}>{text.editor}</Link>
                <button className="btn-secondary btn-quiet" type="button" disabled={Boolean(pending || editing)}
                  onClick={() => setEditing(event)}>{text.edit}</button>
                <button className="btn-secondary btn-quiet" type="button" disabled={Boolean(pending || editing)} onClick={() => void act(event, "status")}>
                  {event.registrationStatus === "open" ? text.closeRegistration : text.openRegistration}
                </button>
                <button className="btn-secondary btn-quiet" type="button" disabled={Boolean(pending || editing)} onClick={() => void act(event, "export")}>
                  {pending?.id === event.id && pending.action === "export" ? text.exporting : text.export}
                </button>
              </div></td>
            </tr>)}</tbody>
          </table></div>
        )}
        <Pagination {...query.data} onChange={(page) => setFilters((current) => ({ ...current, page }))} />
      </>}
    </section>
  );
}

function EventPublicLink({ href }: { href: string }) {
  const [message, setMessage] = useState("");

  async function copyLink() {
    setMessage("");
    const copied = await copyPublicEventLink(href, window.location.origin, navigator.clipboard);
    setMessage(copied ? text.publicLinkCopied : text.publicLinkCopyFailed);
  }

  return <div className="admin-public-link">
    <div className="admin-actions">
      <Link href={`${href}?preview=events`} className="table-link">{text.link}</Link>
      <button type="button" className="btn-secondary btn-quiet" onClick={() => void copyLink()}>
        {text.copyPublicLink}
      </button>
    </div>
    <p className="support admin-public-link-status" role="status">{message}</p>
  </div>;
}

function EventEditor({ event, onCancel, onSaved }: { event?: AdminEvent; onCancel(): void; onSaved(): Promise<void> }) {
  const editorId = useId();
  const titleErrorId = `${editorId}-title-error`;
  const slugErrorId = `${editorId}-slug-error`;
  const slugHintId = `${editorId}-slug-hint`;
  const [title, setTitle] = useState(event?.title ?? "");
  const [slug, setSlug] = useState(event?.slug ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ title?: string; slug?: string; form?: string } | null>(null);

  async function save(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (pending) return;
    const parsed = createAdminEventSchema.safeParse({ title: title.trim(), slug: slug.trim() });
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path[0]);
      const title = fields.includes("title") ? text.eventTitleRequired : undefined;
      const slug = fields.includes("slug") ? text.eventSlugInvalid : undefined;
      setError(title || slug ? { title, slug } : { form: text.checkEvent });
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (event) await adminEventsApi.update(event.id, parsed.data);
      else await adminEventsApi.create(parsed.data);
      await onSaved();
    } catch (failure) {
      setError(failure instanceof ApiError && failure.code === "SLUG_ALREADY_EXISTS"
        ? { slug: text.duplicateSlug }
        : { form: text.failure });
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" noValidate className="admin-editor admin-event-editor" aria-labelledby={editorId}
      onSubmit={(event) => void save(event)}>
      <h2 id={editorId}>{event ? text.editEvent : text.addEvent}</h2>
      <div className="admin-event-editor-field">
        <label>{text.eventTitle}<input required value={title}
          aria-invalid={Boolean(error?.title)}
          aria-describedby={error?.title ? titleErrorId : undefined}
          onChange={(event) => setTitle(event.target.value)} /></label>
        {error?.title && <p id={titleErrorId} role="alert" className="error">{error.title}</p>}
      </div>
      <div className="admin-event-editor-field">
        <label>{text.slug}<input required value={slug}
          aria-invalid={Boolean(error?.slug)}
          aria-describedby={error?.slug ? `${slugHintId} ${slugErrorId}` : slugHintId}
          onChange={(event) => setSlug(event.target.value)} /></label>
        <p className="support" id={slugHintId}>{text.slugHint}</p>
        {error?.slug && <p id={slugErrorId} role="alert" className="error">{error.slug}</p>}
      </div>
      {error?.form && <p role="alert" className="error">{error.form}</p>}
      <div className="admin-actions"><button className="btn-primary" disabled={pending}>{pending ? text.saving : text.save}</button>
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={pending}>{text.cancel}</button></div>
    </form>
  );
}
