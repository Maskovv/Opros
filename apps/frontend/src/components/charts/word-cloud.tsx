"use client";

import { useState } from "react";
import { resultsText as text } from "../../content/results";
import { chartColor } from "../../lib/chartPalette";
import type { WordFrequency } from "../../types/results";

export function WordCloud({ words }: { words: WordFrequency[] }) {
  const [table, setTable] = useState(false);
  if (words.length === 0) return <p>{text.noWords}</p>;
  const ranked = [...words].sort((a, b) => b.count - a.count);
  const max = ranked[0].count;

  return <div className="result-chart">
    <button type="button" className="btn-secondary result-table-button" onClick={() => setTable(!table)}>
      {table ? text.words : text.table}
    </button>
    {table ? <table className="results-table">
      <caption className="sr-only">{text.words}</caption>
      <thead><tr><th scope="col">{text.word}</th><th scope="col">{text.mentions}</th></tr></thead>
      <tbody>{ranked.map(({ word, count }) => <tr key={word}><th scope="row">{word}</th><td>{count}</td></tr>)}</tbody>
    </table> : <ul className="result-word-cloud">
      {ranked.map(({ word, count }, index) => <li key={word} style={{ fontSize: `${1 + count / max}em` }}>
        <span className="result-swatch" aria-hidden="true" style={{ backgroundColor: chartColor(index) }} />
        <span className={(index + 1) % 3 === 0 && word.length <= 8 ? "result-word-vertical" : undefined}>{word}</span>
        <span className="sr-only">, {text.mentions}: {count}</span>
      </li>)}
    </ul>}
  </div>;
}
