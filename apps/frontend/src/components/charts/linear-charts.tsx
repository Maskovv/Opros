import { chartBackground } from "../../lib/chartPalette";
import { getEmoji } from "../../lib/emoji";
import type { QuestionResult } from "../../types/results";
import { resultCategoryLabel } from "./result-table";

export function CategoryName({ question, category }: { question: QuestionResult; category: string }) {
  const emoji = question.type === "rating" ? getEmoji(Number(category), question.scale) : null;
  return <span className="result-category">{resultCategoryLabel(question, category)}
    {emoji && <span aria-hidden="true">{emoji}</span>}
  </span>;
}

export function LinearChart({ question, pills }: { question: QuestionResult; pills: boolean }) {
  const total = question.categories.reduce((sum, item) => sum + item.count, 0);
  const multiple = question.type === "multiple_choice";
  const rows = question.type === "single_choice" || multiple ? "result-rows result-choice-rows" : "result-rows";
  return <ul className={pills ? `${rows} result-pills` : rows}>
    {question.categories.map(({ key, count, percent }, index) =>
      <li key={key}>
        <CategoryName question={question} category={key} />
        {pills ? <span className="result-pill-plot">
          <span aria-hidden="true" className="result-pill-value"
            style={{ width: `calc((100% - 6rem) * ${count / total})`, background: chartBackground(index) }} />
          <span className="result-numbers">{count} <span>·</span> {percent}%</span>
        </span> : <>
          <span aria-hidden="true" className="result-meter">
            <span style={{ width: `${multiple ? percent : total ? 100 * count / total : 0}%`, background: chartBackground(index) }} />
          </span>
          <span className="result-numbers">{count} <span>·</span> {percent}%</span>
        </>}
      </li>)}
  </ul>;
}

export function StackedChart({ question }: { question: QuestionResult }) {
  return <div className="result-stacked" aria-hidden="true">
    {question.categories.map(({ key, count }, index) => count > 0 &&
      <span key={key} style={{ flex: count, background: chartBackground(index) }} />)}
  </div>;
}

export function ChartLegend({ question }: { question: QuestionResult }) {
  return <ul className="result-legend">
    {question.categories.map(({ key, count, percent }, index) => <li key={key}>
      <span className="result-swatch" style={{ background: chartBackground(index) }} aria-hidden="true" />
      <CategoryName question={question} category={key} />
      <span className="result-numbers">{count} <span>·</span> {percent}%</span>
    </li>)}
  </ul>;
}
