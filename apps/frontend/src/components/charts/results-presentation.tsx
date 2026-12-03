"use client";

import { useEffect, useId, useRef, useState } from "react";
import { resultsText as text } from "../../content/results";
import type { ChartKind, QuestionResult, WordFrequency } from "../../types/results";
import { ResultChart } from "./result-chart";
import { WordCloud } from "./word-cloud";

type Slide = { id: string; label: string; question: QuestionResult; kind: ChartKind };
type Deck = { title: string; slides: Slide[]; words?: WordFrequency[] };

export function ResultsPresentation({ title, slides, words }: Deck) {
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focus = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const [deck, setDeck] = useState<Deck | null>(null);
  const [index, setIndex] = useState(0);
  const total = deck ? deck.slides.length + (deck.words !== undefined ? 1 : 0) : 0;
  const slide = deck?.slides[index];

  useEffect(() => {
    if (!deck) return;
    const target = content.current;
    let entered = document.fullscreenElement === target;
    const onFullscreen = () => {
      if (document.fullscreenElement === target) entered = true;
      else if (entered) dialog.current?.close();
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, [deck]);

  useEffect(() => {
    if (deck) focus.current?.focus();
  }, [deck, index]);

  function close() {
    if (content.current && document.fullscreenElement === content.current) {
      void document.exitFullscreen().catch(() => {});
    }
    dialog.current?.close();
  }

  function move(change: number) {
    setIndex((current) => Math.max(0, Math.min(total - 1, current + change)));
  }

  return <>
    <button type="button" className="btn-primary" ref={trigger} onClick={() => {
      dialog.current?.showModal();
      setDeck({ title, slides, words });
      setIndex(0);
      void content.current?.requestFullscreen?.().catch(() => {});
    }}>{text.present}</button>
    <dialog className="test-presentation" ref={dialog} aria-labelledby={headingId}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClose={() => {
        if (content.current && document.fullscreenElement === content.current) void document.exitFullscreen().catch(() => {});
        setDeck(null);
        trigger.current?.focus();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}>
      <div className="test-presentation-content results-presentation" ref={content}>
        {deck && <div className="results-presentation-inner">
          <div className="results-presentation-toolbar">
            <p>{deck.title}</p>
            <button type="button" className="btn-secondary btn-quiet" onClick={close}>{text.exit}</button>
          </div>
          <h2 tabIndex={-1} ref={focus} id={headingId}>{slide?.label ?? text.words}</h2>
          {slide ? <ResultChart key={slide.id} question={slide.question} kind={slide.kind} />
            : <WordCloud words={deck.words ?? []} />}
          <div className="results-presentation-toolbar results-presentation-navigation">
            <button type="button" className="btn-secondary" disabled={index === 0} onClick={() => move(-1)}>{text.previous}</button>
            <span aria-live="polite">{text.slide(index + 1, total)}</span>
            <button type="button" className="btn-secondary" disabled={index === total - 1} onClick={() => move(1)}>{text.next}</button>
          </div>
        </div>}
      </div>
    </dialog>
  </>;
}
