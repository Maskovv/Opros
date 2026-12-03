"use client";

import { useEffect, useId, useRef, useState, type Ref } from "react";
import { adminText } from "../../content/admin-events";

type DisclosureMeasurement = {
  container: HTMLElement;
  full: HTMLElement;
  clipped: HTMLElement;
  text: HTMLElement;
  button: () => HTMLButtonElement | null;
  desktop: MediaQueryList;
  onOverflow: (overflow: boolean) => void;
};

export function observeTextDisclosure({
  container, full, clipped, text, button, desktop, onOverflow,
}: DisclosureMeasurement) {
  let listening = true;
  let previous: boolean | undefined;

  function measure() {
    if (!listening) return;
    const overflow = desktop.matches
      && full.getBoundingClientRect().height - clipped.getBoundingClientRect().height > 1;
    if (overflow === previous) return;
    previous = overflow;
    const toggle = button();
    if (!overflow && toggle && document.activeElement === toggle) {
      text.focus({ preventScroll: true });
    }
    onOverflow(overflow);
  }

  const observer = new ResizeObserver(measure);
  observer.observe(container);
  observer.observe(full);
  observer.observe(clipped);
  desktop.addEventListener("change", measure);
  void document.fonts?.ready.then(measure);
  measure();

  return () => {
    listening = false;
    desktop.removeEventListener("change", measure);
    observer.disconnect();
  };
}

type ContentProps = {
  id: string;
  text: string;
  expandable: boolean;
  expanded: boolean;
  onToggle: () => void;
  textRef?: Ref<HTMLSpanElement>;
  buttonRef?: Ref<HTMLButtonElement>;
};

export function ExpandableTextContent({
  id, text, expandable, expanded, onToggle, textRef, buttonRef,
}: ContentProps) {
  return <>
    <span id={id} ref={textRef} tabIndex={-1}
      className={expanded ? "admin-expandable-value" : "admin-expandable-value admin-expandable-collapsed"}>
      {text}
    </span>
    {expandable && <button type="button" ref={buttonRef} className="btn-secondary btn-quiet"
      aria-controls={id} aria-expanded={expanded} onClick={onToggle}>
      {expanded ? adminText.collapseText : adminText.expandText}
    </button>}
  </>;
}

export function ExpandableText({ text }: { text: string }) {
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const fullRef = useRef<HTMLSpanElement>(null);
  const clippedRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [expandable, setExpandable] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const full = fullRef.current;
    const clipped = clippedRef.current;
    const visible = textRef.current;
    if (!container || !full || !clipped || !visible) return;
    return observeTextDisclosure({
      container,
      full,
      clipped,
      text: visible,
      button: () => buttonRef.current,
      desktop: window.matchMedia("(min-width: 768px)"),
      onOverflow: (overflow) => {
        setExpandable(overflow);
        if (!overflow) setExpanded(false);
      },
    });
  }, [text]);

  return <div ref={containerRef} className="admin-expandable">
    <ExpandableTextContent id={id} text={text} expandable={expandable} expanded={expanded}
      onToggle={() => setExpanded((open) => !open)} textRef={textRef} buttonRef={buttonRef} />
    <div className="admin-expandable-measure" aria-hidden="true">
      <span ref={fullRef} className="admin-expandable-value" data-measure-text={text} />
      <span ref={clippedRef} className="admin-expandable-value admin-expandable-clamp" data-measure-text={text} />
    </div>
  </div>;
}
