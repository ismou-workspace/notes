import { useEffect, useRef, useState } from 'react';

const MINUTE = 60_000;

/** True from the moment something typed reached the server until the next minute. */
export function useJustSaved(saved: boolean, connected: boolean): boolean {
  const [justSaved, setJustSaved] = useState(false);
  const wrote = useRef(false);
  useEffect(() => {
    if (!connected) return;
    if (!saved) {
      wrote.current = true;
      setJustSaved(false);
      return;
    }
    if (!wrote.current) return;
    wrote.current = false;
    setJustSaved(true);
  }, [saved, connected]);
  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), MINUTE - (Date.now() % MINUTE));
    return () => clearTimeout(timer);
  }, [justSaved]);
  return justSaved;
}
