import { resultsText as text } from "../../content/results";
import { testFlowText } from "../../content/test-flow";
import type { QuestionResult } from "../../types/results";

export function resultCategoryLabel(question: QuestionResult, key: string) {
  if (question.type === "open") return key === "answered" ? text.answered : text.skipped;
  if (question.type === "yes_no") return testFlowText.choices[key as keyof typeof testFlowText.choices] ?? key;
  if (question.type === "single_choice" || question.type === "multiple_choice") {
    return question.categories.find((category) => category.key === key)?.label ?? text.category;
  }
  return key;
}

export function ResultTable({ question }: { question: QuestionResult }) {
  return <div className="results-table-scroll"><table className="results-table">
    <caption className="sr-only">{question.text}</caption>
    <thead><tr><th scope="col">{text.category}</th><th scope="col">{text.count}</th><th scope="col">{text.percent}</th></tr></thead>
    <tbody>{question.categories.map(({ key, count, percent }) =>
      <tr key={key}><th scope="row">{resultCategoryLabel(question, key)}</th><td>{count}</td><td>{percent}%</td></tr>)}</tbody>
  </table></div>;
}
