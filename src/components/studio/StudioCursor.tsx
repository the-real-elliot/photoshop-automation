import { useEffect, useRef } from 'react';

/** Follower ring. The native pointer stays, so browser and OS cursor behaviour is untouched. */
export function StudioCursor() {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ring.current;
    if (!el || !matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
    let x = 0, y = 0, cx = 0, cy = 0, frame = 0;
    const tick = () => {
      cx += (x - cx) * 0.22;
      cy += (y - cy) * 0.22;
      el.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%)`;
      frame = Math.abs(x - cx) + Math.abs(y - cy) > 0.1 ? requestAnimationFrame(tick) : 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      x = e.clientX;
      y = e.clientY;
      if (!el.dataset.on) { cx = x; cy = y; el.dataset.on = '1'; }
      frame ||= requestAnimationFrame(tick);
    };
    const over = (e: PointerEvent) => {
      const target = e.target as Element;
      const label = target.closest('[data-cursor]')?.getAttribute('data-cursor') ?? '';
      el.textContent = label;
      el.dataset.mode = label ? 'label' : target.closest('button:not(:disabled), a, select') ? 'action' : '';
    };
    const leave = () => { delete el.dataset.on; };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerover', over, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerover', over);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, []);

  return <div ref={ring} className="studio-cursor" aria-hidden="true" />;
}
