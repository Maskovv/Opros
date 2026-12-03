import type { CSSProperties } from "react";
import { resultsText as text } from "../../content/results";
import type { WordFrequency } from "../../types/results";

export function WordCloud({ words }: { words: WordFrequency[] }) {
  if (words.length === 0) return <p>{text.noWords}</p>;
  const ranked = [...words].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, "ru"));
  const max = ranked[0].count;
  const min = ranked[ranked.length - 1].count;

  return <div className="result-word-cloud-frame">
    <ul className="result-word-cloud" role="list" aria-label={text.words}>
      {ranked.map(({ word, count }, index) => {
        const weight = max === min ? (ranked.length === 1 ? 1 : 0.4) : Math.sqrt((count - min) / (max - min));
        const order = index % 2 ? -(index + 1) / 2 : index / 2;
        const vertical = ranked.length >= 7 && index >= 3 && index % 4 === 3 && word.length <= 9;
        const style = {
          "--word-scale": 1 + weight * 2.4,
          "--word-color": `var(--cloud-ink-${index % 6 + 1})`,
          order,
        } as CSSProperties;
        return <li key={word} style={style} className={vertical ? "result-word-vertical" : undefined}>
          <span>{word}</span><span className="sr-only">, {text.mentions}: {count}</span>
        </li>;
      })}
    </ul>
  </div>;
}
