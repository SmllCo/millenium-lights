import { useEffect, useRef, useState } from 'react';
import { track } from '../lib/analytics';
import { CONFIG } from '../config';
import { useApp } from '../AppContext';
import { CopyLink } from '../components/CopyLink';
import { SheetHead } from '../components/Sheet';
import { lightLink, makeImage } from '../lib/share';
import type { LightDetail } from '../lib/store';
import { copyText } from '../lib/toast';

export function SharePanel({ light }: { light: LightDetail | null }) {
  const { close } = useApp();
  const [story, setStory] = useState(false);
  const [url, setUrl] = useState('');
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const link = light ? lightLink(light.id) : CONFIG.SITE;
  useEffect(() => { let live = true; makeImage(light, story).then((c) => { if (live) { canvas.current = c; setUrl(c.toDataURL('image/png')); } }); return () => { live = false; }; }, [light, story]);
  const share = async () => {
    const text = light ? 'I lit my lightstick for the Backstreet Boys! ✧ Millennium Lights' : 'Light your lightstick with the BSB Army — Millennium Lights';
    try {
      const blob: Blob | null = canvas.current ? await new Promise((r) => canvas.current!.toBlob(r, 'image/png')) : null;
      const file = blob && new File([blob], 'millennium-lights.png', { type: 'image/png' });
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text, url: link });
      else if (navigator.share) await navigator.share({ title: 'Millennium Lights', text, url: link });
      else throw 0;
      track('shared', { what: light ? 'lightstick' : 'site', how: 'share-sheet' });
    } catch (e: any) { if (!(e && e.name === 'AbortError')) { copyText(link); track('shared', { what: light ? 'lightstick' : 'site', how: 'copy-link' }); } }
  };
  return (
    <>
      <SheetHead title={light ? 'Share my lightstick' : 'Share Millennium Lights'} onClose={close} />
      <div className="sh-b">
        <div style={{ minHeight: 200, display: 'grid', placeItems: 'center' }}>
          {url ? <img className="shot" alt="Shareable Millennium Lights image" src={url} /> : <span className="meta">Preparing your image…</span>}
        </div>
        <div className="seg" role="radiogroup" aria-label="Image format">
          <button role="radio" aria-checked={!story} onClick={() => setStory(false)}>Standard</button>
          <button role="radio" aria-checked={story} onClick={() => setStory(true)}>Story</button>
        </div>
        <button className="primary" onClick={share}>Share</button>
        <CopyLink link={link} label="Copy link" />
        <p className="note">To save the image, press and hold it (or right-click → Save image).</p>
      </div>
    </>
  );
}
