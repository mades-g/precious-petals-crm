import { useCallback, useEffect, useRef } from "react";

const highlightDuration = 1550;

export function useOrderActionAttention() {
  const activeHighlight = useRef<{ element: HTMLElement; timer: number } | null>(null);

  const clearHighlight = useCallback(() => {
    const active = activeHighlight.current;
    if (!active) return;

    window.clearTimeout(active.timer);
    delete active.element.dataset.actionHighlight;
    activeHighlight.current = null;
  }, []);

  useEffect(() => clearHighlight, [clearHighlight]);

  const highlightTarget = useCallback((element: HTMLElement) => {
    const isRepeat = activeHighlight.current?.element === element;
    clearHighlight();

    // Flush removal before replaying the animation on the same element.
    if (isRepeat) void element.offsetWidth;
    element.dataset.actionHighlight = "true";
    activeHighlight.current = {
      element,
      timer: window.setTimeout(clearHighlight, highlightDuration),
    };
  }, [clearHighlight]);

  const revealTarget = useCallback((section: HTMLElement, control?: HTMLElement | null) => {
    let focusTarget = control ?? section;
    if (section instanceof HTMLDetailsElement) {
      section.open = true;
      focusTarget = section.querySelector("summary") ?? section;
    }

    focusTarget.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ block: "start", behavior: reduceMotion ? "instant" : "smooth" });
    highlightTarget(section);
  }, [highlightTarget]);

  return { highlightTarget, revealTarget };
}
