import { copyText } from '../lib/toast';

export function CopyLink({ link, label = 'Copy', aria = 'Link' }: { link: string; label?: string; aria?: string }) {
  return (
    <div className="copy">
      <input className="in" readOnly value={link} aria-label={aria} onFocus={(e) => e.currentTarget.select()} />
      <button className="ghost" onClick={() => copyText(link)}>{label}</button>
    </div>
  );
}
