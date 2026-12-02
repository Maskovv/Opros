import { chartColor } from "../../lib/chartPalette";
import type { QuestionResult } from "../../types/results";
import { resultCategoryLabel } from "./result-table";

const center = 132;
const radius = 92;

export function RadarChart({ question }: { question: QuestionResult }) {
  const total = question.categories.reduce((sum, item) => sum + item.count, 0);
  const angles = question.categories.map((_, index) =>
    (2 * Math.PI * index / question.categories.length) - Math.PI / 2);
  const point = (angle: number, distance: number) =>
    [center + Math.cos(angle) * distance, center + Math.sin(angle) * distance] as const;
  const polygon = (fractions: number[]) =>
    angles.map((angle, index) => point(angle, fractions[index] * radius).join(",")).join(" ");

  return <svg viewBox="0 0 264 264" className="result-radar" aria-hidden="true" focusable="false">
    {[0.25, 0.5, 0.75, 1].map((fraction) => <polygon key={fraction}
      points={polygon(angles.map(() => fraction))} className="radar-line" />)}
    {angles.map((angle, index) => {
      const [x, y] = point(angle, radius);
      return <line key={question.categories[index].key} x1={center} y1={center} x2={x} y2={y} className="radar-line" />;
    })}
    <polygon points={polygon(question.categories.map(({ count }) => count / total))}
      fill={chartColor(0)} fillOpacity=".25" stroke={chartColor(0)} strokeWidth="2" />
    {question.categories.map(({ key, count }, index) => {
      const [x, y] = point(angles[index], radius * count / total);
      const [labelX, labelY] = point(angles[index], radius + 16);
      const label = resultCategoryLabel(question, key);
      return <g key={key}>
        <circle cx={x} cy={y} r="3" fill={chartColor(index)} />
        {label.length <= 6 && <text x={labelX} y={labelY} textAnchor="middle" dominantBaseline="middle">{label}</text>}
      </g>;
    })}
  </svg>;
}
