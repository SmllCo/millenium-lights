import type { ReactNode } from 'react';
import { SOCIAL } from '../config';
import { track } from '../lib/analytics';

// Simple outline glyphs that match the site's icon style (no brand colors).
const ICON: Record<string, ReactNode> = {
  Facebook: <path d="M14 8.5h2V5.2h-2.4C11.2 5.2 10 6.7 10 9v1.8H8V14h2v7h3.3v-7h2.4l.4-3.2h-2.8V9.3c0-.5.3-.8.7-.8Z" />,
  Instagram: <><rect x="4.5" y="4.5" width="15" height="15" rx="4.2" fill="none" strokeWidth="1.6" /><circle cx="12" cy="12" r="3.6" fill="none" strokeWidth="1.6" /><circle cx="16.6" cy="7.4" r="1" /></>,
  TikTok: <path d="M15.6 4.5c.3 1.9 1.5 3.2 3.4 3.4v3a6.6 6.6 0 0 1-3.4-1.1v5.3a5.2 5.2 0 1 1-5.2-5.2c.3 0 .5 0 .8.1v3.1a2.2 2.2 0 1 0 1.4 2V4.5h3Z" />,
};

/** "Follow Millennium Lights" links. Opens each profile in a new tab. */
export function Social({ label = 'Follow Millennium Lights' }: { label?: string }) {
  return (
    <div className="social">
      <span className="lbl" style={{ margin: 0 }}>{label}</span>
      <div className="social-row">
        {SOCIAL.map((s) => (
          <a key={s.name} href={s.url} target="_blank" rel="noopener noreferrer me" aria-label={`Millennium Lights on ${s.name}`}
            onClick={() => track('social-click', { network: s.name })}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor" stroke="currentColor" strokeWidth="0">{ICON[s.name]}</svg>
            <span>{s.name}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
