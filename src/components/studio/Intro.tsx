import { useEffect, useState } from 'react';

export function Intro() {
  const [show, setShow] = useState(() => {
    try { return !sessionStorage.getItem('sf-intro') && !matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  });
  useEffect(() => {
    if (!show) return;
    try { sessionStorage.setItem('sf-intro', '1'); } catch { /* storage blocked */ }
    const skip = () => setShow(false);
    const timer = setTimeout(skip, 2200);
    addEventListener('keydown', skip);
    return () => { clearTimeout(timer); removeEventListener('keydown', skip); };
  }, [show]);
  if (!show) return null;
  return (
    <button type="button" className="intro" onClick={() => setShow(false)} aria-label="Skip introduction">
      <span className="intro-iris" />
      <span className="intro-name font-display">StudioFlow AI</span>
    </button>
  );
}
