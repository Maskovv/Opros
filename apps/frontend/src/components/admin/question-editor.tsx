"use client";

import { useId } from "react";
import { questionText as text } from "../../content/questions";
import { RATING_SCALE_VALUES } from "../../config/limits";
import type { QuestionDraft } from "../../types/questions";

export function newQuestionDraft(type: QuestionDraft["type"] = "open", content = ""): QuestionDraft {
  if (type === "rating") return { type, text: content, scale: 5 };
  if (type === "yes_no") return { type, text: content, allowExplanation: false, allowOther: false };
  return { type, text: content };
}

export function QuestionEditor({ draft, onChange, textError }: {
  draft: QuestionDraft;
  onChange(draft: QuestionDraft): void;
  textError?: string;
}) {
  const questionId = useId();
  const errorId = `${questionId}-error`;
  return (
    <div className="admin-question-fields">
      <div className="admin-question-text">
        <label htmlFor={questionId}>{text.question}</label>
        <textarea id={questionId} required value={draft.text}
          aria-invalid={textError ? true : undefined}
          aria-describedby={textError ? errorId : undefined}
          onChange={(event) => onChange({ ...draft, text: event.target.value })} />
        {textError && <p id={errorId} role="alert" className="error">{textError}</p>}
      </div>
      <label>{text.type}<select value={draft.type} onChange={(event) => onChange(newQuestionDraft(event.target.value as QuestionDraft["type"], draft.text))}>
        {Object.entries(text.types).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
      </select></label>
      {draft.type === "rating" && <label>{text.scale}
        <select value={draft.scale} onChange={(event) => onChange({ ...draft, scale: event.target.value === "10" ? 10 : 5 })}>
          {RATING_SCALE_VALUES.map((scale) => <option key={scale} value={scale}>{scale}</option>)}
        </select></label>}
      {draft.type === "yes_no" && <>
        <label className="admin-check"><input type="checkbox" checked={draft.allowExplanation}
          onChange={(event) => onChange({ ...draft, allowExplanation: event.target.checked })} />{text.allowExplanation}</label>
        <label className="admin-check"><input type="checkbox" checked={draft.allowOther}
          onChange={(event) => onChange({ ...draft, allowOther: event.target.checked })} />{text.allowOther}</label>
      </>}
    </div>
  );
}
