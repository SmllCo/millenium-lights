import { ReactNode, useEffect, useRef, useState } from 'react';
import { CloseIcon } from './Icons';
import { isMobileWidth } from '../lib/util';

/** Modal on desktop, bottom sheet on mobile. Stays mounted so it can slide in and out. */
export function Sheet({ open, wide, soft, panelKey, onClose, children }: {
  open: boolean; wide?: boolean; soft?: boolean; panelKey: string; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const y0 = useRef<number | null>(null);
  const [mobile, setMobile] = useState(false);
  useEffect(() => { const f = () => setMobile(isMobileWidth()); f(); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);

  useEffect(() => {
    const el = ref.current as any; if (!el) return;
    el.inert = !open;
    if (!open && lastFocus.current) { try { lastFocus.current.focus({ preventScroll: true }); } catch { /* ignore */ } lastFocus.current = null; }
  }, [open]);
  // new content: scroll to top and move focus into the dialog
  useEffect(() => {
    if (!open) return;
    const el = ref.current!;
    if (!lastFocus.current && document.activeElement instanceof HTMLElement && !el.contains(document.activeElement)) lastFocus.current = document.activeElement;
    const body = el.querySelector('.sh-b'); if (body) body.scrollTop = 0;
    const t = setTimeout(() => { const f = (el.querySelector('[autofocus]') || el.querySelector('.x')) as HTMLElement | null; try { f?.focus({ preventScroll: true }); } catch { /* ignore */ } }, 60);
    return () => clearTimeout(t);
  }, [open, panelKey]);

  return (
    <>
      <div className={'scrim' + (open ? ' on' : '') + (soft && !mobile ? ' soft' : '')} onClick={onClose} />
      <section
        ref={ref}
        className={'sheet' + (open ? ' on' : '') + (wide ? ' wide' : '')}
        role="dialog" aria-modal="true" aria-labelledby="shTitle" aria-hidden={!open}
        onTouchStart={(e) => { const b = ref.current?.querySelector('.sh-b'); if (!b || b.scrollTop <= 0) y0.current = e.touches[0].clientY; }}
        onTouchEnd={(e) => { if (y0.current != null && e.changedTouches[0].clientY - y0.current > 90) onClose(); y0.current = null; }}
      >
        <div className="grab" />
        {children}
      </section>
    </>
  );
}

export function SheetHead({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <div className="sh-h">
      <div style={{ flex: 1 }}><h2 id="shTitle">{title}</h2>{sub ? <p>{sub}</p> : null}</div>
      <button className="x" aria-label="Close" onClick={onClose}><CloseIcon /></button>
    </div>
  );
}
