import { useCallback, useEffect, useState } from 'react';

/** How far a pointer must move to bring the page back. */
const MOVED_PX = 12;

/**
 * The first sign typed fades everything but the title and the text; a pointer moved, a press,
 * `Esc` or `Tab` bring it back.
 */
export function useCalmPage() {
  const [calm, setCalm] = useState(false);

  useEffect(() => {
    if (!calm) return;
    let from: { x: number; y: number } | undefined;
    const wake = () => setCalm(false);
    const onMove = (event: PointerEvent) => {
      from ??= { x: event.clientX, y: event.clientY };
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > MOVED_PX) wake();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Tab') wake();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', onKey);
    };
  }, [calm]);

  return { calm, hush: useCallback(() => setCalm(true), []) };
}

/** What fades on the page's frame while calm; the keyboard's focus shows it again. */
export const CALM_CLASSES =
  '[&_header_p]:opacity-0 [&_header_p]:focus-within:opacity-100 [&_header_nav]:opacity-0 [&_header>div:last-child]:opacity-0 [&_header>div:last-child]:focus-within:opacity-100 [&_header>button]:opacity-0 [&_header>button]:focus-visible:opacity-100 [&_.vt-bar]:opacity-0 [&_.vt-bar]:focus-within:opacity-100';
