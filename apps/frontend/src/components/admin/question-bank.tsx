"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { questionsApi } from "../../api/questions";
import { adminText as common } from "../../content/admin-events";
import { questionText as text } from "../../content/questions";
import { questionDraftSchema } from "../../schemas/questions";
import type { Question, QuestionDraft, QuestionListQuery } from "../../types/questions";
import { ExpandableText } from "./expandable-text";
import { Pagination } from "./list-controls";
import { newQuestionDraft, QuestionEditor } from "./question-editor";

export const questionListKey = ["admin", "questions"] as const;

function toDraft(question: Question) {
  const { id, ...draft } = question;
  return { id, draft };
}

export function QuestionBank() {
  const client = useQueryClient();
  const editorHeading = useId();
  const [filters, setFilters] = useState<QuestionListQuery>({ page: 1 });
  const [editing, setEditing] = useState<{ id?: string; draft: QuestionDraft } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const query = useQuery({ queryKey: [...questionListKey, filters], queryFn: () => questionsApi.list(filters), retry: false });
  const questionError = error === text.invalid && !editing?.draft.text.trim() ? error : undefined;

  function filter(patch: Partial<QuestionListQuery>) {
    setFilters((current) => ({ ...current, ...patch, page: 1 }));
  }

  function edit(value: typeof editing) {
    setError("");
    setEditing(value);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || pending) return;
    const result = questionDraftSchema.safeParse({ ...editing.draft, text: editing.draft.text.trim() });
    if (!result.success) { setError(text.invalid); return; }
    setPending(true);
    setError("");
    try {
      if (editing.id) await questionsApi.update(editing.id, result.data);
      else await questionsApi.create(result.data);
      await client.invalidateQueries({ queryKey: questionListKey });
      setEditing(null);
    } catch {
      setError(common.failure);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="admin-surface">
      <header className="admin-heading">
        <h1>{common.questions}</h1>
        <div className="admin-actions">
          <Link href="/admin/questions/import" className="btn-secondary">{text.import}</Link>
          <button className="btn-primary" type="button" disabled={Boolean(editing)} onClick={() => edit({ draft: newQuestionDraft() })}>{text.add}</button>
        </div>
      </header>
      {editing && <form className="admin-editor admin-question-editor" method="post" noValidate
        aria-labelledby={editorHeading} onSubmit={(event) => void save(event)}>
        <h2 id={editorHeading}>{editing.id ? text.edit : text.add}</h2>
        <fieldset disabled={pending} className="admin-fieldset">
          <QuestionEditor draft={editing.draft} textError={questionError} onChange={(draft) => setEditing({ ...editing, draft })} />
          {error && !questionError && <p role="alert" className="error">{error}</p>}
          <div className="admin-actions"><button className="btn-primary">{pending ? common.saving : common.save}</button>
            <button type="button" className="btn-secondary" onClick={() => edit(null)}>{common.cancel}</button></div>
        </fieldset>
      </form>}
      <div className="admin-filters">
        <label>{common.search}<input type="search" value={filters.search ?? ""} onChange={(event) => filter({ search: event.target.value })} /></label>
        <label>{text.type}<select value={filters.type ?? ""} onChange={(event) => filter({ type: (event.target.value || undefined) as QuestionListQuery["type"] })}>
          <option value="">{text.allTypes}</option>
          {Object.entries(text.types).map(([type, label]) =>
            <option key={type} value={type}>{type === "single_choice" ? text.singleChoiceFilter : label}</option>)}
        </select></label>
        <label>{common.sort}<select value={filters.sort ?? "textAsc"} onChange={(event) => filter({ sort: event.target.value === "textDesc" ? "textDesc" : "textAsc" })}>
          <option value="textAsc">{text.asc}</option><option value="textDesc">{text.desc}</option>
        </select></label>
      </div>
      {query.isPending && <p role="status">{common.loading}</p>}
      {query.isError && <div><p role="alert">{common.failure}</p><button type="button" className="btn-secondary" onClick={() => void query.refetch()}>{common.retry}</button></div>}
      {query.data && <>
        {!query.data.items.length ? <p>{text.empty}</p> : <div className="admin-question-table-container">
          <table className="admin-table admin-responsive-table admin-question-table" role="table" aria-label={common.questions}>
            <thead role="rowgroup"><tr role="row">
              <th role="columnheader" scope="col">{text.question}</th>
              <th role="columnheader" scope="col">{text.type}</th>
              <th role="columnheader" scope="col">{common.actions}</th>
            </tr></thead>
            <tbody role="rowgroup">{query.data.items.map((question) => <tr role="row" key={question.id}>
              <th role="rowheader" scope="row"><ExpandableText text={question.text} /></th>
              <td role="cell">
                <span className="admin-responsive-cell-label" aria-hidden="true">{text.type}</span>
                {text.types[question.type]}
              </td>
              <td role="cell">
                <span className="admin-responsive-cell-label" aria-hidden="true">{common.actions}</span>
                <button type="button" className="btn-secondary" disabled={Boolean(editing)} onClick={() => edit(toDraft(question))}>{common.edit}</button>
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
        <Pagination {...query.data} onChange={(page) => setFilters((current) => ({ ...current, page }))} />
      </>}
    </section>
  );
}
