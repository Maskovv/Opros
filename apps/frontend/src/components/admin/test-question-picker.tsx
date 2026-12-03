import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { questionsApi } from "../../api/questions";
import { adminText as common } from "../../content/admin-events";
import { questionText } from "../../content/questions";
import { testBuilderText as text } from "../../content/test-builder";
import type { Question, QuestionListQuery } from "../../types/questions";
import { Pagination } from "./list-controls";
import { questionListKey } from "./question-bank";

export function TestQuestionPicker({ selected, atLimit, onSelect }: {
  selected: Question[];
  atLimit: boolean;
  onSelect(question: Question): void;
}) {
  const [filters, setFilters] = useState<QuestionListQuery>({ page: 1 });
  const query = useQuery({ queryKey: [...questionListKey, filters], queryFn: () => questionsApi.list(filters), retry: false });
  const selectedIds = new Set(selected.map(({ id }) => id));

  function filter(patch: Partial<QuestionListQuery>) {
    setFilters((current) => ({ ...current, ...patch, page: 1 }));
  }

  return (
    <div className="test-question-picker">
      <div className="admin-filters">
        <label>{common.search}<input type="search" value={filters.search ?? ""}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }}
          onChange={(event) => filter({ search: event.target.value })} /></label>
        <label>{questionText.type}<select value={filters.type ?? ""}
          onChange={(event) => filter({ type: (event.target.value || undefined) as QuestionListQuery["type"] })}>
          <option value="">{questionText.allTypes}</option>
          {Object.entries(questionText.types).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
        </select></label>
      </div>
      {query.isPending && <p role="status">{common.loading}</p>}
      {query.isError && <div className="admin-actions">
        <p role="alert" className="error">{common.failure}</p>
        <button type="button" className="btn-secondary" onClick={() => void query.refetch()}>{common.retry}</button>
      </div>}
      {query.data && <>
        {query.data.items.length ? <ul className="test-builder-list" role="list">
          {query.data.items.map((question) => (
            <li className="test-builder-question" role="listitem" key={question.id}>
              <div><p>{question.text}</p><p className="support">{questionText.types[question.type]}</p></div>
              <button className="btn-secondary" type="button" aria-label={text.addQuestion(question.text)}
                disabled={atLimit || selectedIds.has(question.id)} onClick={() => onSelect(question)}>
                {selectedIds.has(question.id) ? text.added : text.add}
              </button>
            </li>
          ))}
        </ul> : <p>{questionText.empty}</p>}
        <Pagination {...query.data} onChange={(page) => setFilters((current) => ({ ...current, page }))} />
      </>}
    </div>
  );
}
