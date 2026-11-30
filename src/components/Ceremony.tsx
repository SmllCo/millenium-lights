// The ~3-second lighting ceremony: shake (pivoting from the handle), flicker, illuminate,
// halo, then the glow travels to its place on the world map.
import { useEffect, useRef, useState } from 'react';
import { BLUE, WHITE } from '../config';
import { reducedMotion } from '../lib/util';
import { LightStick } from './LightStick';

export type CeremonyDoc = { id: string; color: string; lon: number; lat: number; status: string };

export function Ceremony({ doc, shake, flyTo, target, onDone }: {
  doc: CeremonyDoc | null; shake: boolean;
  flyTo: (lon: number, lat: number) => void;
  target: () => [number, number];
  onDone: (doc: CeremonyDoc) => void;
}) {
  const [cls, setCls] = useState('cer');
  const [lit, setLit] = useState(false);
  const [title, setTitle] = useState('Lighting your lightstick…');
  const [sub, setSub] = useState('');
  const rig = useRef<HTMLDivElement>(null), spark = useRef<HTMLDivElement>(null);
  const tap = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!doc) return;
    const timers: any[] = [], at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    const RM = reducedMotion();
    const c = doc.color === 'white' ? WHITE : BLUE;
    let classes = new Set(['cer', 'on']);
    const apply = () => setCls([...classes].join(' '));
    const add = (...k: string[]) => { k.forEach((x) => classes.add(x)); apply(); };
    const del = (...k: string[]) => { k.forEach((x) => classes.delete(x)); apply(); };
    setLit(false); setTitle('Lighting your lightstick…'); setSub(''); apply();
    requestAnimationFrame(() => add('vis'));

    const finish = () => {
      tap.current = null;
      if (doc.status !== 'published') {
        setTitle('Your lightstick has been lit!');
        at(RM ? 400 : 900, () => { classes = new Set(['cer']); apply(); onDone(doc); });
        return;
      }
      const r = rig.current!.getBoundingClientRect(), sp = spark.current!;
      const sx = r.left + r.width / 2, sy = r.top + r.height * .3;
      const [tx, ty] = target();
      sp.style.boxShadow = `0 0 22px 10px ${c}`; sp.style.display = 'block';
      sp.style.transition = 'none'; sp.style.transform = `translate(${sx}px,${sy}px) scale(1.8)`;
      add('fade'); del('vis');
      flyTo(doc.lon, doc.lat);
      requestAnimationFrame(() => requestAnimationFrame(() => { sp.style.transition = RM ? 'none' : 'transform 1.1s cubic-bezier(.5,0,.2,1)'; sp.style.transform = `translate(${tx}px,${ty}px) scale(.7)`; }));
      at(RM ? 200 : 1250, () => { sp.style.display = 'none'; classes = new Set(['cer']); apply(); onDone(doc); });
    };
    const run = () => {
      if (RM) { setLit(true); add('halo-on'); at(1200, finish); return; }
      at(150, () => add('shake'));
      at(900, () => add('flicker'));
      at(1600, () => { del('flicker'); setLit(true); });
      at(1850, () => add('halo-on'));
      at(2900, finish);
    };
    let mv: ((e: DeviceMotionEvent) => void) | null = null;
    if (shake) {
      setSub('Shake your phone — or tap the lightstick');
      let started = false;
      const go = () => { if (started) return; started = true; if (mv) removeEventListener('devicemotion', mv); setSub(''); tap.current = null; run(); };
      mv = (e) => { const a = e.accelerationIncludingGravity || e.acceleration; if (a && Math.hypot(a.x || 0, a.y || 0, a.z || 0) > 22) go(); };
      addEventListener('devicemotion', mv); tap.current = go; at(8000, go);
    } else run();
    return () => { timers.forEach(clearTimeout); if (mv) removeEventListener('devicemotion', mv); };
  }, [doc]);

  const color = doc?.color === 'white' ? WHITE : BLUE;
  return (
    <>
      <div className={cls} aria-live="polite" style={{ ['--c' as any]: color }} onClick={() => tap.current?.()}>
        <div>
          <div className="rigwrap"><div className="halo" /><div className="rig" ref={rig}><LightStick color={doc?.color || 'blue'} lit={lit} /></div></div>
          <div className="cer-t">{title}</div>
          <div className="cer-s">{sub}</div>
        </div>
      </div>
      <div className="spark" ref={spark} />
    </>
  );
}
