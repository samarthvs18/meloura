'use client';
import { useEffect, useRef, type ReactNode } from 'react';
export function BotanicalPath({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 120 40" aria-hidden="true" width="120" height="40">
      <path
        className="draw"
        d={path}
        pathLength="1"
        fill="none"
        stroke="currentColor"
      />
    </svg>
  );
}
export function MotionFrame({
  children,
  parallax = false,
}: {
  children: ReactNode;
  parallax?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const media = matchMedia('(prefers-reduced-motion: no-preference)');
    let frame = 0;
    function update() {
      if (
        el &&
        media.matches &&
        matchMedia('(min-width:1024px) and (pointer:fine)').matches
      )
        el.style.setProperty(
          '--travel',
          Math.min(
            8,
            Math.max(
              -8,
              (innerHeight / 2 - el.getBoundingClientRect().top) / 60,
            ),
          ) + 'px',
        );
      frame = 0;
    }
    function scroll() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        el?.classList.add('revealed');
        if (parallax) {
          scroll();
          window.addEventListener('scroll', scroll, { passive: true });
        }
      } else window.removeEventListener('scroll', scroll);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scroll);
    };
  }, [parallax]);
  return (
    <div ref={ref} className="motion-frame">
      {children}
    </div>
  );
}
