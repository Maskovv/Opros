"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { questionsApi } from "../../api/questions";
import { adminText as common } from "../../content/admin-events";
import { questionText as text } from "../../content/questions";
import { BackLink } from "./back-link";
import { confirmationPayload, importRows, type ImportRow } from "./import-draft";
import { questionListKey } from "./question-bank";
import { newQuestionDraft, QuestionEditor } from "./question-editor";

export function ImportPreview() {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [pending, setPending] = useState<"preview" | "confirm" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const [inputVersion, setInputVersion] = useState(0);
  const payload = rows ? confirmationPayload(rows) : null;

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || pending) return;
    setPending("preview");
    setError("");
    setSaved(null);
    try {
      setRows(importRows(await questionsApi.preview(file)));
      setFile(null);
      setInputVersion((version) => version + 1);
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : "";
      setError(Object.hasOwn(text.fileErrors, code) ? text.fileErrors[code as keyof typeof text.fileErrors] : common.failure);
    } finally {
      setPending(null);
    }
  }

  function update(row: ImportRow) {
    setRows((current) => current?.map((item) => item.key === row.key ? row : item) ?? null);
    setError("");
  }

  async function confirm() {
    if (!payload || pending) return;
    setPending("confirm");
    setError("");
    try {
      const result = await questionsApi.confirm(payload);
      setSaved(result.items.length);
      setRows(null);
      await client.invalidateQueries({ queryKey: questionListKey });
    } catch {
      setError(text.confirmError);
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="admin-surface">
      <BackLink href="/admin/questions">{text.toBank}</BackLink>
      <h1 id="admin-import-heading">{text.import}</h1>
      {saved !== null && <p role="status">{text.saved(saved)}</p>}
      {rows === null ? (
        <form className="admin-editor admin-import-upload" method="post"
          aria-labelledby="admin-import-heading" aria-busy={pending === "preview"} onSubmit={(event) => void load(event)}>
          <label htmlFor="admin-import-file">{text.sourceFile}</label>
          <input id="admin-import-file" key={inputVersion} type="file" accept=".docx,.pdf" disabled={Boolean(pending)}
            aria-invalid={Boolean(error)} aria-describedby={error ? "import-file-hint import-file-error" : "import-file-hint"}
            onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(""); }} />
          <p className="support" id="import-file-hint">{text.fileHint}</p>
          {error && <p className="error" id="import-file-error" role="alert">{error}</p>}
          <div className="admin-actions">
            <button type="submit" className="btn-primary" disabled={!file || Boolean(pending)}>
              {pending === "preview" ? text.reading : text.preview}
            </button>
          </div>
        </form>
      ) : (
        <section className="admin-editor admin-import-preview" aria-labelledby="admin-import-preview-heading">
          <h2 id="admin-import-preview-heading">{text.previewTitle}</h2>
          {!rows.length && <p>{text.noItems}</p>}
          <fieldset disabled={Boolean(pending)} className="admin-fieldset">
            {rows.map((row) => <div className={row.review && !row.question
              ? "admin-field-row import-row admin-import-review"
              : "admin-field-row import-row"} key={row.key}>
              {row.review && <div className="source-fragment">
                <p className="admin-import-source-title">{row.question ? text.originalFragment : text.needsReview}</p>
                <p className="support">{row.review.reason === "AMBIGUOUS" ? text.ambiguous : text.unsupported}</p>
                <p>{row.review.source}</p>
              </div>}
              {row.question && <QuestionEditor draft={row.question} onChange={(question) => update({ ...row, question })} />}
              <div className="admin-actions">
                {!row.question && <button type="button" className="btn-secondary"
                  onClick={() => update({ ...row, question: newQuestionDraft() })}>{text.convert}</button>}
                <button type="button" className="btn-secondary btn-danger" onClick={() => {
                  setRows((current) => current?.filter(({ key }) => key !== row.key) ?? null);
                  setError("");
                }}>{text.exclude}</button>
              </div>
            </div>)}
            {rows.length > 0 && !payload && <p className="support">{text.resolveAll}</p>}
            <div className="admin-actions">
              <button type="button" className="btn-primary" disabled={!payload} onClick={() => void confirm()}>{pending === "confirm" ? common.saving : text.confirm}</button>
              <button type="button" className="btn-secondary btn-quiet" onClick={() => { setRows(null); setError(""); }}>{text.cancelImport}</button>
            </div>
          </fieldset>
        </section>
      )}
      {rows !== null && error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
