'use client';
import { useEffect, useRef, type ReactNode } from 'react';
export function Entrance({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    try {
      if (
        !sessionStorage.getItem('meloura-entry') &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        ref.current?.classList.add('enter');
        sessionStorage.setItem('meloura-entry', '1');
      }
    } catch {
      /* The static composition is complete. */
    }
  }, []);
  return (
    <section ref={ref} className="botanical-hero" aria-label="MÉLOURA">
      {children}
    </section>
  );
}
