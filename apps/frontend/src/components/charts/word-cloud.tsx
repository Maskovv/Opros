"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { resultsText as text } from "../../content/results";
import { cloudWordWeight, packWordCloud } from "../../lib/word-cloud-layout";
import type { WordFrequency } from "../../types/results";

export function WordCloud({ words }: { words: WordFrequency[] }) {
  const list = useRef<HTMLUListElement>(null);
  const ranked = useMemo(() => [...words].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, "ru")), [words]);
  const [geometry, setGeometry] = useState<{ ranked: WordFrequency[]; layout: ReturnType<typeof packWordCloud> }>();
  const layout = geometry?.ranked === ranked ? geometry.layout : undefined;

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    let active = true;
    let frame = 0;
    let measuredWidth = 0;

    function schedule(force = false) {
      if (!active) return;
      if (force) measuredWidth = 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!element) return;
        const width = element.clientWidth;
        if (width <= 0 || width === measuredWidth) return;
        measuredWidth = width;
        const boxes = Array.from(element.querySelectorAll("li"), (word) => ({
          width: Math.min(width, word.offsetWidth),
          height: word.offsetHeight,
        }));
        setGeometry({ ranked, layout: packWordCloud(boxes, width, width < 480 ? 6 : 10) });
      });
    }

    const observer = new ResizeObserver(() => schedule());
    observer.observe(element);
    schedule();
    void document.fonts.ready.then(() => schedule(true));
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [ranked]);

  const max = ranked[0]?.count;
  if (!max) return <p>{text.noWords}</p>;
  const density = Math.max(1, Math.sqrt(ranked.length / 18));

  return <div className="result-word-cloud-frame" style={{ "--cloud-density": density } as CSSProperties}>
    <ul className="result-word-cloud" role="list" aria-label={text.words} ref={list}
      data-positioned={layout ? "true" : undefined} style={{ minHeight: layout?.height }}>
      {ranked.map(({ word, count }, index) => {
        const point = layout?.points[index];
        const style = {
          "--word-weight": cloudWordWeight(count, max),
          "--word-color": `var(--cloud-ink-${index % 6 + 1})`,
          left: point?.x,
          top: point?.y,
        } as CSSProperties;
        return <li key={word} data-vertical={layout?.vertical[index] ? "true" : undefined} style={style}>
          <span>{word}</span><span className="sr-only">, {text.mentions}: {count}</span>
        </li>;
      })}
    </ul>
  </div>;
}
