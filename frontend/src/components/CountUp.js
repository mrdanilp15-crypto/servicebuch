'use client';

import { useEffect, useRef, useState } from 'react';

// Zählt eine Kennzahl kurz hoch, wenn sie erscheint oder sich ändert.
// Ohne Animation bei "Bewegung reduzieren" oder in einem Hintergrund-Tab.
export default function CountUp({ value = 0, format = (n) => String(n), duration = 700 }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);

  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return undefined;
    }
    let frame;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      setShown(Math.round(start + (value - start) * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
      else setShown(value);
    };
    frame = requestAnimationFrame(step);
    // Sicherheitsnetz, falls der Browser keine Frames liefert.
    const done = setTimeout(() => setShown(value), duration + 200);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(done);
    };
  }, [value, duration]);

  return format(shown);
}
