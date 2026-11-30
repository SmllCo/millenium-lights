import { useEffect, useRef, useState } from 'react';
import { ICONS, MODES, Mode, resolveMode } from '../lib/palette';

/** Sun/moon button + compact popover: Now, Dawn, Day, Dusk, Night. Only changes this visitor's view. */
export function LightingMenu({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  const [mounted, setMounted] = useState(false);   // the time-based icon is only known in the browser
  useEffect(() => setMounted(true), []);
  const pop = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!open) return;
    (pop.current?.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus();
    const down = (e: PointerEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down); addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); removeEventListener('keydown', key); };
  }, [open]);
  return (
    <>
      <button ref={btn} className="ib" aria-label="Lighting" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[mounted ? resolveMode(mode) : 'night'] }} />
      </button>
      <div ref={pop} className={'pop' + (open ? ' open' : '')} role="menu" aria-label="Lighting">
        {MODES.map(([k, n]) => (
          <button key={k} role="menuitemradio" aria-checked={mode === k} onClick={() => onChange(k)}>{n}</button>
        ))}
        <small>Only changes your view.</small>
      </div>
    </>
  );
}
