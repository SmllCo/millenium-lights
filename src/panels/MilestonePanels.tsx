import { useEffect, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { CopyLink } from '../components/CopyLink';
import { CloseIcon } from '../components/Icons';
import { track } from '../lib/analytics';
import { headline, milestoneLink, ordinal } from '../lib/milestones';
import { makeMilestoneContributorImage, makeMilestoneImage } from '../lib/share';
import { details, isDetail, LightDetail } from '../lib/store';
import { copyText } from '../lib/toast';

/** A few slow, faint specks of light behind the text (still when reduced motion is on). */
function Particles() {
  return <div className="ms-p" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ['--i' as any]: i, left: `${6 + i * 6.6}%`, top: `${12 + ((i * 37) % 70)}%` }} />)}</div>;
}
function Head({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sh-h ms-h">
      <h2 id="shTitle">{title}</h2>
      <button className="x" aria-label="Close" onClick={onClose}><CloseIcon /></button>
    </div>
  );
}

export function MilestonePanel({ t, link }: { t: number; link?: boolean }) {
  const { close, open, map } = useApp();
  return (
    <div className="ms">
      <Particles />
      <Head title={headline(t)} onClose={close} />
      <div className="sh-b">
        <p className="ms-tag">Larger than life. Brighter together.</p>
        <button className="primary" onClick={() => { close(); map.current?.reset(); }}>Back to the world</button>
        <button className="link ms-share" onClick={() => open({ kind: 'mshare', t, light: null, link })}>Share this milestone</button>
      </div>
    </div>
  );
}

export function MilestoneMinePanel({ t, id }: { t: number; id: string }) {
  const { close, open, openLight, points, map } = useApp();
  const [d, setD] = useState<LightDetail | null>(null);
  useEffect(() => { details(id).then((x) => isDetail(x) && setD(x)).catch(() => { /* offline */ }); }, [id]);
  const find = () => { const L = points.get(id) || d; if (L) openLight(L, { mine: true }); };
  return (
    <div className="ms">
      <Particles />
      <Head title={`You lit our ${ordinal(t)} light!`} onClose={close} />
      <div className="sh-b">
        <p className="prose ms-body">Your lightstick marks a special moment for the worldwide BSB Army.</p>
        <p className="prose ms-body">Thank you for helping us light up the world. 💙🤍</p>
        <p className="ms-tag">Larger than life. Brighter together.</p>
        <div className="acts" style={{ marginTop: 6 }}>
          <button className="ghost" onClick={find}>Find my lightstick</button>
          <button className="ghost" onClick={() => open({ kind: 'mshare', t, light: d })}>Share my milestone</button>
        </div>
        <button className="link ms-share" onClick={() => { close(); map.current?.reset(); }}>Back to the world</button>
      </div>
    </div>
  );
}

export function MilestoneSharePanel({ t, light }: { t: number; light: LightDetail | null }) {
  const { close, lights } = useApp();
  const [personal, setPersonal] = useState(!!light);
  const [story, setStory] = useState(false);
  const [url, setUrl] = useState('');
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const link = milestoneLink(t);
  const text = personal ? `I lit the ${ordinal(t)} light on Millennium Lights! 💙🤍` : `${headline(t)} 💙🤍 Light your lightstick with the BSB Army.`;
  useEffect(() => {
    let live = true; setUrl('');
    const make = personal && light ? makeMilestoneContributorImage(t, story, light) : makeMilestoneImage(t, story, lights);
    make.then((c) => { if (live) { canvas.current = c; setUrl(c.toDataURL('image/png')); } });
    return () => { live = false; };
  }, [t, story, personal, light]);   // eslint-disable-line react-hooks/exhaustive-deps
  const file = async () => {
    const blob: Blob | null = canvas.current ? await new Promise((r) => canvas.current!.toBlob(r, 'image/png')) : null;
    return blob && new File([blob], `millennium-lights-${t}${personal ? '-me' : ''}${story ? '-story' : ''}.png`, { type: 'image/png' });
  };
  const share = async () => {
    try {
      const f = await file();
      if (f && navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text, url: link });
      else if (navigator.share) await navigator.share({ title: 'Millennium Lights', text, url: link });
      else throw 0;
      track('shared', { what: personal ? 'milestone-mine' : 'milestone', how: 'share-sheet' });
    } catch (e: any) { if (!(e && e.name === 'AbortError')) { copyText(link); track('shared', { what: 'milestone', how: 'copy-link' }); } }
  };
  const save = () => {
    if (!url) return;
    const a = document.createElement('a'); a.href = url; a.download = `millennium-lights-${t}${personal ? '-me' : ''}${story ? '-story' : ''}.png`;
    document.body.appendChild(a); a.click(); a.remove(); track('shared', { what: 'milestone', how: 'save-image' });
  };
  const enc = encodeURIComponent;
  return (
    <>
      <div className="sh-h"><h2 id="shTitle" style={{ flex: 1 }}>{personal ? 'Share my milestone' : 'Share this milestone'}</h2>
        <button className="x" aria-label="Close" onClick={close}><CloseIcon /></button></div>
      <div className="sh-b">
        {light ? (
          <div className="seg" role="radiogroup" aria-label="Card">
            <button role="radio" aria-checked={personal} onClick={() => setPersonal(true)}>My card</button>
            <button role="radio" aria-checked={!personal} onClick={() => setPersonal(false)}>Community card</button>
          </div>
        ) : null}
        <div style={{ minHeight: 200, display: 'grid', placeItems: 'center' }}>
          {url ? <img className="shot" alt={personal ? `I lit the ${ordinal(t)} light! Millennium Lights card` : `${headline(t)} Millennium Lights card`} src={url} /> : <span className="meta">Preparing your image…</span>}
        </div>
        <div className="seg" role="radiogroup" aria-label="Image format">
          <button role="radio" aria-checked={!story} onClick={() => setStory(false)}>Square</button>
          <button role="radio" aria-checked={story} onClick={() => setStory(true)}>Stories</button>
        </div>
        <button className="primary" onClick={share}>Share</button>
        <div className="acts" style={{ marginTop: 8 }}>
          <button className="ghost" onClick={save} disabled={!url}>{story ? 'Save Stories image' : 'Save square image'}</button>
        </div>
        <CopyLink link={link} label="Copy link" aria="Milestone link" />
        <p className="ms-social">
          <a href={`https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`} target="_blank" rel="noopener noreferrer">Facebook</a>
          <a href={`https://wa.me/?text=${enc(text + ' ' + link)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
          <a href={`https://x.com/intent/post?text=${enc(text)}&url=${enc(link)}`} target="_blank" rel="noopener noreferrer">X</a>
        </p>
        <p className="note">For Instagram, save the image and add it to your post or Story.</p>
      </div>
    </>
  );
}
