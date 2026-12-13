import { useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { range } from "../bidEngine";

/* Motion helpers for the estimate pages. Everything here is skipped when the visitor prefers reduced motion. */

export function motionAllowed() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type TransitionDocument = Document & { startViewTransition?: (update: () => void) => unknown };

/*
 * Runs a state change inside a same-document view transition, so the cards that carry a
 * view-transition-name (project brief, result) morph from their old box to their new one.
 */
export function handOff(update: () => void) {
  const doc = document as TransitionDocument;
  if (!motionAllowed() || typeof doc.startViewTransition !== "function") return update();
  doc.startViewTransition(() => flushSync(update));
}

/* Tweens a dollar range from its previous value, so a changed estimate reads as a change. */
export function useTweenedRange(low: number, high: number, duration = 700) {
  const [shown, setShown] = useState({ low, high });
  const from = useRef({ low: 0, high: 0 });
  useEffect(() => {
    if (!motionAllowed()) { setShown({ low, high }); from.current = { low, high }; return; }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const k = ease(t);
      setShown({ low: origin.low + (low - origin.low) * k, high: origin.high + (high - origin.high) * k });
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = { low, high };
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); from.current = { low, high }; };
  }, [low, high, duration]);
  // Round to the nearest $10 while moving so the digits settle instead of flickering.
  const settle = (value: number, target: number) => value === target ? target : Math.round(value / 10) * 10;
  return range(settle(shown.low, low), settle(shown.high, high));
}

/*
 * Pointer spotlight: sets --mx / --my on the control under a fine pointer so its surface
 * lights up where the cursor is. One listener for the whole container.
 */
const SPOTLIT = ".type-tile, .scope-chip, .choice, .chip, .plan, .estimate-card";
export function usePointerSpotlight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !motionAllowed() || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const paint = () => {
      frame = 0;
      if (!last) return;
      const target = (last.target as Element | null)?.closest?.(SPOTLIT) as HTMLElement | null;
      const card = (last.target as Element | null)?.closest?.(".estimate-card") as HTMLElement | null;
      for (const el of new Set([target, card])) {
        if (!el) continue;
        const box = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${last.clientX - box.left}px`);
        el.style.setProperty("--my", `${last.clientY - box.top}px`);
      }
    };
    const move = (event: PointerEvent) => { last = event; if (!frame) frame = requestAnimationFrame(paint); };
    root.addEventListener("pointermove", move, { passive: true });
    return () => { root.removeEventListener("pointermove", move); cancelAnimationFrame(frame); };
  }, [ref]);
}
