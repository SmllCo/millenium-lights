import { BLUE, WHITE } from '../config';
import { useApp } from '../AppContext';
import { cname } from '../lib/countries';
import type { LightDetail } from '../lib/store';

/** Accessible list of lightsticks (an alternative to tapping points on the map). */
export function LightRows({ items }: { items: LightDetail[] }) {
  const { points, openLight } = useApp();
  return (
    <div className="list">
      {items.map((L) => (
        <button key={L.id} className="item" onClick={() => openLight(points.get(L.id) || L)}>
          <i className="dot" style={{ ['--c' as any]: L.color === 'white' ? WHITE : BLUE }} />
          <span>{L.name || 'A BSB Army fan'} — {L.msg}</span>
          <small>{L.city || cname(L.country)}</small>
        </button>
      ))}
    </div>
  );
}
