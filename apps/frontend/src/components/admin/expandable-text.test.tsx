import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { ExpandableTextContent, observeTextDisclosure } from "./expandable-text";

afterEach(() => vi.unstubAllGlobals());

function measuredElement(height: number) {
  const bounds = { height };
  const element = { getBoundingClientRect: () => bounds, focus: vi.fn() };
  return { element: element as unknown as HTMLSpanElement, bounds, focus: element.focus };
}

function disclosure(fullHeight: number, clippedHeight: number) {
  const full = measuredElement(fullHeight);
  const clipped = measuredElement(clippedHeight);
  const container = measuredElement(clippedHeight);
  const text = measuredElement(clippedHeight);
  const button = {} as HTMLButtonElement;
  const document = { activeElement: null as Element | null };
  const onOverflow = vi.fn();
  let resize = () => {};
  const observe = vi.fn();
  const disconnect = vi.fn();

  vi.stubGlobal("document", document);
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resize = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  const media = {
    matches: true,
    addEventListener: vi.fn<(type: string, listener: () => void) => void>(),
    removeEventListener: vi.fn(),
  };
  const stop = observeTextDisclosure({
    container: container.element,
    full: full.element,
    clipped: clipped.element,
    text: text.element,
    button: () => button,
    desktop: media as unknown as MediaQueryList,
    onOverflow,
  });

  return { full, clipped, text, button, document, onOverflow, resize: () => resize(), observe, disconnect, media, stop };
}

function markup(expandable: boolean, expanded: boolean) {
  return renderToStaticMarkup(<ExpandableTextContent id="title" text="Городские мастерские"
    expandable={expandable} expanded={expanded} onToggle={() => {}} />);
}

it("offers the button only when the full text actually exceeds the two-line measurement", () => {
  const fits = disclosure(40, 40);
  expect(fits.onOverflow).toHaveBeenLastCalledWith(false);
  expect(markup(false, false)).not.toContain("<button");
  fits.stop();

  const overflows = disclosure(65, 40);
  expect(overflows.onOverflow).toHaveBeenLastCalledWith(true);
  expect(markup(true, false)).toContain("Показать полностью");
  overflows.stop();
});

it("binds the button to the text and renders the current expanded state", () => {
  expect(markup(true, false)).toContain('aria-controls="title" aria-expanded="false"');
  expect(markup(true, true)).toContain('aria-controls="title" aria-expanded="true"');
  expect(markup(true, true)).toContain("Свернуть");
  expect(markup(true, true)).toContain("Городские мастерские");
});

it("remeasures on resize, returns focus if the button disappears and restores the button when space runs out", () => {
  const state = disclosure(65, 40);
  state.document.activeElement = state.button;
  expect(state.observe).toHaveBeenCalledWith(state.full.element);

  state.full.bounds.height = 40;
  state.resize();
  expect(state.onOverflow).toHaveBeenLastCalledWith(false);
  expect(state.text.focus).toHaveBeenCalledOnce();

  state.full.bounds.height = 65;
  state.resize();
  expect(state.onOverflow).toHaveBeenLastCalledWith(true);

  state.stop();
  expect(state.disconnect).toHaveBeenCalledOnce();
});

it("shows the full text on mobile and moves focus from the removed disclosure", () => {
  const state = disclosure(65, 40);
  state.document.activeElement = state.button;
  state.media.matches = false;
  state.media.addEventListener.mock.calls[0][1]();
  expect(state.onOverflow).toHaveBeenLastCalledWith(false);
  expect(state.text.focus).toHaveBeenCalledOnce();
  state.stop();
});
