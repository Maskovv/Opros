"use client";

import { useId } from "react";
import { questionText as text } from "../../content/questions";
import { MAX_SINGLE_CHOICE_LABEL_LENGTH, MAX_SINGLE_CHOICE_OPTIONS, MIN_SINGLE_CHOICE_OPTIONS, RATING_SCALE_VALUES } from "../../config/limits";
import { createBrowserUuid } from "../../lib/browser-uuid";
import type { QuestionDraft } from "../../types/questions";

export function newQuestionDraft(type: QuestionDraft["type"] = "open", content = ""): QuestionDraft {
  if (type === "rating") return { type, text: content, scale: 5 };
  if (type === "yes_no") return { type, text: content, allowExplanation: false, allowOther: false };
  if (type === "single_choice" || type === "multiple_choice") return {
    type, text: content, options: Array.from({ length: MIN_SINGLE_CHOICE_OPTIONS }, () => ({ id: createBrowserUuid(), label: "" })),
  };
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
      <label>{text.type}<select value={draft.type === "multiple_choice" ? "single_choice" : draft.type}
        onChange={(event) => onChange(newQuestionDraft(event.target.value as QuestionDraft["type"], draft.text))}>
        {Object.entries(text.types).filter(([type]) => type !== "multiple_choice")
          .map(([type, label]) => <option key={type} value={type}>{label}</option>)}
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
      {(draft.type === "single_choice" || draft.type === "multiple_choice") && <ChoiceOptions draft={draft} onChange={onChange} />}
    </div>
  );
}

function ChoiceOptions({ draft, onChange }: {
  draft: Extract<QuestionDraft, { type: "single_choice" | "multiple_choice" }>;
  onChange(draft: QuestionDraft): void;
}) {
  const { options } = draft;

  function moveOption(index: number, offset: -1 | 1) {
    const updated = [...options];
    const [option] = updated.splice(index, 1);
    updated.splice(index + offset, 0, option);
    onChange({ ...draft, options: updated });
  }

  return <fieldset className="admin-fieldset">
    <legend>{text.options}</legend>
    <label className="admin-check"><input type="checkbox" checked={draft.type === "multiple_choice"}
      onChange={(event) => onChange({ ...draft, type: event.target.checked ? "multiple_choice" : "single_choice" })} />
      {text.allowMultiple}</label>
    <p className="support">{text.optionsLimit(MIN_SINGLE_CHOICE_OPTIONS, MAX_SINGLE_CHOICE_OPTIONS)}</p>
    {options.map((option, index) => <div key={option.id} className="admin-field-row">
      <label>{text.option(index + 1)}
        <input required maxLength={MAX_SINGLE_CHOICE_LABEL_LENGTH} value={option.label}
          onChange={(event) => {
            const label = event.target.value;
            onChange({ ...draft, options: options.map((item) => item.id === option.id ? { ...item, label } : item) });
          }} />
      </label>
      <div className="admin-actions">
        <button type="button" className="btn-secondary btn-quiet" aria-label={text.moveOptionUp(index + 1)}
          disabled={index === 0} onClick={() => moveOption(index, -1)}>↑</button>
        <button type="button" className="btn-secondary btn-quiet" aria-label={text.moveOptionDown(index + 1)}
          disabled={index === options.length - 1} onClick={() => moveOption(index, 1)}>↓</button>
        <button type="button" className="btn-secondary btn-quiet" aria-label={text.removeOption(index + 1)}
          disabled={options.length <= MIN_SINGLE_CHOICE_OPTIONS}
          onClick={() => onChange({ ...draft, options: options.filter((item) => item.id !== option.id) })}>×</button>
      </div>
    </div>)}
    <button type="button" className="btn-secondary" disabled={options.length >= MAX_SINGLE_CHOICE_OPTIONS}
      onClick={() => onChange({ ...draft, options: [...options, { id: createBrowserUuid(), label: "" }] })}>{text.addOption}</button>
  </fieldset>;
}
