import { useId } from "react";
import { resultsText as text } from "../../content/results";
import { chartColor, chartColorRepeats } from "../../lib/chartPalette";
import { getEmoji } from "../../lib/emoji";
import type { QuestionResult } from "../../types/results";

type Segment = { key: string; count: number };

function Ring({ items, radius, width }: { items: Segment[]; radius: number; width: number }) {
  const ringId = useId();
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const segments = items.map((item, index) => {
    const before = items.slice(0, index).reduce((sum, entry) => sum + entry.count, 0);
    return { ...item, length: 100 * item.count / total, offset: -100 * before / total };
  });
  return <g transform="rotate(-90 100 100)">
    <defs>{segments.map(({ key, count }, index) => count > 0 && chartColorRepeats(index) &&
      <pattern key={key} id={`${ringId}-${index}`} width="6" height="6" patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)">
        <rect width="6" height="6" fill={chartColor(index)} />
        <rect width="2" height="6" fill="var(--surface)" />
      </pattern>)}</defs>
    {segments.map(({ key, count, length, offset }, index) => count > 0 &&
      <circle key={key} cx="100" cy="100" r={radius} pathLength="100" fill="none"
        stroke={chartColorRepeats(index) ? `url(#${ringId}-${index})` : chartColor(index)}
        strokeWidth={width} strokeDasharray={`${length} ${100 - length}`} strokeDashoffset={offset} />)}
  </g>;
}

export function CircularChart({ question, sunburst }: { question: QuestionResult; sunburst: boolean }) {
  const total = question.categories.reduce((sum, item) => sum + item.count, 0);
  const groups = new Map<string, number>();
  for (const { key, count } of question.categories) {
    const group = question.type === "rating" ? getEmoji(Number(key), question.scale) ?? text.total : text.total;
    groups.set(group, (groups.get(group) ?? 0) + count);
  }
  const inner = Array.from(groups, ([key, count]) => ({ key, count }));
  return <div className="result-circle-chart">
    <div className="result-circle-figure" aria-hidden="true">
      <svg viewBox="0 0 200 200" focusable="false">
        <Ring items={question.categories} radius={sunburst ? 83 : 74} width={sunburst ? 24 : 38} />
        {sunburst && <Ring items={inner} radius={57} width={20} />}
      </svg>
      <span className="result-circle-count">{total}</span>
    </div>
    {sunburst && inner.length > 1 && <ul className="result-sunburst-groups">
      {inner.map(({ key, count }, index) => <li key={key}>
        <span className="result-swatch" style={{ backgroundColor: chartColor(index) }} aria-hidden="true" />
        {text.scales[key as keyof typeof text.scales] ?? key} <span className="result-numbers">{count}</span>
      </li>)}
    </ul>}
  </div>;
}
