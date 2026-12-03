"use client";

import { useState } from "react";
import { resultsText as text } from "../../content/results";
import type { ChartKind, QuestionResult } from "../../types/results";
import { CircularChart } from "./circular-chart";
import { ChartLegend, LinearChart, StackedChart } from "./linear-charts";
import { RadarChart } from "./radar-chart";
import { ResultTable } from "./result-table";

export function ResultChart({ question, kind }: { question: QuestionResult; kind: ChartKind }) {
  const [table, setTable] = useState(false);
  const total = question.categories.reduce((sum, item) => sum + item.count, 0);

  return <div className="result-chart">
    <header className="result-chart-heading">
      <h3>{question.text}</h3>
      <button type="button" className="btn-secondary" onClick={() => setTable(!table)}>
        {table ? text.graphic : text.table}
      </button>
    </header>
    <p className="support">{text.skippedCount(question.skipped)}</p>
    {table ? <ResultTable question={question} />
      : total === 0 ? <p>{text.empty}</p> : <figure className="result-chart-figure">
        <figcaption className="sr-only">{text.charts[kind]}. {text.distributionDescription} {text.totalCount(total)}</figcaption>
        {kind === "bars" || kind === "pills" ? <LinearChart question={question} pills={kind === "pills"} /> : <>
          {(kind === "donut" || kind === "sunburst") && <CircularChart question={question} sunburst={kind === "sunburst"} />}
          {kind === "radar" && <RadarChart question={question} />}
          {kind === "stacked" && <StackedChart question={question} />}
          <ChartLegend question={question} />
        </>}
      </figure>}
  </div>;
}
